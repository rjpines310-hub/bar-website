import type { Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { parse } from '../middleware/validate';
import { rangeQuery } from '../validators/schemas';
import { addDays, dateOnly, localToInstant, offsetMinutes, todayLocal } from '../lib/time';
import { toCsv } from '../lib/utils';
import { badRequest } from '../lib/errors';

function range(query: unknown) {
  const q = parse(rangeQuery, query);
  const to = q.to ?? todayLocal();
  const from = q.from ?? addDays(to, -29);
  if (from > to) throw badRequest('"From" must be before "to".');
  return {
    from, to, format: q.format,
    fromD: dateOnly(from), toD: dateOnly(to),
    fromI: localToInstant(from, '00:00'), toI: localToInstant(addDays(to, 1), '06:00'), // include the after-midnight tail
  };
}

function sendCsv(res: Response, name: string, rows: Record<string, unknown>[], cols?: { key: string; label: string }[]) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(toCsv(rows, cols));
}

export async function reservationsReport(req: Request, res: Response) {
  const r = range(req.query);
  const where = { date: { gte: r.fromD, lte: r.toD } };

  if (r.format === 'csv') {
    const rows = await prisma.reservation.findMany({ where, orderBy: { startAt: 'asc' }, include: { table: { select: { label: true } } } });
    return sendCsv(
      res,
      `reservations_${r.from}_${r.to}.csv`,
      rows.map((x) => ({ ...x, date: x.date.toISOString().slice(0, 10), table: x.table?.label ?? '' })),
      [
        { key: 'code', label: 'Reference' }, { key: 'date', label: 'Date' }, { key: 'time', label: 'Time' },
        { key: 'guestName', label: 'Guest' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
        { key: 'partySize', label: 'Guests' }, { key: 'status', label: 'Status' }, { key: 'table', label: 'Table' },
        { key: 'seatingPreference', label: 'Seating' }, { key: 'source', label: 'Source' }, { key: 'occasion', label: 'Occasion' },
        { key: 'specialRequests', label: 'Requests' }, { key: 'createdAt', label: 'Created' },
      ],
    );
  }

  const [byStatus, bySource, bySeating, byWeekday, byDay, totals] = await Promise.all([
    prisma.reservation.groupBy({ by: ['status'], where, _count: true, _sum: { partySize: true } }),
    prisma.reservation.groupBy({ by: ['source'], where, _count: true }),
    prisma.reservation.groupBy({ by: ['seatingPreference'], where, _count: true }),
    prisma.$queryRaw<{ dow: number; bookings: bigint; covers: bigint }[]>`
      SELECT EXTRACT(DOW FROM date)::int AS dow, COUNT(*) AS bookings, SUM(party_size) AS covers
      FROM reservations WHERE date BETWEEN ${r.fromD} AND ${r.toD} AND status <> 'CANCELLED' GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ day: Date; bookings: bigint; covers: bigint }[]>`
      SELECT date AS day, COUNT(*) AS bookings, SUM(party_size) AS covers
      FROM reservations WHERE date BETWEEN ${r.fromD} AND ${r.toD} AND status <> 'CANCELLED' GROUP BY 1 ORDER BY 1`,
    prisma.reservation.aggregate({ where, _count: true, _avg: { partySize: true }, _sum: { partySize: true } }),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
  const resolved = count('COMPLETED') + count('NO_SHOW');
  res.json({
    range: { from: r.from, to: r.to },
    summary: {
      total: totals._count,
      covers: totals._sum.partySize ?? 0,
      avgPartySize: +(totals._avg.partySize ?? 0).toFixed(1),
      noShowRate: resolved ? +((count('NO_SHOW') / resolved) * 100).toFixed(1) : 0,
      cancellationRate: totals._count ? +((count('CANCELLED') / totals._count) * 100).toFixed(1) : 0,
    },
    byStatus: byStatus.map((s) => ({ status: s.status, count: s._count, covers: s._sum.partySize ?? 0 })),
    bySource: bySource.map((s) => ({ source: s.source, count: s._count })),
    bySeating: bySeating.map((s) => ({ seating: s.seatingPreference, count: s._count })),
    byWeekday: byWeekday.map((w) => ({ dow: w.dow, bookings: Number(w.bookings), covers: Number(w.covers) })),
    byDay: byDay.map((d) => ({ date: d.day.toISOString().slice(0, 10), bookings: Number(d.bookings), covers: Number(d.covers) })),
  });
}

export async function menuReport(req: Request, res: Response) {
  const r = range(req.query);
  const rows = await prisma.$queryRaw<{ id: number; name: string; category: string; price: number; is_available: boolean; views: number; units: bigint | null; revenue: number | null }[]>`
    SELECT m.id, m.name, c.name AS category, m.price::float AS price, m.is_available, m.view_count AS views,
           SUM(si.quantity) AS units, SUM(si.line_total)::float AS revenue
    FROM menu_items m
    JOIN menu_categories c ON c.id = m.category_id
    LEFT JOIN sale_items si ON si.menu_item_id = m.id
      AND si.sale_id IN (SELECT id FROM sales WHERE paid_at >= ${r.fromI} AND paid_at < ${r.toI})
    GROUP BY m.id, c.name
    ORDER BY units DESC NULLS LAST, m.view_count DESC`;
  const items = rows.map((x) => ({ id: x.id, name: x.name, category: x.category, price: x.price, available: x.is_available, views: x.views, unitsSold: Number(x.units ?? 0), revenue: x.revenue ?? 0 }));

  if (r.format === 'csv') {
    return sendCsv(res, `menu-performance_${r.from}_${r.to}.csv`, items, [
      { key: 'name', label: 'Item' }, { key: 'category', label: 'Category' }, { key: 'price', label: 'Price' },
      { key: 'unitsSold', label: 'Units sold' }, { key: 'revenue', label: 'Revenue' }, { key: 'views', label: 'Menu views' }, { key: 'available', label: 'Available' },
    ]);
  }
  const byCategory = new Map<string, { category: string; units: number; revenue: number; items: number }>();
  for (const i of items) {
    const c = byCategory.get(i.category) ?? { category: i.category, units: 0, revenue: 0, items: 0 };
    c.units += i.unitsSold; c.revenue += i.revenue; c.items += 1;
    byCategory.set(i.category, c);
  }
  const hasSales = items.some((i) => i.unitsSold > 0);
  res.json({
    range: { from: r.from, to: r.to },
    hasSales,
    metric: hasSales ? 'unitsSold' : 'views',
    top: [...items].sort((a, b) => (hasSales ? b.unitsSold - a.unitsSold : b.views - a.views)).slice(0, 10),
    byCategory: [...byCategory.values()].sort((a, b) => b.revenue - a.revenue),
    items,
  });
}

export async function inventoryReport(req: Request, res: Response) {
  const r = range(req.query);
  const items = await prisma.inventoryItem.findMany({ where: { isActive: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  const shaped = items.map((i) => ({
    sku: i.sku, name: i.name, category: i.category, unit: i.unit, quantity: Number(i.quantity), minLevel: Number(i.minLevel),
    costPerUnit: Number(i.costPerUnit ?? 0), value: +(Number(i.quantity) * Number(i.costPerUnit ?? 0)).toFixed(2),
    status: Number(i.quantity) <= Number(i.minLevel) ? 'LOW' : 'OK', supplier: i.supplier ?? '',
  }));
  if (r.format === 'csv') return sendCsv(res, `inventory_${r.to}.csv`, shaped);

  const movements = await prisma.inventoryTransaction.groupBy({
    by: ['type'],
    where: { createdAt: { gte: r.fromI, lt: r.toI } },
    _count: true,
    _sum: { quantityChange: true },
  });
  const usage = await prisma.$queryRaw<{ name: string; unit: string; used: number }[]>`
    SELECT i.name, i.unit, ABS(SUM(t.quantity_change))::float AS used
    FROM inventory_transactions t JOIN inventory_items i ON i.id = t.inventory_item_id
    WHERE t.type IN ('USAGE','WASTE') AND t.created_at >= ${r.fromI} AND t.created_at < ${r.toI}
    GROUP BY i.id ORDER BY used DESC LIMIT 10`;
  const byCat = new Map<string, number>();
  for (const s of shaped) byCat.set(s.category, (byCat.get(s.category) ?? 0) + s.value);
  res.json({
    range: { from: r.from, to: r.to },
    summary: { items: shaped.length, low: shaped.filter((s) => s.status === 'LOW').length, value: +shaped.reduce((a, s) => a + s.value, 0).toFixed(2) },
    valueByCategory: [...byCat.entries()].map(([category, value]) => ({ category, value: +value.toFixed(2) })).sort((a, b) => b.value - a.value),
    movements: movements.map((m) => ({ type: m.type, count: m._count, quantity: Number(m._sum.quantityChange ?? 0) })),
    topUsage: usage,
    items: shaped,
  });
}

export async function salesReport(req: Request, res: Response) {
  const r = range(req.query);
  const count = await prisma.sale.count();
  if (!count) return res.json({ posConnected: false, range: { from: r.from, to: r.to } });
  const sales = await prisma.sale.findMany({ where: { paidAt: { gte: r.fromI, lt: r.toI } }, orderBy: { paidAt: 'asc' } });
  if (r.format === 'csv') {
    return sendCsv(res, `sales_${r.from}_${r.to}.csv`, sales.map((s) => ({ ...s, subtotal: Number(s.subtotal), discount: Number(s.discount), total: Number(s.total) })), [
      { key: 'externalId', label: 'Ticket' }, { key: 'paidAt', label: 'Paid at' }, { key: 'guests', label: 'Guests' },
      { key: 'subtotal', label: 'Subtotal' }, { key: 'discount', label: 'Discount' }, { key: 'total', label: 'Total' }, { key: 'source', label: 'Source' },
    ]);
  }
  const daily = await prisma.$queryRaw<{ day: string; revenue: number; tickets: bigint }[]>`
    SELECT to_char((paid_at + make_interval(mins => ${offsetMinutes}::int))::date, 'YYYY-MM-DD') AS day,
           SUM(total)::float AS revenue, COUNT(*) AS tickets
    FROM sales WHERE paid_at >= ${r.fromI} AND paid_at < ${r.toI} GROUP BY 1 ORDER BY 1`;
  const total = sales.reduce((a, s) => a + Number(s.total), 0);
  const discount = sales.reduce((a, s) => a + Number(s.discount), 0);
  res.json({
    posConnected: true,
    range: { from: r.from, to: r.to },
    summary: { revenue: +total.toFixed(2), tickets: sales.length, avgTicket: sales.length ? +(total / sales.length).toFixed(2) : 0, discounts: +discount.toFixed(2) },
    daily: daily.map((d) => ({ date: d.day, revenue: d.revenue, tickets: Number(d.tickets) })),
  });
}

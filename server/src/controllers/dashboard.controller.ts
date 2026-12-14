import type { Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { addDays, dateOnly, offsetMinutes, todayLocal } from '../lib/time';
import { lowStockItems } from '../services/inventory.service';

export async function overview(req: Request, res: Response) {
  const perms = req.user!.permissions;
  const today = todayLocal();
  const todayD = dateOnly(today);
  const from14 = dateOnly(addDays(today, -13));
  const to14 = dateOnly(addDays(today, 13));
  const now = new Date();

  const canRes = perms.includes('reservations.view');
  const canInv = perms.includes('inventory.view');
  const canReports = perms.includes('reports.view');

  const [
    totalReservations, pending, confirmedUpcoming, todayList, upcomingEvents, menuTotal, menuAvailable,
    unreadMessages, newInquiries, statusBreakdown, dailyRows, hourRows, recentActivity, lowStock, salesCount,
  ] = await Promise.all([
    prisma.reservation.count(),
    prisma.reservation.count({ where: { status: 'PENDING', date: { gte: todayD } } }),
    prisma.reservation.count({ where: { status: 'CONFIRMED', date: { gte: todayD } } }),
    canRes
      ? prisma.reservation.findMany({
          where: { date: todayD, status: { not: 'CANCELLED' } },
          orderBy: { startAt: 'asc' },
          select: { id: true, code: true, guestName: true, time: true, partySize: true, status: true, table: { select: { label: true } }, customer: { select: { isVip: true } }, specialRequests: true },
        })
      : Promise.resolve([]),
    prisma.event.count({ where: { isPublished: true, endAt: { gte: now } } }),
    prisma.menuItem.count(),
    prisma.menuItem.count({ where: { isAvailable: true } }),
    prisma.contactMessage.count({ where: { status: 'NEW' } }),
    prisma.eventInquiry.count({ where: { status: 'NEW' } }),
    prisma.reservation.groupBy({ by: ['status'], where: { date: { gte: dateOnly(addDays(today, -29)), lte: to14 } }, _count: true }),
    prisma.$queryRaw<{ day: Date; bookings: bigint; covers: bigint }[]>`
      SELECT date AS day, COUNT(*) AS bookings, COALESCE(SUM(party_size), 0) AS covers
      FROM reservations
      WHERE date BETWEEN ${from14} AND ${to14} AND status NOT IN ('CANCELLED')
      GROUP BY date ORDER BY date`,
    prisma.$queryRaw<{ hour: string; bookings: bigint }[]>`
      SELECT LEFT(time, 2) AS hour, COUNT(*) AS bookings
      FROM reservations
      WHERE date >= ${dateOnly(addDays(today, -89))} AND status NOT IN ('CANCELLED')
      GROUP BY LEFT(time, 2)`,
    prisma.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { user: { select: { name: true } } } }),
    canInv ? lowStockItems() : Promise.resolve([]),
    prisma.sale.count(),
  ]);

  // Fill gaps so charts have a continuous axis.
  const byDay = new Map(dailyRows.map((r) => [r.day.toISOString().slice(0, 10), r]));
  const daily = Array.from({ length: 27 }, (_, i) => {
    const d = addDays(today, i - 13);
    const r = byDay.get(d);
    return { date: d, bookings: Number(r?.bookings ?? 0), covers: Number(r?.covers ?? 0), isFuture: d > today, isToday: d === today };
  });

  // Order service hours from opening (16:00) through to 01:00.
  const hourOrder = ['16', '17', '18', '19', '20', '21', '22', '23', '00', '01'];
  const hourMap = new Map(hourRows.map((h) => [h.hour, Number(h.bookings)]));
  const byHour = hourOrder.map((h) => ({ hour: `${h}:00`, bookings: hourMap.get(h) ?? 0 }));

  let sales: null | { today: number; last30: number; prev30: number; avgTicket: number; daily: { date: string; revenue: number }[] } = null;
  if (salesCount > 0 && canReports) {
    const start30 = new Date(now.getTime() - 30 * 86400_000);
    const start60 = new Date(now.getTime() - 60 * 86400_000);
    
    const [agg30, agg60, todayAgg, salesDaily] = await Promise.all([
      prisma.sale.aggregate({ where: { paidAt: { gte: start30 } }, _sum: { total: true }, _avg: { total: true } }),
      prisma.sale.aggregate({ where: { paidAt: { gte: start60, lt: start30 } }, _sum: { total: true } }),
      prisma.$queryRaw<{ total: number | null }[]>`
        SELECT SUM(total)::float AS total FROM sales
        WHERE (paid_at + make_interval(mins => ${offsetMinutes}::int))::date = ${todayD}::date`,
      prisma.$queryRaw<{ day: string; revenue: number }[]>`
        SELECT to_char((paid_at + make_interval(mins => ${offsetMinutes}::int))::date, 'YYYY-MM-DD') AS day, SUM(total)::float AS revenue
        FROM sales WHERE paid_at >= ${start30} GROUP BY 1 ORDER BY 1`,
    ]);
    const salesMap = new Map(salesDaily.map((s) => [s.day, s.revenue]));
    sales = {
      today: todayAgg[0]?.total ?? 0,
      last30: Number(agg30._sum.total ?? 0),
      prev30: Number(agg60._sum.total ?? 0),
      avgTicket: Number(agg30._avg.total ?? 0),
      daily: Array.from({ length: 30 }, (_, i) => {
        const d = addDays(today, i - 29);
        return { date: d, revenue: salesMap.get(d) ?? 0 };
      }),
    };
  }

  res.json({
    stats: {
      totalReservations,
      pendingReservations: pending,
      confirmedReservations: confirmedUpcoming,
      todayReservations: todayList.length,
      todayCovers: todayList.reduce((s, r) => s + r.partySize, 0),
      upcomingEvents,
      menuItems: menuTotal,
      menuAvailable,
      lowStock: lowStock.length,
      unreadMessages,
      newInquiries,
    },
    today: todayList,
    charts: {
      daily,
      byHour,
      status: statusBreakdown.map((s) => ({ status: s.status, count: s._count })),
    },
    lowStock: lowStock.slice(0, 6).map((l) => ({ id: l.id, name: l.name, unit: l.unit, quantity: Number(l.quantity), minLevel: Number(l.min_level) })),
    recentActivity: perms.includes('activity.view') || perms.includes('dashboard.view') ? recentActivity : [],
    sales,
    posConnected: salesCount > 0,
  });
}

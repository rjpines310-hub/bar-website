import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { pageParams, paged, parseId, str } from '../lib/utils';
import { logActivity } from '../services/activity.service';

interface CustomerRow {
  id: number; name: string; email: string; phone: string | null; is_vip: boolean; created_at: Date;
  total: bigint; completed: bigint; no_shows: bigint; cancelled: bigint; last_visit: Date | null; next_visit: Date | null;
}

export async function list(req: Request, res: Response) {
  const p = pageParams(req.query, 20);
  const q = str(req.query.q);
  const vip = req.query.vip === 'true';
  const sortKey = str(req.query.sort) ?? 'recent';
  const order = {
    recent: Prisma.sql`last_visit DESC NULLS LAST, c.created_at DESC`,
    visits: Prisma.sql`completed DESC, total DESC`,
    name: Prisma.sql`c.name ASC`,
    newest: Prisma.sql`c.created_at DESC`,
  }[sortKey] ?? Prisma.sql`last_visit DESC NULLS LAST`;

  const conds: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (q) {
    const like = `%${q}%`;
    conds.push(Prisma.sql`(c.name ILIKE ${like} OR c.email ILIKE ${like} OR c.phone ILIKE ${like})`);
  }
  if (vip) conds.push(Prisma.sql`c.is_vip = true`);
  const where = Prisma.join(conds, ' AND ');

  const rows = await prisma.$queryRaw<CustomerRow[]>`
    SELECT c.id, c.name, c.email, c.phone, c.is_vip, c.created_at,
      COUNT(r.id) AS total,
      COUNT(r.id) FILTER (WHERE r.status = 'COMPLETED') AS completed,
      COUNT(r.id) FILTER (WHERE r.status = 'NO_SHOW') AS no_shows,
      COUNT(r.id) FILTER (WHERE r.status = 'CANCELLED') AS cancelled,
      MAX(r.start_at) FILTER (WHERE r.status IN ('COMPLETED','SEATED')) AS last_visit,
      MIN(r.start_at) FILTER (WHERE r.start_at > NOW() AND r.status IN ('PENDING','CONFIRMED')) AS next_visit
    FROM customers c LEFT JOIN reservations r ON r.customer_id = c.id
    WHERE ${where}
    GROUP BY c.id
    ORDER BY ${order}
    LIMIT ${p.take} OFFSET ${p.skip}`;
  const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) AS count FROM customers c WHERE ${where}`;

  res.json(
    paged(
      rows.map((r) => ({
        id: r.id, name: r.name, email: r.email, phone: r.phone, isVip: r.is_vip, createdAt: r.created_at,
        totalReservations: Number(r.total), completedVisits: Number(r.completed), noShows: Number(r.no_shows),
        cancellations: Number(r.cancelled), lastVisit: r.last_visit, nextVisit: r.next_visit,
      })),
      Number(count),
      p,
    ),
  );
}

export async function get(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const c = await prisma.customer.findUnique({
    where: { id },
    include: {
      reservations: {
        orderBy: { startAt: 'desc' },
        select: { id: true, code: true, date: true, time: true, partySize: true, status: true, occasion: true, specialRequests: true, table: { select: { label: true } }, createdAt: true },
      },
    },
  });
  if (!c) throw notFound('Customer');
  const stats = {
    total: c.reservations.length,
    completed: c.reservations.filter((r) => r.status === 'COMPLETED').length,
    noShows: c.reservations.filter((r) => r.status === 'NO_SHOW').length,
    cancelled: c.reservations.filter((r) => r.status === 'CANCELLED').length,
    avgParty: c.reservations.length ? +(c.reservations.reduce((s, r) => s + r.partySize, 0) / c.reservations.length).toFixed(1) : 0,
  };
  const activity = await prisma.activityLog.findMany({
    where: { entityType: 'reservation', entityId: { in: c.reservations.map((r) => String(r.id)) } },
    orderBy: { createdAt: 'desc' },
    take: 15,
    include: { user: { select: { name: true } } },
  });
  res.json({ ...c, stats, activity });
}

export async function update(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const before = await prisma.customer.findUnique({ where: { id } });
  if (!before) throw notFound('Customer');
  const c = await prisma.customer.update({ where: { id }, data: req.body });
  const summary = before.isVip !== c.isVip ? `${c.isVip ? 'Marked' : 'Removed'} ${c.name} as VIP` : `Updated customer ${c.name}`;
  await logActivity(req, { action: 'customer.update', entityType: 'customer', entityId: id, summary });
  res.json(c);
}

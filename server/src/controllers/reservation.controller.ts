import type { Request, Response } from 'express';
import type { Prisma, ReservationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { pageParams, paged, parseId, str } from '../lib/utils';
import { dateOnly, isValidDate, todayLocal, addDays } from '../lib/time';
import { logActivity } from '../services/activity.service';
import * as svc from '../services/reservation.service';

const STATUSES: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

export async function list(req: Request, res: Response) {
  const p = pageParams(req.query, 20);
  const q = str(req.query.q);
  const status = str(req.query.status)?.toUpperCase() as ReservationStatus | undefined;
  const from = str(req.query.from);
  const to = str(req.query.to);
  const scope = str(req.query.scope); // today | upcoming | past
  const today = todayLocal();

  const dateFilter: Prisma.DateTimeFilter = {};
  if (from && isValidDate(from)) dateFilter.gte = dateOnly(from);
  if (to && isValidDate(to)) dateFilter.lte = dateOnly(to);
  if (scope === 'today') Object.assign(dateFilter, { gte: dateOnly(today), lte: dateOnly(today) });
  if (scope === 'upcoming') dateFilter.gte = dateOnly(today);
  if (scope === 'past') dateFilter.lt = dateOnly(today);

  const where: Prisma.ReservationWhereInput = {
    ...(status && STATUSES.includes(status) ? { status } : {}),
    ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}),
    ...(req.query.tableId ? { tableId: Number(req.query.tableId) } : {}),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { guestName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };
  const asc = scope !== 'past' && req.query.sort !== 'newest';
  const [rows, total] = await Promise.all([
    prisma.reservation.findMany({
      where,
      skip: p.skip,
      take: p.take,
      orderBy: req.query.sort === 'created' ? { createdAt: 'desc' } : [{ startAt: asc ? 'asc' : 'desc' }],
      include: { table: { select: { id: true, label: true, area: true, capacity: true } }, customer: { select: { id: true, isVip: true } } },
    }),
    prisma.reservation.count({ where }),
  ]);
  const counts = await prisma.reservation.groupBy({ by: ['status'], where: { ...where, status: undefined }, _count: true });
  res.json({ ...paged(rows, total, p), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
}

export async function get(req: Request, res: Response) {
  const r = await prisma.reservation.findUnique({
    where: { id: parseId(req.params.id) },
    include: {
      table: true,
      customer: { include: { _count: { select: { reservations: true } } } },
    },
  });
  if (!r) throw notFound('Reservation');
  const history = await prisma.reservation.findMany({
    where: { customerId: r.customerId, id: { not: r.id } },
    select: { id: true, code: true, date: true, time: true, partySize: true, status: true },
    orderBy: { startAt: 'desc' },
    take: 10,
  });
  const activity = await prisma.activityLog.findMany({
    where: { entityType: 'reservation', entityId: String(r.id) },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: { user: { select: { name: true } } },
  });
  res.json({ ...r, history, activity });
}

export async function create(req: Request, res: Response) {
  const { tableId, status, source, internalNotes, ...input } = req.body;
  const r = await svc.createReservation(input, { source, tableId, status, internalNotes, enforceLeadTime: false });
  await logActivity(req, { action: 'reservation.create', entityType: 'reservation', entityId: r.id, summary: `Created ${r.code} for ${r.guestName} (${r.partySize})` });
  res.status(201).json(r);
}

export async function update(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const before = await prisma.reservation.findUnique({ where: { id }, include: { table: true } });
  if (!before) throw notFound('Reservation');
  const r = await svc.updateReservation(id, req.body);
  const parts: string[] = [];
  if (before.status !== r.status) parts.push(`status ${before.status} → ${r.status}`);
  if (before.tableId !== r.tableId) parts.push(`table ${before.table?.label ?? '—'} → ${r.table?.label ?? '—'}`);
  if (before.startAt.getTime() !== r.startAt.getTime()) parts.push(`rescheduled to ${r.date.toISOString().slice(0, 10)} ${r.time}`);
  if (before.partySize !== r.partySize) parts.push(`party ${before.partySize} → ${r.partySize}`);
  if (before.internalNotes !== r.internalNotes) parts.push('notes updated');
  await logActivity(req, {
    action: 'reservation.update',
    entityType: 'reservation',
    entityId: id,
    summary: `${r.code}: ${parts.join(', ') || 'details updated'}`,
  });
  res.json(r);
}

export async function remove(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const r = await prisma.reservation.findUnique({ where: { id } });
  if (!r) throw notFound('Reservation');
  if (!['CANCELLED', 'NO_SHOW'].includes(r.status)) throw badRequest('Only cancelled or no-show reservations can be deleted.');
  await prisma.reservation.delete({ where: { id } });
  await logActivity(req, { action: 'reservation.delete', entityType: 'reservation', entityId: id, summary: `Deleted ${r.code}` });
  res.status(204).end();
}

/** Compact data for month/week calendar views. */
export async function calendar(req: Request, res: Response) {
  const from = str(req.query.from) ?? todayLocal();
  const to = str(req.query.to) ?? addDays(from, 41);
  if (!isValidDate(from) || !isValidDate(to)) throw badRequest('Invalid range');
  if (dateOnly(to).getTime() - dateOnly(from).getTime() > 1000 * 60 * 60 * 24 * 62) throw badRequest('Range too large (max 62 days)');
  const rows = await prisma.reservation.findMany({
    where: { date: { gte: dateOnly(from), lte: dateOnly(to) }, ...(req.query.includeCancelled === 'true' ? {} : { status: { notIn: ['CANCELLED'] } }) },
    select: { id: true, code: true, guestName: true, date: true, time: true, partySize: true, status: true, table: { select: { label: true } } },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
  });
  res.json(rows);
}

/** Timeline of tables for a single day (for the floor/assignment view). */
export async function dayBoard(req: Request, res: Response) {
  const date = str(req.query.date) ?? todayLocal();
  if (!isValidDate(date)) throw badRequest('Invalid date');
  const [tables, reservations, slots] = await Promise.all([
    prisma.diningTable.findMany({ where: { isActive: true }, orderBy: [{ area: 'asc' }, { label: 'asc' }] }),
    prisma.reservation.findMany({
      where: { date: dateOnly(date), status: { in: svc.ACTIVE_STATUSES } },
      select: { id: true, code: true, guestName: true, time: true, startAt: true, endAt: true, partySize: true, status: true, tableId: true },
      orderBy: { startAt: 'asc' },
    }),
    svc.bookableSlots(date, { applyLeadTime: false }),
  ]);
  res.json({ date, tables, reservations, slots: slots.map((s) => s.time) });
}

/** Tables free for a given reservation's time window (used by the assign dialog). */
export async function freeTables(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const r = await prisma.reservation.findUnique({ where: { id } });
  if (!r) throw notFound('Reservation');
  const [tables, overlapping] = await Promise.all([
    prisma.diningTable.findMany({ where: { isActive: true }, orderBy: [{ area: 'asc' }, { capacity: 'asc' }] }),
    prisma.reservation.findMany({
      where: { id: { not: id }, status: { in: svc.ACTIVE_STATUSES }, tableId: { not: null }, startAt: { lt: r.endAt }, endAt: { gt: r.startAt } },
      select: { tableId: true, code: true, time: true },
    }),
  ]);
  res.json(
    tables.map((t) => {
      const clash = overlapping.find((o) => o.tableId === t.id);
      return { ...t, fits: t.capacity >= r.partySize, available: !clash, clash: clash ? `${clash.code} at ${clash.time}` : null };
    }),
  );
}

// ───── Tables ─────

export async function listTables(_req: Request, res: Response) {
  const today = dateOnly(todayLocal());
  const tables = await prisma.diningTable.findMany({
    orderBy: [{ area: 'asc' }, { label: 'asc' }],
    include: { _count: { select: { reservations: { where: { date: { gte: today }, status: { in: svc.ACTIVE_STATUSES } } } } } },
  });
  res.json(tables.map(({ _count, ...t }) => ({ ...t, upcomingReservations: _count.reservations })));
}

export async function createTable(req: Request, res: Response) {
  const t = await prisma.diningTable.create({ data: req.body });
  await logActivity(req, { action: 'table.create', entityType: 'table', entityId: t.id, summary: `Added table ${t.label} (${t.capacity} seats)` });
  res.status(201).json(t);
}

export async function updateTable(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const future = await prisma.reservation.findFirst({
    where: { tableId: id, status: { in: svc.ACTIVE_STATUSES }, endAt: { gt: new Date() }, partySize: { gt: req.body.capacity } },
  });
  if (future) throw conflict(`Reservation ${future.code} (${future.partySize} guests) is assigned to this table. Reassign it before reducing capacity.`);
  const t = await prisma.diningTable.update({ where: { id }, data: req.body });
  await logActivity(req, { action: 'table.update', entityType: 'table', entityId: id, summary: `Updated table ${t.label}` });
  res.json(t);
}

export async function deleteTable(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const upcoming = await prisma.reservation.count({ where: { tableId: id, status: { in: svc.ACTIVE_STATUSES }, endAt: { gt: new Date() } } });
  if (upcoming) throw conflict(`This table has ${upcoming} upcoming reservation(s). Reassign them or deactivate the table instead.`);
  const t = await prisma.diningTable.delete({ where: { id } });
  await logActivity(req, { action: 'table.delete', entityType: 'table', entityId: id, summary: `Removed table ${t.label}` });
  res.status(204).end();
}

import { Prisma, type ReservationStatus, type SeatingPreference } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { reservationCode } from '../lib/utils';
import {
  addDays,
  dateOnly,
  instantToLocal,
  isValidDate,
  localToInstant,
  minutesToTime,
  timeToMinutes,
  todayLocal,
  weekdayOf,
} from '../lib/time';
import { getSetting } from './settings.service';
import { sendMail } from './mail.service';
import { env } from '../config/env';

export const ACTIVE_STATUSES: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'SEATED'];

/** Allowed status transitions. Admins can move "backwards" to undo mistakes. */
export const STATUS_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  PENDING: ['CONFIRMED', 'SEATED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['PENDING', 'SEATED', 'CANCELLED', 'NO_SHOW'],
  SEATED: ['COMPLETED', 'CONFIRMED'],
  COMPLETED: ['SEATED'],
  CANCELLED: ['PENDING', 'CONFIRMED'],
  NO_SHOW: ['CONFIRMED', 'CANCELLED'],
};

type Tx = Prisma.TransactionClient;

interface ServiceWindow {
  openMin: number; // minutes from service-date midnight
  closeMin: number; // may exceed 1440 when closing after midnight
}

/** Opening window for a service date (a night that ends after midnight belongs to the previous date). */
export async function serviceWindow(date: string): Promise<ServiceWindow | null> {
  const hours = await getSetting('hours');
  const day = hours.days.find((d) => d.day === weekdayOf(date));
  if (!day || day.closed) return null;
  const openMin = timeToMinutes(day.open);
  let closeMin = timeToMinutes(day.close);
  if (closeMin <= openMin) closeMin += 1440;
  return { openMin, closeMin };
}

/** Minutes-from-service-midnight for a wall-clock time on a given window (handles after-midnight times). */
function slotMinutes(time: string, win: ServiceWindow): number {
  const m = timeToMinutes(time);
  return m < win.openMin ? m + 1440 : m;
}

export interface Slot {
  time: string;
  minutes: number;
  startAt: Date;
  endAt: Date;
}

/** All bookable start times for a date, respecting hours, last seating and (optionally) lead time. */
export async function bookableSlots(date: string, { applyLeadTime = true } = {}): Promise<Slot[]> {
  const cfg = await getSetting('reservations');
  const win = await serviceWindow(date);
  if (!win) return [];
  const lastStart = win.closeMin - cfg.lastSeatingMinutesBeforeClose;
  const earliest = applyLeadTime ? Date.now() + cfg.leadTimeMinutes * 60_000 : -Infinity;
  const slots: Slot[] = [];
  for (let m = win.openMin; m <= lastStart; m += cfg.slotIntervalMinutes) {
    const startAt = localToInstant(date, '00:00', m);
    if (startAt.getTime() < earliest) continue;
    slots.push({ time: minutesToTime(m), minutes: m, startAt, endAt: new Date(startAt.getTime() + cfg.durationMinutes * 60_000) });
  }
  return slots;
}

interface TableLite {
  id: number;
  label: string;
  area: string;
  capacity: number;
  minCapacity: number;
}

function fits(t: TableLite, partySize: number, pref: SeatingPreference) {
  return t.capacity >= partySize && t.minCapacity <= partySize && (pref === 'NO_PREFERENCE' || t.area === pref);
}

/** Tables sorted best-fit first (smallest adequate capacity). */
async function candidateTables(db: Tx | typeof prisma, partySize: number, pref: SeatingPreference): Promise<TableLite[]> {
  const tables = await db.diningTable.findMany({
    where: { isActive: true },
    select: { id: true, label: true, area: true, capacity: true, minCapacity: true },
    orderBy: [{ capacity: 'asc' }, { label: 'asc' }],
  });
  return tables.filter((t) => fits(t, partySize, pref));
}

async function busyTableIds(db: Tx | typeof prisma, startAt: Date, endAt: Date, excludeId?: number): Promise<Set<number>> {
  const overlapping = await db.reservation.findMany({
    where: {
      status: { in: ACTIVE_STATUSES },
      tableId: { not: null },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { tableId: true },
  });
  return new Set(overlapping.map((r) => r.tableId!));
}

export async function findFreeTable(
  db: Tx | typeof prisma,
  args: { startAt: Date; endAt: Date; partySize: number; preference: SeatingPreference; excludeReservationId?: number },
): Promise<TableLite | null> {
  const [tables, busy] = await Promise.all([
    candidateTables(db, args.partySize, args.preference),
    busyTableIds(db, args.startAt, args.endAt, args.excludeReservationId),
  ]);
  return tables.find((t) => !busy.has(t.id)) ?? null;
}

/** Slot availability for the public booking form, computed with two queries. */
export async function availability(date: string, partySize: number, preference: SeatingPreference) {
  const cfg = await getSetting('reservations');
  if (!isValidDate(date)) throw badRequest('Invalid date');
  const slots = await bookableSlots(date);
  if (!slots.length) return { date, open: Boolean(await serviceWindow(date)), slots: [] as { time: string; available: boolean }[] };
  if (partySize > cfg.maxPartySize) return { date, open: true, slots: slots.map((s) => ({ time: s.time, available: false })) };

  const tables = await candidateTables(prisma, partySize, preference);
  const dayStart = slots[0].startAt;
  const dayEnd = slots[slots.length - 1].endAt;
  const reservations = await prisma.reservation.findMany({
    where: { status: { in: ACTIVE_STATUSES }, tableId: { in: tables.map((t) => t.id) }, startAt: { lt: dayEnd }, endAt: { gt: dayStart } },
    select: { tableId: true, startAt: true, endAt: true },
  });
  return {
    date,
    open: true,
    slots: slots.map((s) => ({
      time: s.time,
      available: tables.some(
        (t) => !reservations.some((r) => r.tableId === t.id && r.startAt < s.endAt && r.endAt > s.startAt),
      ),
    })),
  };
}

export interface CreateReservationInput {
  name: string;
  email: string;
  phone: string;
  date: string;
  time: string;
  partySize: number;
  seatingPreference: SeatingPreference;
  specialRequests?: string;
  occasion?: string;
  marketingOptIn?: boolean;
}

interface CreateOptions {
  source: 'website' | 'admin' | 'phone' | 'walk-in';
  tableId?: number | null;
  status?: ReservationStatus;
  internalNotes?: string;
  /** Staff may book inside lead time; the public may not. */
  enforceLeadTime?: boolean;
}

async function resolveSlot(date: string, time: string, enforceLeadTime: boolean) {
  const cfg = await getSetting('reservations');
  if (!isValidDate(date)) throw badRequest('Please choose a valid date.', { date: 'Invalid date' });
  const today = todayLocal();
  if (date < addDays(today, -1)) throw badRequest('That date is in the past.', { date: 'Date is in the past' });
  if (enforceLeadTime && date > addDays(today, cfg.maxAdvanceDays))
    throw badRequest(`Reservations open ${cfg.maxAdvanceDays} days in advance.`, { date: 'Too far in advance' });
  const win = await serviceWindow(date);
  if (!win) throw badRequest('We are closed on that day.', { date: 'Closed on this day' });
  const slots = await bookableSlots(date, { applyLeadTime: enforceLeadTime });
  const minutes = slotMinutes(time, win);
  const slot = slots.find((s) => s.minutes === minutes);
  if (!slot) {
    // Staff may book any on-the-hour/half-hour time within the opening window.
    if (!enforceLeadTime && minutes >= win.openMin && minutes < win.closeMin) {
      const startAt = localToInstant(date, '00:00', minutes);
      return { startAt, endAt: new Date(startAt.getTime() + cfg.durationMinutes * 60_000), cfg };
    }
    throw badRequest('That time is not available for booking.', { time: 'Choose an available time' });
  }
  return { startAt: slot.startAt, endAt: slot.endAt, cfg };
}

async function alternativeTimes(date: string, partySize: number, pref: SeatingPreference, around: string) {
  const a = await availability(date, partySize, pref).catch(() => null);
  if (!a) return [];
  const target = timeToMinutes(around);
  return a.slots
    .filter((s) => s.available)
    .sort((x, y) => Math.abs(timeToMinutes(x.time) - target) - Math.abs(timeToMinutes(y.time) - target))
    .slice(0, 4)
    .map((s) => s.time)
    .sort();
}

function isRetryable(err: unknown) {
  const msg = err instanceof Error ? err.message : '';
  return (
    (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === 'P2034' || err.code === 'P2002')) ||
    msg.includes('reservations_no_table_overlap') ||
    msg.includes('could not serialize')
  );
}

export async function createReservation(input: CreateReservationInput, opts: CreateOptions) {
  const enforce = opts.enforceLeadTime ?? opts.source === 'website';
  const { startAt, endAt, cfg } = await resolveSlot(input.date, input.time, enforce);
  if (!cfg.enabled && opts.source === 'website') throw badRequest('Online reservations are currently paused. Please call us.');
  if (input.partySize > cfg.maxPartySize && opts.source === 'website')
    throw badRequest(`For parties over ${cfg.maxPartySize}, please contact us about private hire.`, { partySize: 'Party too large' });

  const email = input.email.toLowerCase();

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const reservation = await prisma.$transaction(
        async (tx) => {
          // One active booking per guest per night (prevents accidental duplicate submissions).
          const dup = await tx.reservation.findFirst({
            where: { email, date: dateOnly(input.date), status: { in: ACTIVE_STATUSES } },
          });
          if (dup && opts.source === 'website')
            throw conflict(`You already have a reservation that night (${dup.code}). Manage it from the reservations page.`);

          let tableId: number | null = null;
          if (opts.tableId) {
            const table = await tx.diningTable.findUnique({ where: { id: opts.tableId } });
            if (!table || !table.isActive) throw badRequest('Selected table is not available.', { tableId: 'Invalid table' });
            if (table.capacity < input.partySize)
              throw badRequest(`Table ${table.label} seats up to ${table.capacity}.`, { tableId: 'Insufficient capacity' });
            const busy = await busyTableIds(tx, startAt, endAt);
            if (busy.has(table.id)) throw conflict(`Table ${table.label} is already booked at that time.`, { tableId: 'Already booked' });
            tableId = table.id;
          } else {
            const free = await findFreeTable(tx, { startAt, endAt, partySize: input.partySize, preference: input.seatingPreference });
            if (!free) {
              const alts = await alternativeTimes(input.date, input.partySize, input.seatingPreference, input.time);
              throw conflict(
                alts.length
                  ? `We're fully booked at ${input.time} for that party size. Available nearby: ${alts.join(', ')}.`
                  : 'We are fully booked for that party size on this date. Please try another date or seating area.',
                { time: 'Fully booked' },
              );
            }
            tableId = free.id;
          }

          const customer = await tx.customer.upsert({
            where: { email },
            create: { name: input.name, email, phone: input.phone, marketingOptIn: Boolean(input.marketingOptIn) },
            update: { name: input.name, phone: input.phone, ...(input.marketingOptIn ? { marketingOptIn: true } : {}) },
          });

          const status: ReservationStatus = opts.status ?? (cfg.autoConfirm ? 'CONFIRMED' : 'PENDING');
          return tx.reservation.create({
            data: {
              code: reservationCode(),
              customerId: customer.id,
              tableId,
              guestName: input.name,
              email,
              phone: input.phone,
              date: dateOnly(input.date),
              time: minutesToTime(timeToMinutes(input.time)),
              startAt,
              endAt,
              partySize: input.partySize,
              seatingPreference: input.seatingPreference,
              specialRequests: input.specialRequests || null,
              occasion: input.occasion || null,
              status,
              confirmedAt: status === 'CONFIRMED' ? new Date() : null,
              internalNotes: opts.internalNotes || null,
              source: opts.source,
            },
            include: { table: true },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      void notifyCreated(reservation);
      return reservation;
    } catch (err) {
      if (attempt < 3 && isRetryable(err)) continue;
      throw err;
    }
  }
  throw conflict('We could not complete the booking. Please try again.');
}

export interface UpdateReservationInput {
  status?: ReservationStatus;
  tableId?: number | null;
  internalNotes?: string | null;
  cancelReason?: string | null;
  date?: string;
  time?: string;
  partySize?: number;
  seatingPreference?: SeatingPreference;
  specialRequests?: string | null;
  guestName?: string;
  phone?: string;
}

export async function updateReservation(id: number, input: UpdateReservationInput) {
  const existing = await prisma.reservation.findUnique({ where: { id } });
  if (!existing) throw notFound('Reservation');

  const data: Prisma.ReservationUncheckedUpdateInput = {};
  let { startAt, endAt } = existing;
  const partySize = input.partySize ?? existing.partySize;
  const preference = input.seatingPreference ?? existing.seatingPreference;

  if (input.date || input.time) {
    const date = input.date ?? existing.date.toISOString().slice(0, 10);
    const time = input.time ?? existing.time;
    const slot = await resolveSlot(date, time, false);
    startAt = slot.startAt;
    endAt = slot.endAt;
    Object.assign(data, { date: dateOnly(date), time, startAt, endAt });
  }
  if (input.partySize !== undefined) data.partySize = input.partySize;
  if (input.seatingPreference) data.seatingPreference = input.seatingPreference;
  if (input.internalNotes !== undefined) data.internalNotes = input.internalNotes;
  if (input.specialRequests !== undefined) data.specialRequests = input.specialRequests;
  if (input.guestName) data.guestName = input.guestName;
  if (input.phone) data.phone = input.phone;

  if (input.status && input.status !== existing.status) {
    if (!STATUS_TRANSITIONS[existing.status].includes(input.status))
      throw badRequest(`Cannot change status from ${existing.status} to ${input.status}.`);
    data.status = input.status;
    if (input.status === 'CONFIRMED') data.confirmedAt = new Date();
    if (input.status === 'CANCELLED') {
      data.cancelledAt = new Date();
      data.cancelReason = input.cancelReason ?? 'Cancelled by staff';
    }
  }

  const nextStatus = (data.status as ReservationStatus | undefined) ?? existing.status;
  const willBeActive = ACTIVE_STATUSES.includes(nextStatus);
  const timingChanged = data.startAt !== undefined || input.partySize !== undefined;

  return prisma.$transaction(
    async (tx) => {
      if (input.tableId !== undefined && input.tableId !== null) {
        const table = await tx.diningTable.findUnique({ where: { id: input.tableId } });
        if (!table || !table.isActive) throw badRequest('Selected table is not available.', { tableId: 'Invalid table' });
        if (table.capacity < partySize)
          throw badRequest(`Table ${table.label} seats up to ${table.capacity}.`, { tableId: 'Insufficient capacity' });
        if (willBeActive && (await busyTableIds(tx, startAt, endAt, id)).has(table.id))
          throw conflict(`Table ${table.label} is already booked for an overlapping time.`, { tableId: 'Already booked' });
        data.tableId = table.id;
      } else if (input.tableId === null) {
        data.tableId = null;
      } else if (willBeActive && (timingChanged || !ACTIVE_STATUSES.includes(existing.status))) {
        // Re-validate current table after reschedule / reinstatement; auto-reassign if needed.
        const current = existing.tableId ? await tx.diningTable.findUnique({ where: { id: existing.tableId } }) : null;
        const busy = await busyTableIds(tx, startAt, endAt, id);
        const ok = current && current.isActive && current.capacity >= partySize && !busy.has(current.id);
        if (!ok) {
          const free = await findFreeTable(tx, { startAt, endAt, partySize, preference, excludeReservationId: id });
          if (!free) throw conflict('No table is free for that time and party size.');
          data.tableId = free.id;
        }
      }
      return tx.reservation.update({ where: { id }, data, include: { table: true, customer: true } });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  ).then((updated) => {
    if (data.status === 'CONFIRMED') void notifyStatus(updated, 'confirmed');
    if (data.status === 'CANCELLED') void notifyStatus(updated, 'cancelled');
    return updated;
  });
}

/** Public lookup — requires both the code and the email used to book. */
export async function findByCodeAndEmail(code: string, email: string) {
  const r = await prisma.reservation.findUnique({ where: { code: code.trim().toUpperCase() }, include: { table: true } });
  if (!r || r.email !== email.trim().toLowerCase()) throw notFound('Reservation');
  return r;
}

export async function cancelByGuest(code: string, email: string, reason?: string) {
  const r = await findByCodeAndEmail(code, email);
  if (!['PENDING', 'CONFIRMED'].includes(r.status)) throw badRequest(`This reservation is already ${r.status.toLowerCase().replace('_', '-')}.`);
  if (r.startAt.getTime() < Date.now()) throw badRequest('Past reservations cannot be cancelled online.');
  const updated = await prisma.reservation.update({
    where: { id: r.id },
    data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason?.slice(0, 255) || 'Cancelled by guest' },
    include: { table: true },
  });
  void notifyStatus(updated, 'cancelled');
  return updated;
}

/** Shape safe to return to the public (no internal notes / table internals). */
export function publicReservation(r: {
  code: string; guestName: string; date: Date; time: string; partySize: number; status: ReservationStatus;
  seatingPreference: SeatingPreference; specialRequests: string | null; occasion: string | null; startAt: Date; createdAt: Date;
}) {
  return {
    code: r.code,
    name: r.guestName,
    date: r.date.toISOString().slice(0, 10),
    time: r.time,
    partySize: r.partySize,
    status: r.status,
    seatingPreference: r.seatingPreference,
    specialRequests: r.specialRequests,
    occasion: r.occasion,
    canCancel: ['PENDING', 'CONFIRMED'].includes(r.status) && r.startAt.getTime() > Date.now(),
    createdAt: r.createdAt,
  };
}

// ───────── notifications ─────────

type ResForMail = { code: string; guestName: string; email: string; date: Date; time: string; partySize: number; status: ReservationStatus; phone: string; specialRequests: string | null };

function rows(r: ResForMail): [string, string][] {
  const d = r.date.toISOString().slice(0, 10);
  const pretty = new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return [
    ['Reference', r.code],
    ['Name', r.guestName],
    ['Date', pretty],
    ['Time', r.time],
    ['Guests', String(r.partySize)],
    ['Status', r.status.charAt(0) + r.status.slice(1).toLowerCase().replace('_', '-')],
  ];
}

async function notifyCreated(r: ResForMail) {
  const manage = `${env.PUBLIC_SITE_URL}/reservations?code=${encodeURIComponent(r.code)}`;
  await sendMail(
    r.email,
    `Reservation ${r.status === 'CONFIRMED' ? 'confirmed' : 'received'} — ${r.code}`,
    r.status === 'CONFIRMED' ? 'Your table is confirmed' : 'We have your request',
    rows(r),
    r.status === 'CONFIRMED'
      ? `Thank you, ${r.guestName}. We look forward to welcoming you. Manage your booking: ${manage}`
      : `Thank you, ${r.guestName}. Our team will confirm your table shortly. Track or cancel your booking: ${manage}`,
  );
  if (env.NOTIFY_EMAIL) {
    await sendMail(env.NOTIFY_EMAIL, `New reservation ${r.code}`, 'New reservation', [...rows(r), ['Phone', r.phone], ['Requests', r.specialRequests ?? '—']], 'A new reservation was made.');
  }
}

async function notifyStatus(r: ResForMail, kind: 'confirmed' | 'cancelled') {
  await sendMail(
    r.email,
    `Reservation ${kind} — ${r.code}`,
    kind === 'confirmed' ? 'Your table is confirmed' : 'Your reservation was cancelled',
    rows(r),
    kind === 'confirmed' ? `See you soon, ${r.guestName}.` : `Your reservation ${r.code} has been cancelled. We hope to see you another night.`,
  );
}

export { instantToLocal };

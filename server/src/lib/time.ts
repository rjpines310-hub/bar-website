import { env } from '../config/env';

/**
 * The venue operates on a fixed UTC offset (configurable via VENUE_UTC_OFFSET).
 * Booking dates/times are captured as local wall-clock values and converted here.
 */
export const offsetMinutes = (() => {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(env.VENUE_UTC_OFFSET)!;
  const mins = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -mins : mins;
})();

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(mins: number): string {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Local "YYYY-MM-DD" + "HH:MM" (+ optional extra minutes) → UTC instant. */
export function localToInstant(date: string, time: string, addMinutes = 0): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const utcMs = Date.UTC(y, mo - 1, d, 0, 0) + (timeToMinutes(time) + addMinutes - offsetMinutes) * 60_000;
  return new Date(utcMs);
}

/** UTC instant → local wall-clock parts. */
export function instantToLocal(instant: Date): { date: string; time: string; weekday: number } {
  const shifted = new Date(instant.getTime() + offsetMinutes * 60_000);
  const date = shifted.toISOString().slice(0, 10);
  const time = shifted.toISOString().slice(11, 16);
  return { date, time, weekday: shifted.getUTCDay() };
}

export function todayLocal(): string {
  return instantToLocal(new Date()).date;
}

/** "YYYY-MM-DD" → Date at UTC midnight (Prisma @db.Date representation). */
export function dateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function isValidDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = dateOnly(date);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function weekdayOf(date: string): number {
  return dateOnly(date).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const d = dateOnly(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

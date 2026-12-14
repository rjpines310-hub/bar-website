import type { EventType, ReservationStatus, SeatingPreference } from './types';

let currency = 'PHP';
let locale = 'en-PH';
export function configureFormat(c: string, l: string) {
  currency = c;
  locale = l;
}

export function money(n: number | null | undefined, opts: { compact?: boolean; decimals?: boolean } = {}) {
  if (n === null || n === undefined) return '—';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: opts.compact ? 'compact' : 'standard',
    maximumFractionDigits: opts.compact ? 1 : opts.decimals ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(n);
}

export function num(n: number, digits = 0) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
}

/** Venue-local date ("YYYY-MM-DD") formatted without timezone drift. */
export function fmtDate(d: string, style: 'long' | 'short' | 'weekday' | 'day' = 'long') {
  const date = new Date(`${d.slice(0, 10)}T12:00:00Z`);
  const o: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : style === 'weekday'
        ? { weekday: 'short', day: 'numeric', month: 'short' }
        : style === 'day'
          ? { day: 'numeric', month: 'short' }
          : { day: 'numeric', month: 'short', year: 'numeric' };
  return date.toLocaleDateString(locale, { ...o, timeZone: 'UTC' });
}

const VENUE_TZ: string = import.meta.env.VITE_VENUE_TIMEZONE || 'Asia/Manila';

export function fmtDateTime(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) {
  return new Date(iso).toLocaleString(locale, { ...opts, timeZone: VENUE_TZ });
}

export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m));
  return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}

export function fmtEventTime(iso: string) {
  return new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: VENUE_TZ });
}

export function venueDateParts(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString(locale, { day: '2-digit', timeZone: VENUE_TZ }),
    month: d.toLocaleDateString(locale, { month: 'short', timeZone: VENUE_TZ }),
    weekday: d.toLocaleDateString(locale, { weekday: 'long', timeZone: VENUE_TZ }),
  };
}

export function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (Math.abs(diff) < 60) return 'just now';
  if (Math.abs(diff) < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (Math.abs(diff) < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (Math.abs(diff) < 86400 * 30) return rtf.format(-Math.round(diff / 86400), 'day');
  return fmtDateTime(iso, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Today's date in the venue's timezone. */
export function todayVenue() {
  return new Date().toLocaleDateString('en-CA', { timeZone: VENUE_TZ });
}

export function addDaysISO(d: string, n: number) {
  const date = new Date(`${d}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  PENDING: 'Pending', CONFIRMED: 'Confirmed', SEATED: 'Seated', COMPLETED: 'Completed', CANCELLED: 'Cancelled', NO_SHOW: 'No-show',
};

export const SEATING_LABEL: Record<SeatingPreference, string> = {
  NO_PREFERENCE: 'No preference', BAR_COUNTER: 'Bar counter', LOUNGE: 'Lounge', BOOTH: 'Booth', TERRACE: 'Terrace', VIP_ROOM: 'VIP room',
};

export const EVENT_TYPE_LABEL: Record<EventType, string> = {
  DJ_NIGHT: 'DJ Night', LIVE_MUSIC: 'Live Music', TASTING: 'Tasting', HAPPY_HOUR: 'Happy Hour', THEME_NIGHT: 'Theme Night', PRIVATE: 'Private Event', SPECIAL: 'Special',
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function titleCase(s: string) {
  return s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function promoValue(p: { discountType: string; discountValue: number | null }) {
  switch (p.discountType) {
    case 'PERCENTAGE': return `${p.discountValue}% off`;
    case 'FIXED_AMOUNT': return `${money(p.discountValue)} off`;
    case 'SPECIAL_PRICE': return `${money(p.discountValue)} special`;
    default: return 'Buy one, get one';
  }
}

export function promoSchedule(p: { daysOfWeek: number[]; startTime: string | null; endTime: string | null }) {
  const days = p.daysOfWeek.length === 0 || p.daysOfWeek.length === 7 ? 'Every day' : compactDays(p.daysOfWeek);
  return p.startTime && p.endTime ? `${days}, ${fmtTime(p.startTime)}–${fmtTime(p.endTime)}` : days;
}

function compactDays(days: number[]) {
  const sorted = [...days].sort();
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (contiguous && sorted.length > 2) return `${WEEKDAYS_SHORT[sorted[0]]}–${WEEKDAYS_SHORT[sorted[sorted.length - 1]]}`;
  return sorted.map((d) => WEEKDAYS_SHORT[d]).join(', ');
}

export function hoursSummary(days: { day: number; open: string; close: string; closed: boolean }[]) {
  // Group consecutive days (Mon→Sun order) with identical hours.
  const order = [1, 2, 3, 4, 5, 6, 0];
  const rows: { label: string; value: string }[] = [];
  let i = 0;
  while (i < order.length) {
    const d = days.find((x) => x.day === order[i])!;
    const value = d.closed ? 'Closed' : `${fmtTime(d.open)} – ${fmtTime(d.close)}`;
    let j = i;
    while (j + 1 < order.length) {
      const n = days.find((x) => x.day === order[j + 1])!;
      const nv = n.closed ? 'Closed' : `${fmtTime(n.open)} – ${fmtTime(n.close)}`;
      if (nv !== value) break;
      j++;
    }
    rows.push({ label: i === j ? WEEKDAYS_SHORT[order[i]] : `${WEEKDAYS_SHORT[order[i]]} – ${WEEKDAYS_SHORT[order[j]]}`, value });
    i = j + 1;
  }
  return rows;
}

/** Offset (minutes east of UTC) of the venue timezone at a given instant. */
function venueOffset(at: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: VENUE_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** ISO instant → value for <input type="datetime-local"> in venue time. */
export function toVenueInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() + venueOffset(d) * 60000).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value (venue time) → ISO instant. */
export function fromVenueInput(local: string) {
  const guess = new Date(`${local}:00Z`);
  return new Date(guess.getTime() - venueOffset(guess) * 60000).toISOString();
}

/** Current weekday (0 = Sunday) and minutes since midnight at the venue. */
export function venueNow(): { dow: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: VENUE_TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { dow, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

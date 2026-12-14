import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { CalendarDays, Check, CircleCheck, Clock, Copy, Minus, Plus, Search, Users } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { SEATING_LABEL, STATUS_LABEL, addDaysISO, fmtDate, fmtTime, todayVenue } from '../../lib/format';
import type { PublicReservation, ReservationStatus, SeatingPreference } from '../../lib/types';
import { useSettings } from '../../context/Settings';
import { useToast } from '../../context/Toast';
import { Badge, Button, Checkbox, ConfirmDialog, ErrorState, Input, Select, Spinner, Textarea } from '../../components/ui';
import { PageHeader } from '../../components/site/SiteLayout';
import { Seo } from '../../components/site/Seo';

const SEATING: SeatingPreference[] = ['NO_PREFERENCE', 'LOUNGE', 'BOOTH', 'BAR_COUNTER', 'TERRACE', 'VIP_ROOM'];
const OCCASIONS = ['', 'Birthday', 'Anniversary', 'Date night', 'Business', 'Celebration', 'Other'];

const statusTone: Record<ReservationStatus, 'gold' | 'success' | 'info' | 'muted' | 'danger' | 'warning'> = {
  PENDING: 'warning', CONFIRMED: 'success', SEATED: 'info', COMPLETED: 'muted', CANCELLED: 'danger', NO_SHOW: 'danger',
};

function BookingForm({ onBooked }: { onBooked: (r: PublicReservation, email: string) => void }) {
  const { settings } = useSettings();
  const cfg = settings?.reservations;
  const today = todayVenue();
  const [date, setDate] = useState(today);
  const [partySize, setPartySize] = useState(2);
  const [seating, setSeating] = useState<SeatingPreference>('NO_PREFERENCE');
  const [time, setTime] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', occasion: '', specialRequests: '', marketingOptIn: false, ageConfirmed: false });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const max = cfg?.maxPartySize ?? 12;
  const avail = useQuery({
    queryKey: ['availability', date, partySize, seating],
    queryFn: () => api.get<{ open: boolean; slots: { time: string; available: boolean }[] }>('/public/reservations/availability', { date, partySize, seatingPreference: seating }),
    enabled: !!date && partySize <= max,
  });
  useEffect(() => setTime(''), [date, partySize, seating]);

  const book = useMutation({
    mutationFn: () => api.post<PublicReservation>('/public/reservations', { ...form, date, time, partySize, seatingPreference: seating }),
    onSuccess: (r) => onBooked(r, form.email),
    onError: (e) => {
      setErrors(fieldErrors(e));
      if (fieldErrors(e).time) avail.refetch();
    },
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!time) e.time = 'Choose a time';
    if (form.name.trim().length < 2) e.name = 'Name is required';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email';
    if (!/^[+()\d\s-]{7,}$/.test(form.phone)) e.phone = 'Enter a valid phone number';
    if (!form.ageConfirmed) e.ageConfirmed = 'Please confirm all guests are of legal drinking age';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  if (cfg && !cfg.enabled) {
    return (
      <div className="border border-line bg-coal p-10 text-center">
        <p className="display text-3xl">Online booking is paused</p>
        <p className="mt-3 text-sm text-muted">Please call us on <a className="text-gold" href={`tel:${settings?.contact.phone.replace(/\s/g, '')}`}>{settings?.contact.phone}</a> to reserve.</p>
      </div>
    );
  }

  const slots = avail.data?.slots ?? [];
  const anyAvailable = slots.some((s) => s.available);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) book.mutate();
      }}
      className="space-y-10"
    >
      {/* Step 1 */}
      <fieldset>
        <legend className="mb-5 flex items-center gap-3"><span className="font-display text-lg text-bronze">I.</span><span className="eyebrow">Your table</span></legend>
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Guests</span>
            <div className="flex h-[42px] items-center justify-between rounded-[3px] border border-line bg-ink/60 px-1.5">
              <button type="button" onClick={() => setPartySize((p) => Math.max(1, p - 1))} className="inline-flex size-8 items-center justify-center text-muted hover:text-cream" aria-label="Fewer guests"><Minus className="size-4" /></button>
              <span className="flex items-center gap-2 text-sm text-cream" aria-live="polite"><Users className="size-4 text-bronze" />{partySize} {partySize === 1 ? 'guest' : 'guests'}</span>
              <button type="button" onClick={() => setPartySize((p) => Math.min(max, p + 1))} className="inline-flex size-8 items-center justify-center text-muted hover:text-cream" aria-label="More guests"><Plus className="size-4" /></button>
            </div>
            {partySize >= max && <p className="text-xs text-dim">Larger group? <Link to="/contact" className="text-gold">Enquire about private hire</Link></p>}
          </div>
          <Input label="Date" type="date" value={date} min={today} max={addDaysISO(today, cfg?.maxAdvanceDays ?? 60)} onChange={(e) => setDate(e.target.value)} error={errors.date} required />
          <Select label="Seating" value={seating} onChange={(e) => setSeating(e.target.value as SeatingPreference)}>
            {SEATING.map((s) => <option key={s} value={s}>{SEATING_LABEL[s]}</option>)}
          </Select>
        </div>
      </fieldset>

      {/* Step 2 */}
      <fieldset>
        <legend className="mb-5 flex items-center gap-3"><span className="font-display text-lg text-bronze">II.</span><span className="eyebrow">Arrival time</span></legend>
        {avail.isLoading ? (
          <div className="flex h-24 items-center justify-center"><Spinner /></div>
        ) : avail.isError ? (
          <ErrorState message={errorMessage(avail.error)} onRetry={() => avail.refetch()} />
        ) : !avail.data?.open ? (
          <p className="border border-line bg-coal px-5 py-6 text-sm text-muted">We're closed on {fmtDate(date)}. Please choose another date.{addDaysISO(date, 1) <= addDaysISO(today, cfg?.maxAdvanceDays ?? 60) && <button type="button" onClick={() => setDate(addDaysISO(date, 1))} className="mt-3 block text-xs font-semibold uppercase tracking-[0.16em] text-gold hover:text-gold-light">Try {fmtDate(addDaysISO(date, 1))} →</button>}</p>
        ) : slots.length === 0 ? (
          <p className="border border-line bg-coal px-5 py-6 text-sm text-muted">{date === today ? 'No more bookable times today.' : 'No bookable times on this date.'} Please choose another date.{addDaysISO(date, 1) <= addDaysISO(today, cfg?.maxAdvanceDays ?? 60) && <button type="button" onClick={() => setDate(addDaysISO(date, 1))} className="mt-3 block text-xs font-semibold uppercase tracking-[0.16em] text-gold hover:text-gold-light">Try {fmtDate(addDaysISO(date, 1))} →</button>}</p>
        ) : !anyAvailable ? (
          <p className="border border-line bg-coal px-5 py-6 text-sm text-muted">
            We're fully booked for {partySize} {seating !== 'NO_PREFERENCE' && `in the ${SEATING_LABEL[seating].toLowerCase()}`} on this date. Try another seating area or date.
            {addDaysISO(date, 1) <= addDaysISO(today, cfg?.maxAdvanceDays ?? 60) && <button type="button" onClick={() => setDate(addDaysISO(date, 1))} className="mt-3 block text-xs font-semibold uppercase tracking-[0.16em] text-gold hover:text-gold-light">Try {fmtDate(addDaysISO(date, 1))} →</button>}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" role="radiogroup" aria-label="Available times">
            {slots.map((s) => (
              <button
                key={s.time}
                type="button"
                role="radio"
                aria-checked={time === s.time}
                disabled={!s.available}
                onClick={() => setTime(s.time)}
                className={clsx(
                  'h-11 rounded-[3px] border text-sm transition',
                  time === s.time ? 'border-gold bg-gold text-ink font-semibold' : s.available ? 'border-line text-parchment hover:border-gold/60 hover:text-cream' : 'cursor-not-allowed border-line/50 text-dim line-through opacity-50',
                )}
              >
                {fmtTime(s.time)}
              </button>
            ))}
          </div>
        )}
        {errors.time && <p className="mt-2 text-xs text-danger" role="alert">{errors.time}</p>}
      </fieldset>

      {/* Step 3 */}
      <fieldset>
        <legend className="mb-5 flex items-center gap-3"><span className="font-display text-lg text-bronze">III.</span><span className="eyebrow">Your details</span></legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Full name" value={form.name} onChange={set('name')} error={errors.name} autoComplete="name" required />
          <Input label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} autoComplete="tel" placeholder="+63 9XX XXX XXXX" required />
          <Input label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} autoComplete="email" required wrapClassName="sm:col-span-2" hint="We'll send your confirmation and reference here." />
          <Select label="Occasion" value={form.occasion} onChange={set('occasion')}>
            {OCCASIONS.map((o) => <option key={o} value={o}>{o || 'None'}</option>)}
          </Select>
          <div className="hidden sm:block" />
          <Textarea label="Special requests" value={form.specialRequests} onChange={set('specialRequests')} maxLength={1000} placeholder="Allergies, accessibility, celebrations…" wrapClassName="sm:col-span-2" error={errors.specialRequests} />
        </div>
        <div className="mt-6 space-y-3">
          <Checkbox
            checked={form.ageConfirmed}
            onChange={(v) => setForm((f) => ({ ...f, ageConfirmed: v }))}
            label={<>All guests in my party are {settings?.general.legalDrinkingAge ?? 18} or older. Valid ID may be requested.</>}
            error={errors.ageConfirmed}
          />
          <Checkbox checked={form.marketingOptIn} onChange={(v) => setForm((f) => ({ ...f, marketingOptIn: v }))} label="Send me occasional news about events and new menus." />
        </div>
      </fieldset>

      {book.isError && !Object.keys(fieldErrors(book.error)).length && <p className="border-l-2 border-danger bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">{errorMessage(book.error)}</p>}
      {book.isError && fieldErrors(book.error).time && <p className="border-l-2 border-danger bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">{errorMessage(book.error)}</p>}

      <div className="flex flex-col gap-4 border-t border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {time ? (
            <>Requesting <span className="text-cream">{fmtDate(date, 'weekday')} at {fmtTime(time)}</span> for <span className="text-cream">{partySize}</span></>
          ) : 'Choose a time to continue'}
        </p>
        <Button type="submit" size="lg" loading={book.isPending} disabled={!time}>Request reservation</Button>
      </div>
    </form>
  );
}

function ReservationSummary({ r, email, onUpdated }: { r: PublicReservation; email: string; onUpdated: (r: PublicReservation) => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.post<PublicReservation>('/public/reservations/cancel', { code: r.code, email }),
    onSuccess: (x) => {
      onUpdated(x);
      setConfirming(false);
      toast('Your reservation has been cancelled.');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const steps: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED'];
  const reached = steps.indexOf(r.status);
  return (
    <div className="border border-line bg-coal">
      <div className="flex flex-col gap-4 border-b border-line p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="eyebrow">Reference</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="font-display text-4xl tracking-wide text-cream">{r.code}</span>
            <button
              onClick={() => navigator.clipboard?.writeText(r.code).then(() => toast('Reference copied', 'info'), () => undefined)}
              className="text-muted hover:text-gold"
              aria-label="Copy reference"
            >
              <Copy className="size-4" />
            </button>
          </div>
        </div>
        <Badge tone={statusTone[r.status]} className="self-start !text-xs sm:self-auto">{STATUS_LABEL[r.status]}</Badge>
      </div>
      <dl className="grid gap-6 p-6 sm:grid-cols-3 sm:p-8">
        <div><dt className="text-[0.68rem] uppercase tracking-[0.16em] text-dim">Date</dt><dd className="mt-1 flex items-center gap-2 text-cream"><CalendarDays className="size-4 text-bronze" />{fmtDate(r.date)}</dd></div>
        <div><dt className="text-[0.68rem] uppercase tracking-[0.16em] text-dim">Time</dt><dd className="mt-1 flex items-center gap-2 text-cream"><Clock className="size-4 text-bronze" />{fmtTime(r.time)}</dd></div>
        <div><dt className="text-[0.68rem] uppercase tracking-[0.16em] text-dim">Party</dt><dd className="mt-1 flex items-center gap-2 text-cream"><Users className="size-4 text-bronze" />{r.partySize} · {SEATING_LABEL[r.seatingPreference]}</dd></div>
        {r.specialRequests && <div className="sm:col-span-3"><dt className="text-[0.68rem] uppercase tracking-[0.16em] text-dim">Requests</dt><dd className="mt-1 text-sm text-parchment">{r.specialRequests}</dd></div>}
      </dl>
      {reached >= 0 && (
        <ol className="flex border-t border-line px-6 py-5 sm:px-8" aria-label="Reservation progress">
          {steps.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2 text-[0.65rem] uppercase tracking-[0.12em]">
              <span className={clsx('inline-flex size-5 shrink-0 items-center justify-center rounded-full border', i <= reached ? 'border-gold bg-gold text-ink' : 'border-line text-dim')}>
                {i <= reached ? <Check className="size-3" /> : i + 1}
              </span>
              <span className={clsx('hidden sm:inline', i <= reached ? 'text-parchment' : 'text-dim')}>{STATUS_LABEL[s]}</span>
              {i < steps.length - 1 && <span className={clsx('mx-2 h-px flex-1', i < reached ? 'bg-gold/60' : 'bg-line')} />}
            </li>
          ))}
        </ol>
      )}
      {r.canCancel && (
        <div className="flex flex-col gap-3 border-t border-line p-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="text-xs text-dim">Plans changed? Cancel online up to your booking time.</p>
          <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>Cancel reservation</Button>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title="Cancel this reservation?"
        message={<>Your table for {r.partySize} on {fmtDate(r.date)} at {fmtTime(r.time)} will be released. This can't be undone online.</>}
        confirmLabel="Yes, cancel it"
        danger
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}

function ManageForm({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<PublicReservation | null>(null);
  const lookup = useMutation({
    mutationFn: () => api.post<PublicReservation>('/public/reservations/lookup', { code, email }),
    onSuccess: setResult,
  });
  return (
    <div className="space-y-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookup.mutate();
        }}
        className="grid gap-4 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
      >
        <Input label="Reference" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GH-XXXXXX" required autoComplete="off" />
        <Input label="Email used to book" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Button type="submit" loading={lookup.isPending} className="h-[42px]"><Search className="size-4" /> Find booking</Button>
      </form>
      {lookup.isError && <p className="border-l-2 border-danger bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">{errorMessage(lookup.error).replace('Reservation not found', 'We could not find a reservation with that reference and email.')}</p>}
      {result && <ReservationSummary r={result} email={email} onUpdated={setResult} />}
    </div>
  );
}

export default function Reservations() {
  const { settings } = useSettings();
  const [params, setParams] = useSearchParams();
  const tab = params.get('manage') || params.get('code') ? 'manage' : 'book';
  const [booked, setBooked] = useState<{ r: PublicReservation; email: string } | null>(null);
  const hoursNote = useMemo(() => settings?.reservations.policy, [settings]);

  return (
    <>
      <Seo title="Reserve a Table" description="Book a table at The Gilded Hour in Poblacion, Makati. Choose your time, seating and party size online." />
      <PageHeader eyebrow="Reservations" title="Save us a seat" intro="Tables are released 60 days ahead. Walk-ins are always welcome at the bar, space permitting." image="https://images.unsplash.com/photo-1525268323446-0505b6fe7778?w=2000&q=70&auto=format&fit=crop" />

      <div className="mx-auto grid max-w-7xl gap-14 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="mb-10 flex gap-8 border-b border-line" role="tablist">
            {[
              { key: 'book', label: 'Book a table' },
              { key: 'manage', label: 'Manage a booking' },
            ].map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => {
                  setBooked(null);
                  setParams(t.key === 'manage' ? { manage: '1' } : {}, { replace: true });
                }}
                className={clsx('-mb-px border-b pb-4 text-xs font-semibold uppercase tracking-[0.2em] transition', tab === t.key ? 'border-gold text-gold-light' : 'border-transparent text-muted hover:text-cream')}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'manage' ? (
            <ManageForm initialCode={params.get('code') ?? ''} />
          ) : booked ? (
            <div className="animate-fade-up space-y-8">
              <div className="flex items-start gap-4">
                <CircleCheck className="mt-1 size-8 shrink-0 text-gold" />
                <div>
                  <h2 className="display text-4xl">{booked.r.status === 'CONFIRMED' ? 'Your table is confirmed' : 'Request received'}</h2>
                  <p className="mt-2 text-muted">
                    Thank you, {booked.r.name.split(' ')[0]}. {booked.r.status === 'CONFIRMED' ? 'We look forward to welcoming you.' : 'Our team will confirm your table shortly.'} A copy has been sent to {booked.email}. Keep your reference to manage or cancel your booking.
                  </p>
                </div>
              </div>
              <ReservationSummary r={booked.r} email={booked.email} onUpdated={(r) => setBooked({ ...booked, r })} />
              <Button variant="outline" onClick={() => setBooked(null)}>Make another reservation</Button>
            </div>
          ) : (
            <BookingForm onBooked={(r, email) => { setBooked({ r, email }); window.scrollTo({ top: 300, behavior: 'smooth' }); }} />
          )}
        </div>

        <aside className="space-y-8 lg:col-span-4">
          <div className="border border-line bg-coal p-7">
            <p className="eyebrow">Good to know</p>
            <p className="mt-4 text-sm leading-relaxed text-muted">{hoursNote}</p>
          </div>
          <div className="border border-line bg-coal p-7">
            <p className="eyebrow">Private hire & large groups</p>
            <p className="mt-4 text-sm leading-relaxed text-muted">Our VIP room seats up to 12, and the whole venue is available for buyouts on select nights.</p>
            <Link to="/contact" className="mt-5 inline-block text-xs font-semibold uppercase tracking-[0.18em] text-gold hover:text-gold-light">Send an enquiry →</Link>
          </div>
          {settings && (
            <div className="border border-line bg-coal p-7">
              <p className="eyebrow">Prefer to call?</p>
              <a href={`tel:${settings.contact.phone.replace(/\s/g, '')}`} className="mt-4 block font-display text-3xl text-cream hover:text-gold-light">{settings.contact.phone}</a>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

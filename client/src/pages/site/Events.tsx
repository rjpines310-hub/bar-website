import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, CalendarDays, CircleCheck, Clock, Mic2, Ticket, Users } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { EVENT_TYPE_LABEL, fmtDateTime, fmtEventTime, money, venueDateParts } from '../../lib/format';
import type { EventItem, EventType, Promotion } from '../../lib/types';
import { Button, ButtonLink, EmptyState, ErrorState, Input, PageLoader, Skeleton, Textarea } from '../../components/ui';
import { PageHeader, SectionHeading } from '../../components/site/SiteLayout';
import { EventCard, PromotionCard } from '../../components/site/EventPieces';
import { Seo } from '../../components/site/Seo';

export function EventsPage() {
  const [type, setType] = useState<EventType | ''>('');
  const { hash } = useLocation();
  const upcoming = useQuery({ queryKey: ['events', 'all-upcoming'], queryFn: () => api.get<EventItem[]>('/public/events', { limit: 30 }) });
  const past = useQuery({ queryKey: ['events', 'past'], queryFn: () => api.get<EventItem[]>('/public/events', { when: 'past', limit: 6 }) });
  const promos = useQuery({ queryKey: ['promotions'], queryFn: () => api.get<Promotion[]>('/public/promotions') });

  useEffect(() => {
    if (hash && promos.data) document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' });
  }, [hash, promos.data]);

  const types = [...new Set((upcoming.data ?? []).map((e) => e.type))];
  const list = (upcoming.data ?? []).filter((e) => !type || e.type === type);

  return (
    <>
      <Seo title="Events & Promotions" description="DJ nights, live jazz, tastings and happy hour offers at The Gilded Hour, Poblacion, Makati." />
      <PageHeader eyebrow="Events & Offers" title="After dark, on the calendar" intro="Resident DJs on weekends, live jazz midweek, and tastings led by our bar team." image="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=2000&q=70&auto=format&fit=crop" />

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
        <div className="mb-10 flex flex-wrap gap-2" role="group" aria-label="Filter by event type">
          {['', ...types].map((t) => (
            <button
              key={t || 'all'}
              onClick={() => setType(t as EventType | '')}
              aria-pressed={type === t}
              className={clsx('rounded-full border px-3.5 py-1.5 text-xs transition', type === t ? 'border-gold bg-gold/15 text-gold-light' : 'border-line text-muted hover:border-gold/40 hover:text-cream')}
            >
              {t ? EVENT_TYPE_LABEL[t as EventType] : 'All events'}
            </button>
          ))}
        </div>
        {upcoming.isLoading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[420px]" />)}</div>
        ) : upcoming.isError ? (
          <ErrorState message={errorMessage(upcoming.error)} onRetry={() => upcoming.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState icon={CalendarDays} title="Nothing scheduled just yet" description="New nights are announced every few weeks. Follow us on Instagram for first word." />
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">{list.map((e) => <EventCard key={e.id} event={e} />)}</div>
        )}
      </section>

      <section id="promotions" className="scroll-mt-28 border-y border-line bg-coal py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHeading eyebrow="Promotions" title="Happy hours & house offers" />
          {promos.isLoading ? (
            <Skeleton className="h-64" />
          ) : (promos.data ?? []).length === 0 ? (
            <p className="text-muted">No promotions are running right now — check back soon.</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">{promos.data!.map((p) => <PromotionCard key={p.id} promo={p} />)}</div>
          )}
          <p className="mt-6 text-xs text-dim">Offers cannot be combined. Subject to availability; terms apply.</p>
        </div>
      </section>

      {(past.data ?? []).length > 0 && (
        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <p className="eyebrow mb-8">Recently</p>
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            {past.data!.map((e) => (
              <Link key={e.id} to={`/events/${e.slug}`} className="group flex items-center gap-5 border-b border-line py-4">
                <div className="size-16 shrink-0 overflow-hidden bg-smoke grayscale transition group-hover:grayscale-0">
                  {e.posterUrl && <img src={e.posterUrl} alt="" loading="lazy" className="size-full object-cover" />}
                </div>
                <div>
                  <p className="text-xs text-dim">{fmtDateTime(e.startAt, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                  <p className="font-display text-xl text-parchment group-hover:text-gold-light">{e.title}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function InquiryForm({ event }: { event: EventItem }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', guests: 2, message: '' });
  const [done, setDone] = useState(false);
  const m = useMutation({ mutationFn: () => api.post(`/public/events/${event.id}/inquiries`, form), onSuccess: () => setDone(true) });
  const errs = fieldErrors(m.error);
  if (done)
    return (
      <div className="animate-fade-up text-center">
        <CircleCheck className="mx-auto size-8 text-gold" />
        <p className="display mt-4 text-3xl">Enquiry sent</p>
        <p className="mt-2 text-sm text-muted">Our events team will reply within one business day.</p>
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
      className="space-y-4"
    >
      <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required error={errs.name} autoComplete="name" />
      <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required error={errs.email} autoComplete="email" />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errs.phone} autoComplete="tel" />
        <Input label="Guests" type="number" min={1} max={100} value={form.guests} onChange={(e) => setForm({ ...form, guests: Number(e.target.value) })} required error={errs.guests} />
      </div>
      <Textarea label="Message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Table for a group, tickets, dietary needs…" error={errs.message} />
      {m.isError && !Object.keys(errs).length && <p className="text-sm text-danger" role="alert">{errorMessage(m.error)}</p>}
      <Button type="submit" full loading={m.isPending}><Ticket className="size-4" /> Send ticket enquiry</Button>
    </form>
  );
}

export function EventDetail() {
  const { slug } = useParams();
  const q = useQuery({ queryKey: ['event', slug], queryFn: () => api.get<EventItem>(`/public/events/${slug}`) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data)
    return (
      <div className="mx-auto max-w-3xl px-5 py-32">
        <EmptyState icon={CalendarDays} title="Event not found" description="It may have ended or been moved." action={<ButtonLink to="/events" variant="outline">See all events</ButtonLink>} />
      </div>
    );
  const e = q.data;
  const d = venueDateParts(e.startAt);
  const isPast = new Date(e.endAt) < new Date();
  return (
    <article>
      <Seo
        title={e.title}
        description={e.summary}
        image={e.posterUrl}
        type="event"
        jsonLd={{ '@context': 'https://schema.org', '@type': 'Event', name: e.title, description: e.summary, startDate: e.startAt, endDate: e.endAt, image: e.posterUrl, eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', performer: e.performer ? { '@type': 'PerformingGroup', name: e.performer } : undefined, offers: { '@type': 'Offer', price: e.coverCharge ?? 0, priceCurrency: 'PHP' } }}
      />
      <div className="grain relative overflow-hidden border-b border-line">
        {e.posterUrl && <img src={e.posterUrl.replace(/w=\d+/, 'w=2000')} alt="" className="absolute inset-0 size-full object-cover opacity-35" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/30" />
        <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-14 sm:px-8 sm:pt-24">
          <Link to="/events" className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted hover:text-gold"><ArrowLeft className="size-4" /> All events</Link>
          <p className="eyebrow mt-10">{EVENT_TYPE_LABEL[e.type]}{isPast && ' · Past event'}</p>
          <h1 className="display mt-4 max-w-4xl text-5xl sm:text-7xl">{e.title}</h1>
          <p className="mt-6 max-w-2xl text-lg text-parchment">{e.summary}</p>
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl gap-14 px-5 py-16 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {e.posterUrl && <img src={e.posterUrl} alt={e.title} className="mb-10 aspect-[16/10] w-full object-cover" />}
          <div className="space-y-5 text-[0.95rem] leading-[1.85] text-muted">
            {e.description.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </div>
        <aside className="lg:col-span-5">
          <div className="sticky top-28 space-y-6">
            <dl className="grid grid-cols-2 gap-px border border-line bg-line">
              {[
                { icon: CalendarDays, label: 'Date', value: `${d.weekday}, ${d.day} ${d.month}` },
                { icon: Clock, label: 'Time', value: `${fmtEventTime(e.startAt)} – ${fmtEventTime(e.endAt)}` },
                { icon: Ticket, label: 'Entry', value: e.coverCharge ? money(e.coverCharge) : 'Free' },
                { icon: e.performer ? Mic2 : Users, label: e.performer ? 'Featuring' : 'Capacity', value: e.performer ?? (e.capacity ? `${e.capacity} guests` : '—') },
              ].map((x) => (
                <div key={x.label} className="bg-coal p-5">
                  <dt className="flex items-center gap-2 text-[0.65rem] uppercase tracking-[0.16em] text-dim"><x.icon className="size-3.5 text-bronze" />{x.label}</dt>
                  <dd className="mt-2 text-sm text-cream">{x.value}</dd>
                </div>
              ))}
            </dl>
            {!isPast && (
              <div className="border border-line bg-coal p-6 sm:p-7">
                <p className="eyebrow">Tickets & tables</p>
                <p className="mb-6 mt-3 text-sm text-muted">Send an enquiry for tickets or a group table — or simply book a table for the night.</p>
                <InquiryForm event={e} />
                <div className="mt-5 border-t border-line pt-5 text-center">
                  <Link to="/reservations" className="text-xs font-semibold uppercase tracking-[0.18em] text-gold hover:text-gold-light">Or reserve a table →</Link>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </article>
  );
}

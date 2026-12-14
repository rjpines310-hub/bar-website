import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Armchair, CalendarDays, ChevronLeft, ChevronRight, ConciergeBell, Crown, List, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { addDaysISO, fmtDate, fmtDateTime, fmtTime, relativeTime, SEATING_LABEL, STATUS_LABEL, todayVenue } from '../../lib/format';
import { useDebounced, useEscape, useScrollLock } from '../../lib/hooks';
import type { ActivityEntry, DiningTable, Paged, Reservation, ReservationStatus, SeatingArea, SeatingPreference } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Pagination, Select, Spinner, Textarea, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, StatusBadge, Table, Tabs, Td, Th } from '../../components/admin/kit';

const STATUSES: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  PENDING: ['CONFIRMED', 'SEATED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['SEATED', 'PENDING', 'CANCELLED', 'NO_SHOW'],
  SEATED: ['COMPLETED', 'CONFIRMED'],
  COMPLETED: ['SEATED'],
  CANCELLED: ['PENDING', 'CONFIRMED'],
  NO_SHOW: ['CONFIRMED', 'CANCELLED'],
};
const ACTION_LABEL: Partial<Record<ReservationStatus, string>> = { CONFIRMED: 'Confirm', SEATED: 'Seat guests', COMPLETED: 'Complete', CANCELLED: 'Cancel / reject', NO_SHOW: 'Mark no-show', PENDING: 'Back to pending' };
const SEATING: SeatingPreference[] = ['NO_PREFERENCE', 'BAR_COUNTER', 'LOUNGE', 'BOOTH', 'TERRACE', 'VIP_ROOM'];
const AREAS: SeatingArea[] = ['BAR_COUNTER', 'LOUNGE', 'BOOTH', 'TERRACE', 'VIP_ROOM'];

type ListResponse = Paged<Reservation> & { counts: Partial<Record<ReservationStatus, number>> };
type Detail = Reservation & {
  customer: { id: number; name: string; isVip: boolean; notes: string | null; _count: { reservations: number } };
  history: { id: number; code: string; date: string; time: string; partySize: number; status: ReservationStatus }[];
  activity: ActivityEntry[];
};

function useInvalidateReservations() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['admin', 'reservations'] });
    qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
    qc.invalidateQueries({ queryKey: ['admin', 'board'] });
  };
}

// ───────── Detail drawer ─────────

function ReservationDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const invalidate = useInvalidateReservations();
  const canEdit = can('reservations.manage');
  useScrollLock(true);
  useEscape(onClose);
  const q = useQuery({ queryKey: ['admin', 'reservations', 'detail', id], queryFn: () => api.get<Detail>(`/admin/reservations/${id}`) });
  const tables = useQuery({
    queryKey: ['admin', 'reservations', 'free-tables', id, q.data?.startAt, q.data?.partySize],
    queryFn: () => api.get<(DiningTable & { fits: boolean; available: boolean; clash: string | null })[]>(`/admin/reservations/${id}/tables`),
    enabled: !!q.data && canEdit,
  });
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [resched, setResched] = useState({ date: '', time: '', partySize: 2 });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (q.data) {
      setNotes(q.data.internalNotes ?? '');
      setResched({ date: q.data.date.slice(0, 10), time: q.data.time, partySize: q.data.partySize });
    }
  }, [q.data]);

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Reservation>(`/admin/reservations/${id}`, body),
    onSuccess: (_r, body) => {
      invalidate();
      setEditing(false);
      setCancelOpen(false);
      toast(body.status ? `Marked ${STATUS_LABEL[body.status as ReservationStatus].toLowerCase()}` : 'Reservation updated');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const del = useMutation({
    mutationFn: () => api.del(`/admin/reservations/${id}`),
    onSuccess: () => { invalidate(); toast('Reservation deleted'); onClose(); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const r = q.data;
  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label="Reservation details">
      <div className="absolute inset-0 animate-fade-in bg-black/60" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-xl animate-fade-in flex-col border-l border-line bg-coal shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <p className="text-xs text-dim">Reservation</p>
            <p className="font-display text-2xl text-cream">{r?.code ?? '…'}</p>
          </div>
          <IconButton label="Close" onClick={onClose}><X className="size-5" /></IconButton>
        </div>
        {q.isLoading ? <PageLoader /> : q.isError || !r ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
          <div className="flex-1 space-y-6 overflow-y-auto p-5">
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={r.status} />
              <span className="text-xs text-dim">via {r.source} · created {relativeTime(r.createdAt)}</span>
            </div>

            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[3px] border border-line bg-line text-sm">
              <div className="bg-ink/50 p-3"><p className="text-[0.65rem] uppercase tracking-wider text-dim">Date</p><p className="mt-1 text-cream">{fmtDate(r.date, 'weekday')}</p></div>
              <div className="bg-ink/50 p-3"><p className="text-[0.65rem] uppercase tracking-wider text-dim">Time</p><p className="mt-1 text-cream">{fmtTime(r.time)}</p></div>
              <div className="bg-ink/50 p-3"><p className="text-[0.65rem] uppercase tracking-wider text-dim">Guests</p><p className="mt-1 text-cream">{r.partySize}</p></div>
            </div>

            {canEdit && (
              <div>
                <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Change status</p>
                <div className="flex flex-wrap gap-2">
                  {TRANSITIONS[r.status].map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant={s === 'CANCELLED' || s === 'NO_SHOW' ? 'danger' : s === 'PENDING' || (r.status === 'SEATED' && s === 'CONFIRMED') || (r.status === 'COMPLETED') ? 'subtle' : 'primary'}
                      loading={update.isPending && update.variables?.status === s}
                      onClick={() => (s === 'CANCELLED' ? setCancelOpen(true) : update.mutate({ status: s }))}
                    >
                      {ACTION_LABEL[s]}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <section>
              <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Guest</p>
              <div className="rounded-[3px] border border-line p-4 text-sm">
                <div className="flex items-center gap-2">
                  <Link to={`/admin/customers/${r.customer.id}`} className="font-medium text-cream hover:text-gold-light">{r.guestName}</Link>
                  {r.customer.isVip && <Badge tone="gold"><Crown className="size-3" /> VIP</Badge>}
                  <span className="ml-auto text-xs text-dim">{r.customer._count.reservations} booking{r.customer._count.reservations === 1 ? '' : 's'}</span>
                </div>
                <p className="mt-2 text-muted"><a href={`mailto:${r.email}`} className="hover:text-gold">{r.email}</a> · <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="hover:text-gold">{r.phone}</a></p>
                {r.customer.notes && <p className="mt-2 border-l-2 border-gold/50 pl-2 text-xs text-parchment">{r.customer.notes}</p>}
              </div>
            </section>

            <section className="grid gap-2 text-sm">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Booking</p>
              <p><span className="text-dim">Seating preference:</span> <span className="text-parchment">{SEATING_LABEL[r.seatingPreference]}</span></p>
              {r.occasion && <p><span className="text-dim">Occasion:</span> <span className="text-parchment">{r.occasion}</span></p>}
              {r.specialRequests && <p className="rounded-[3px] bg-amber/5 p-3 text-parchment"><span className="text-amber">Request: </span>{r.specialRequests}</p>}
              {r.cancelReason && <p><span className="text-dim">Cancellation:</span> <span className="text-parchment">{r.cancelReason}</span></p>}
            </section>

            <section>
              <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Table</p>
              {canEdit ? (
                tables.isLoading ? <Spinner /> : (
                  <Select
                    aria-label="Assign table"
                    value={r.tableId ?? ''}
                    onChange={(e) => update.mutate({ tableId: e.target.value ? Number(e.target.value) : null })}
                    hint="Only tables that fit the party and are free for this time can be chosen."
                  >
                    <option value="">Unassigned</option>
                    {(tables.data ?? []).map((t) => (
                      <option key={t.id} value={t.id} disabled={t.id !== r.tableId && (!t.fits || !t.available)}>
                        {t.label} · {SEATING_LABEL[t.area]} · seats {t.capacity}{!t.fits ? ' (too small)' : !t.available && t.id !== r.tableId ? ` (booked: ${t.clash})` : ''}
                      </option>
                    ))}
                  </Select>
                )
              ) : (
                <p className="text-sm text-parchment">{r.table ? `${r.table.label} · ${SEATING_LABEL[r.table.area]}` : 'Unassigned'}</p>
              )}
            </section>

            {canEdit && (
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Reschedule</p>
                  {!editing && <button className="text-xs text-gold hover:underline" onClick={() => setEditing(true)}><Pencil className="mr-1 inline size-3" />Edit</button>}
                </div>
                {editing && (
                  <div className="grid grid-cols-3 gap-3 rounded-[3px] border border-line p-3">
                    <Input label="Date" type="date" value={resched.date} onChange={(e) => setResched({ ...resched, date: e.target.value })} error={fieldErrors(update.error).date} />
                    <Input label="Time" type="time" step={900} value={resched.time} onChange={(e) => setResched({ ...resched, time: e.target.value })} error={fieldErrors(update.error).time} />
                    <Input label="Guests" type="number" min={1} max={50} value={resched.partySize} onChange={(e) => setResched({ ...resched, partySize: Number(e.target.value) })} />
                    <div className="col-span-3 flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
                      <Button size="sm" loading={update.isPending} onClick={() => update.mutate(resched)}>Save changes</Button>
                    </div>
                  </div>
                )}
              </section>
            )}

            <section>
              <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Internal notes</p>
              {canEdit ? (
                <>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Visible to staff only" aria-label="Internal notes" />
                  <div className="mt-2 flex justify-end">
                    <Button size="sm" variant="subtle" disabled={notes === (r.internalNotes ?? '')} loading={update.isPending && 'internalNotes' in (update.variables ?? {})} onClick={() => update.mutate({ internalNotes: notes })}>Save note</Button>
                  </div>
                </>
              ) : <p className="text-sm text-parchment">{r.internalNotes || '—'}</p>}
            </section>

            {r.history.length > 0 && (
              <section>
                <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Previous visits</p>
                <ul className="divide-y divide-line/60 rounded-[3px] border border-line text-xs">
                  {r.history.map((h) => (
                    <li key={h.id} className="flex items-center justify-between px-3 py-2"><span className="text-parchment">{fmtDate(h.date, 'short')} · {fmtTime(h.time)} · {h.partySize}p</span><StatusBadge status={h.status} /></li>
                  ))}
                </ul>
              </section>
            )}

            {r.activity.length > 0 && (
              <section>
                <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">Timeline</p>
                <ol className="space-y-2 border-l border-line pl-4 text-xs">
                  {r.activity.map((a) => (
                    <li key={a.id}><p className="text-parchment">{a.summary}</p><p className="text-dim">{a.user?.name ?? 'Guest'} · {fmtDateTime(a.createdAt)}</p></li>
                  ))}
                </ol>
              </section>
            )}

            {canEdit && ['CANCELLED', 'NO_SHOW'].includes(r.status) && (
              <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}><Trash2 className="size-3.5" /> Delete record</Button>
            )}
          </div>
        )}
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel reservation" size="sm" footer={<><Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep it</Button><Button variant="danger" loading={update.isPending} onClick={() => update.mutate({ status: 'CANCELLED', cancelReason: cancelReason || 'Cancelled by staff' })}>Cancel reservation</Button></>}>
        <p className="mb-4 text-sm text-muted">The guest will be emailed. Optionally record why:</p>
        <Select label="Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
          <option value="">Cancelled by staff</option>
          <option>Guest requested by phone</option>
          <option>Request rejected — fully booked</option>
          <option>Request rejected — private event</option>
          <option>Duplicate booking</option>
        </Select>
      </Modal>
      <ConfirmDialog open={deleteOpen} title="Delete reservation record?" message="This permanently removes the record from history and reports." danger confirmLabel="Delete" loading={del.isPending} onConfirm={() => del.mutate()} onClose={() => setDeleteOpen(false)} />
    </div>
  );
}

// ───────── Create modal ─────────

function CreateReservationModal({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate?: string }) {
  const toast = useToast();
  const invalidate = useInvalidateReservations();
  const blank = { name: '', email: '', phone: '', date: defaultDate ?? todayVenue(), time: '19:00', partySize: 2, seatingPreference: 'NO_PREFERENCE' as SeatingPreference, specialRequests: '', occasion: '', source: 'phone', status: 'CONFIRMED', tableId: '', internalNotes: '' };
  const [f, setF] = useState(blank);
  useEffect(() => { if (open) setF({ ...blank, date: defaultDate ?? todayVenue() }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);
  const tables = useQuery({ queryKey: ['admin', 'tables'], queryFn: () => api.get<DiningTable[]>('/admin/tables'), enabled: open });
  const m = useMutation({
    mutationFn: () => api.post<Reservation>('/admin/reservations', { ...f, tableId: f.tableId ? Number(f.tableId) : null }),
    onSuccess: (r) => { invalidate(); toast(`Reservation ${r.code} created`); onClose(); },
  });
  const e = fieldErrors(m.error);
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal open={open} onClose={onClose} title="New reservation" description="Phone bookings, walk-ins and staff-made reservations." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Create reservation</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Guest name" value={f.name} onChange={set('name')} error={e.name} required />
        <Input label="Phone" value={f.phone} onChange={set('phone')} error={e.phone} required />
        <Input label="Email" type="email" value={f.email} onChange={set('email')} error={e.email} required wrapClassName="sm:col-span-2" hint="Used to link the booking to the customer record." />
        <Input label="Date" type="date" value={f.date} onChange={set('date')} error={e.date} required />
        <Input label="Time" type="time" step={900} value={f.time} onChange={set('time')} error={e.time} required />
        <Input label="Guests" type="number" min={1} max={50} value={f.partySize} onChange={(ev) => setF({ ...f, partySize: Number(ev.target.value) })} error={e.partySize} required />
        <Select label="Seating" value={f.seatingPreference} onChange={set('seatingPreference')}>{SEATING.map((s) => <option key={s} value={s}>{SEATING_LABEL[s]}</option>)}</Select>
        <Select label="Table" value={f.tableId} onChange={set('tableId')} error={e.tableId} hint="Leave on auto to pick the best free table.">
          <option value="">Auto-assign</option>
          {(tables.data ?? []).filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.label} · {SEATING_LABEL[t.area]} · {t.capacity} seats</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-4">
          <Select label="Source" value={f.source} onChange={set('source')}><option value="phone">Phone</option><option value="walk-in">Walk-in</option><option value="admin">Staff</option></Select>
          <Select label="Status" value={f.status} onChange={set('status')}>{['PENDING', 'CONFIRMED', 'SEATED'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s as ReservationStatus]}</option>)}</Select>
        </div>
        <Textarea label="Guest requests" value={f.specialRequests} onChange={set('specialRequests')} wrapClassName="sm:col-span-2" />
        <Textarea label="Internal notes" value={f.internalNotes} onChange={set('internalNotes')} wrapClassName="sm:col-span-2" />
      </div>
      {m.isError && !Object.keys(e).length && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(m.error)}</p>}
      {m.isError && e.time && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(m.error)}</p>}
    </Modal>
  );
}

// ───────── List page ─────────

export function ReservationsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounced(search);
  const status = params.get('status') ?? '';
  const scope = params.get('scope') ?? 'upcoming';
  const page = Number(params.get('page') ?? 1);
  const openId = Number(params.get('open')) || null;
  const [creating, setCreating] = useState(false);

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v); else n.delete(k);
    if (k !== 'page' && k !== 'open') n.delete('page');
    setParams(n, { replace: true });
  };

  const list = useQuery({
    queryKey: ['admin', 'reservations', { q, status, scope, page }],
    queryFn: () => api.get<ListResponse>('/admin/reservations', { q, status, scope: scope === 'all' ? '' : scope, page, pageSize: 20, sort: scope === 'past' ? 'newest' : undefined }),
    placeholderData: keepPreviousData,
  });
  const counts = list.data?.counts ?? {};
  const totalAll = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <div>
      <PageTitle
        title="Reservations"
        description="Confirm requests, assign tables and track every booking."
        actions={<>
          <Link to="/admin/reservations/calendar" className="inline-flex h-10 items-center gap-2 rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50"><CalendarDays className="size-4" /> Calendar</Link>
          {can('reservations.manage') && <Button onClick={() => setCreating(true)}><Plus className="size-4" /> New reservation</Button>}
        </>}
      />
      <Tabs
        value={status}
        onChange={(v) => setParam('status', v)}
        tabs={[{ value: '', label: 'All', count: totalAll }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], count: counts[s] ?? 0 }))]}
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setParam('q', v); }} placeholder="Search name, email, phone or reference" className="sm:w-96" />
        <FilterSelect label="Date range" value={scope} onChange={(v) => setParam('scope', v)} options={[{ value: 'today', label: 'Tonight' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: 'all', label: 'All dates' }]} />
      </div>

      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState icon={ConciergeBell} title="No reservations found" description="Try a different status, date range or search." />
        ) : (
          <Table>
            <thead><tr><Th>Guest</Th><Th>When</Th><Th>Party</Th><Th>Table</Th><Th>Status</Th><Th>Source</Th></tr></thead>
            <tbody className={clsx(list.isFetching && 'opacity-60')}>
              {list.data!.data.map((r) => (
                <tr key={r.id} onClick={() => setParam('open', String(r.id))} className="cursor-pointer hover:bg-white/[0.025]">
                  <Td>
                    <span className="flex items-center gap-1.5 text-cream">{r.guestName}{r.customer?.isVip && <Crown className="size-3.5 text-gold" aria-label="VIP" />}</span>
                    <span className="text-xs text-dim">{r.code} · {r.phone}</span>
                  </Td>
                  <Td><span className="text-cream">{fmtDate(r.date, 'weekday')}</span><span className="block text-xs text-dim">{fmtTime(r.time)}</span></Td>
                  <Td>{r.partySize}{r.specialRequests && <span className="ml-1.5 text-amber" title={r.specialRequests}>•</span>}</Td>
                  <Td>{r.table ? r.table.label : <span className="text-dim">—</span>}</Td>
                  <Td><StatusBadge status={r.status} /></Td>
                  <Td className="text-xs capitalize text-muted">{r.source}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={(p) => setParam('page', String(p))} />}

      {openId && <ReservationDrawer id={openId} onClose={() => setParam('open', '')} />}
      <CreateReservationModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

// ───────── Calendar ─────────

interface CalRow { id: number; code: string; guestName: string; date: string; time: string; partySize: number; status: ReservationStatus; table: { label: string } | null }

function DayBoard({ date, onOpen }: { date: string; onOpen: (id: number) => void }) {
  const q = useQuery({
    queryKey: ['admin', 'board', date],
    queryFn: () => api.get<{ tables: DiningTable[]; reservations: (CalRow & { tableId: number | null; startAt: string; endAt: string })[]; slots: string[] }>('/admin/reservations/board', { date }),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const { tables, reservations, slots } = q.data;
  if (!slots.length) return <p className="py-8 text-center text-sm text-muted">Closed on this day.</p>;
  // Timeline from first slot to last slot + 2h, 30-minute columns.
  const first = slots[0];
  const [fh, fm] = first.split(':').map(Number);
  const cols = slots.length + 4;
  const colOf = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    let mins = h * 60 + m - (fh * 60 + fm);
    if (mins < 0) mins += 1440;
    return Math.round(mins / 30);
  };
  const unassigned = reservations.filter((r) => !r.tableId);
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[860px]">
        <div className="grid border-b border-line text-[0.65rem] text-dim" style={{ gridTemplateColumns: `80px repeat(${cols}, minmax(0,1fr))` }}>
          <span />
          {Array.from({ length: cols }, (_, i) => {
            const mins = fh * 60 + fm + i * 30;
            const label = `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
            return <span key={i} className="py-1.5">{i % 2 === 0 ? fmtTime(label).replace(':00', '') : ''}</span>;
          })}
        </div>
        {tables.map((t) => (
          <div key={t.id} className="grid items-center border-b border-line/50" style={{ gridTemplateColumns: `80px repeat(${cols}, minmax(0,1fr))` }}>
            <span className="py-2 text-xs text-parchment">{t.label}<span className="ml-1 text-dim">·{t.capacity}</span></span>
            {reservations.filter((r) => r.tableId === t.id).map((r) => {
              const c = colOf(r.time);
              return (
                <button
                  key={r.id}
                  onClick={() => onOpen(r.id)}
                  style={{ gridColumn: `${c + 2} / span 4`, gridRow: 1 }}
                  className={clsx('my-1 truncate rounded-[3px] border px-2 py-1 text-left text-[0.7rem]', r.status === 'PENDING' ? 'border-amber/50 bg-amber/10 text-amber' : r.status === 'SEATED' ? 'border-info/50 bg-info/10 text-info' : 'border-gold/50 bg-gold/15 text-gold-light')}
                  title={`${r.guestName} · ${r.partySize}p · ${fmtTime(r.time)}`}
                >
                  {r.guestName} · {r.partySize}
                </button>
              );
            })}
          </div>
        ))}
        {unassigned.length > 0 && <p className="mt-3 text-xs text-amber">{unassigned.length} active reservation(s) have no table assigned.</p>}
      </div>
    </div>
  );
}

export function ReservationCalendar() {
  const today = todayVenue();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const { can } = useAuth();

  const grid = useMemo(() => {
    const first = `${month}-01`;
    const dow = new Date(`${first}T12:00:00Z`).getUTCDay();
    const start = addDaysISO(first, -((dow + 6) % 7)); // weeks start Monday
    return Array.from({ length: 42 }, (_, i) => addDaysISO(start, i));
  }, [month]);
  const q = useQuery({ queryKey: ['admin', 'calendar', grid[0]], queryFn: () => api.get<CalRow[]>('/admin/reservations/calendar', { from: grid[0], to: grid[41] }) });
  const byDay = useMemo(() => {
    const m = new Map<string, CalRow[]>();
    for (const r of q.data ?? []) { const d = r.date.slice(0, 10); m.set(d, [...(m.get(d) ?? []), r]); }
    return m;
  }, [q.data]);
  const shift = (n: number) => {
    const [y, mo] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, mo - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const dayList = byDay.get(selected) ?? [];
  const monthLabel = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div>
      <PageTitle title="Reservation calendar" description="See the month at a glance and plan the floor for any night." actions={<>
        <Link to="/admin/reservations" className="inline-flex h-10 items-center gap-2 rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50"><List className="size-4" /> List view</Link>
        {can('reservations.manage') && <Button onClick={() => setCreating(true)}><Plus className="size-4" /> New</Button>}
      </>} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Panel className="xl:col-span-3" title={monthLabel} action={<div className="flex gap-1">
          <IconButton label="Previous month" onClick={() => shift(-1)}><ChevronLeft className="size-4" /></IconButton>
          <button className="px-2 text-xs text-gold hover:underline" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Today</button>
          <IconButton label="Next month" onClick={() => shift(1)}><ChevronRight className="size-4" /></IconButton>
        </div>}>
          <div className="grid grid-cols-7 gap-px text-center text-[0.65rem] uppercase tracking-wider text-dim">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="pb-2">{d}</span>)}
          </div>
          <div className={clsx('grid grid-cols-7 gap-1', q.isFetching && 'opacity-60')}>
            {grid.map((d) => {
              const rows = byDay.get(d) ?? [];
              const active = rows.filter((r) => r.status !== 'CANCELLED');
              const covers = active.reduce((s, r) => s + r.partySize, 0);
              const pending = rows.filter((r) => r.status === 'PENDING').length;
              return (
                <button
                  key={d}
                  onClick={() => setSelected(d)}
                  aria-pressed={selected === d}
                  className={clsx('flex min-h-[72px] flex-col items-start rounded-[3px] border p-1.5 text-left transition sm:min-h-[86px] sm:p-2',
                    d.slice(0, 7) !== month && 'opacity-40',
                    selected === d ? 'border-gold bg-gold/10' : 'border-line/60 hover:border-gold/40',
                  )}
                >
                  <span className={clsx('text-xs', d === today ? 'flex size-5 items-center justify-center rounded-full bg-gold font-bold text-ink' : 'text-parchment')}>{Number(d.slice(8))}</span>
                  {active.length > 0 && <span className="mt-auto text-[0.65rem] leading-tight text-cream">{active.length} bkg<span className="hidden sm:inline"> · {covers} cov</span></span>}
                  {pending > 0 && <span className="text-[0.6rem] text-amber">{pending} pending</span>}
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel className="xl:col-span-2" title={fmtDate(selected, 'long')} action={
          <div className="flex rounded-[3px] border border-line text-xs">
            <button onClick={() => setView('list')} className={clsx('px-2.5 py-1', view === 'list' ? 'bg-ash text-cream' : 'text-muted')}>List</button>
            <button onClick={() => setView('board')} className={clsx('px-2.5 py-1', view === 'board' ? 'bg-ash text-cream' : 'text-muted')}>Floor</button>
          </div>
        } bodyClassName={view === 'board' ? 'p-3' : 'p-0'}>
          {view === 'board' ? <DayBoard date={selected} onOpen={setOpenId} /> : dayList.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No reservations on this day.</p>
          ) : (
            <ul className="max-h-[560px] divide-y divide-line/60 overflow-y-auto">
              {dayList.map((r) => (
                <li key={r.id}>
                  <button onClick={() => setOpenId(r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.02]">
                    <span className="w-16 font-display text-lg text-cream">{fmtTime(r.time)}</span>
                    <span className="flex-1 text-sm"><span className="text-cream">{r.guestName}</span><span className="block text-xs text-dim">{r.partySize} guests · {r.table?.label ?? 'no table'}</span></span>
                    <StatusBadge status={r.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {openId && <ReservationDrawer id={openId} onClose={() => setOpenId(null)} />}
      <CreateReservationModal open={creating} onClose={() => setCreating(false)} defaultDate={selected} />
    </div>
  );
}

// ───────── Tables ─────────

export function TablesPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'tables'], queryFn: () => api.get<DiningTable[]>('/admin/tables') });
  const [edit, setEdit] = useState<Partial<DiningTable> | null>(null);
  const [del, setDel] = useState<DiningTable | null>(null);
  const save = useMutation({
    mutationFn: (t: Partial<DiningTable>) => (t.id ? api.put(`/admin/tables/${t.id}`, t) : api.post('/admin/tables', t)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'tables'] }); toast('Table saved'); setEdit(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/tables/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'tables'] }); toast('Table removed'); setDel(null); },
    onError: (e) => { toast(errorMessage(e), 'error'); setDel(null); },
  });
  const e = fieldErrors(save.error);
  const tables = list.data ?? [];
  const totalSeats = tables.filter((t) => t.isActive).reduce((s, t) => s + t.capacity, 0);

  return (
    <div>
      <PageTitle title="Tables & capacity" description={`${tables.filter((t) => t.isActive).length} active tables · ${totalSeats} seats. Reservations are auto-assigned to the smallest free table that fits.`} actions={<Button onClick={() => setEdit({ label: '', area: 'LOUNGE', minCapacity: 1, capacity: 4, isActive: true, notes: '' })}><Plus className="size-4" /> Add table</Button>} />
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : (
        <div className="space-y-6">
          {AREAS.map((area) => {
            const ts = tables.filter((t) => t.area === area);
            if (!ts.length) return null;
            return (
              <Panel key={area} title={`${SEATING_LABEL[area]} · ${ts.reduce((s, t) => s + (t.isActive ? t.capacity : 0), 0)} seats`}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {ts.map((t) => (
                    <div key={t.id} className={clsx('group rounded-[3px] border p-3', t.isActive ? 'border-line bg-ink/40' : 'border-dashed border-line opacity-60')}>
                      <div className="flex items-start justify-between">
                        <span className="font-display text-2xl text-cream">{t.label}</span>
                        <div className="flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                          <IconButton label={`Edit ${t.label}`} onClick={() => setEdit(t)}><Pencil className="size-3.5" /></IconButton>
                          <IconButton label={`Delete ${t.label}`} onClick={() => setDel(t)}><Trash2 className="size-3.5" /></IconButton>
                        </div>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Armchair className="size-3.5" />{t.minCapacity}–{t.capacity} guests</p>
                      <p className="mt-1 text-[0.65rem] text-dim">{t.isActive ? `${t.upcomingReservations ?? 0} upcoming` : 'Inactive'}</p>
                    </div>
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Edit table ${edit.label}` : 'Add table'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => edit && save.mutate(edit)}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="Label" value={edit.label ?? ''} onChange={(ev) => setEdit({ ...edit, label: ev.target.value })} error={e.label} required />
              <Select label="Area" value={edit.area} onChange={(ev) => setEdit({ ...edit, area: ev.target.value as SeatingArea })}>{AREAS.map((a) => <option key={a} value={a}>{SEATING_LABEL[a]}</option>)}</Select>
              <Input label="Min guests" type="number" min={1} value={edit.minCapacity ?? 1} onChange={(ev) => setEdit({ ...edit, minCapacity: Number(ev.target.value) })} error={e.minCapacity} />
              <Input label="Max guests" type="number" min={1} value={edit.capacity ?? 2} onChange={(ev) => setEdit({ ...edit, capacity: Number(ev.target.value) })} error={e.capacity} />
            </div>
            <Input label="Notes" value={edit.notes ?? ''} onChange={(ev) => setEdit({ ...edit, notes: ev.target.value })} />
            <Toggle checked={!!edit.isActive} onChange={(v) => setEdit({ ...edit, isActive: v })} label="Active" description="Inactive tables are never offered for booking." />
            {save.isError && !Object.keys(e).length && <p className="text-sm text-danger">{errorMessage(save.error)}</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title={`Delete table ${del?.label}?`} message="Tables with upcoming reservations can't be deleted — deactivate them instead." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

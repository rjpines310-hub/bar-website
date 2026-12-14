import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, Crown, Mail, Phone, Users } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { fmtDate, fmtDateTime, fmtTime, relativeTime } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import type { ActivityEntry, CustomerRow, Paged, ReservationStatus } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, EmptyState, ErrorState, Input, PageLoader, Pagination, Textarea, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, StatTile, StatusBadge, Table, Td, Th } from '../../components/admin/kit';

export function CustomersPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [vip, setVip] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin', 'customers', { q, vip, sort, page }], queryFn: () => api.get<Paged<CustomerRow>>('/admin/customers', { q, vip, sort, page }), placeholderData: keepPreviousData });
  return (
    <div>
      <PageTitle title="Customers" description="Guest records are created automatically from reservations." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, email or phone" className="sm:w-80" />
        <FilterSelect label="Segment" value={vip} onChange={(v) => { setVip(v); setPage(1); }} options={[{ value: '', label: 'All guests' }, { value: 'true', label: 'VIP only' }]} />
        <FilterSelect label="Sort" value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Last visit' }, { value: 'visits', label: 'Most visits' }, { value: 'newest', label: 'Newest' }, { value: 'name', label: 'Name' }]} />
      </div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={Users} title="No customers found" /> : (
          <Table>
            <thead><tr><Th>Guest</Th><Th>Contact</Th><Th className="text-right">Visits</Th><Th className="text-right">Bookings</Th><Th className="text-right">No-shows</Th><Th>Last visit</Th><Th>Next booking</Th></tr></thead>
            <tbody className={clsx(list.isFetching && 'opacity-60')}>
              {list.data!.data.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-white/[0.025]" onClick={() => navigate(`/admin/customers/${c.id}`)}>
                  <Td><span className="flex items-center gap-1.5 text-cream">{c.name}{c.isVip && <Crown className="size-3.5 text-gold" aria-label="VIP" />}</span></Td>
                  <Td className="text-xs text-muted">{c.email}<br />{c.phone}</Td>
                  <Td className="text-right tabular-nums">{c.completedVisits}</Td>
                  <Td className="text-right tabular-nums">{c.totalReservations}</Td>
                  <Td className={clsx('text-right tabular-nums', c.noShows > 0 && 'text-danger')}>{c.noShows}</Td>
                  <Td className="text-muted">{c.lastVisit ? relativeTime(c.lastVisit) : '—'}</Td>
                  <Td className="text-muted">{c.nextVisit ? fmtDateTime(c.nextVisit, { day: 'numeric', month: 'short' }) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
    </div>
  );
}

interface CustomerDetailData {
  id: number; name: string; email: string; phone: string | null; isVip: boolean; notes: string | null; marketingOptIn: boolean; createdAt: string;
  reservations: { id: number; code: string; date: string; time: string; partySize: number; status: ReservationStatus; occasion: string | null; specialRequests: string | null; table: { label: string } | null }[];
  stats: { total: number; completed: number; noShows: number; cancelled: number; avgParty: number };
  activity: ActivityEntry[];
}

export function CustomerDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const canEdit = can('customers.manage');
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin', 'customers', 'detail', id], queryFn: () => api.get<CustomerDetailData>(`/admin/customers/${id}`) });
  const [notes, setNotes] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => { if (q.data) { setNotes(q.data.notes ?? ''); setPhone(q.data.phone ?? ''); } }, [q.data]);
  const m = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/admin/customers/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'customers'] }); toast('Customer updated'); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const c = q.data;
  return (
    <div>
      <Link to="/admin/customers" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted hover:text-gold"><ArrowLeft className="size-3.5" /> Customers</Link>
      <PageTitle title={c.name} description={`Guest since ${fmtDate(c.createdAt, 'short')}`} actions={c.isVip ? <Badge tone="gold" className="!text-xs"><Crown className="size-3.5" /> VIP guest</Badge> : undefined} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Bookings" value={c.stats.total} />
        <StatTile label="Visits" value={c.stats.completed} />
        <StatTile label="No-shows" value={c.stats.noShows} tone={c.stats.noShows ? 'danger' : undefined} />
        <StatTile label="Cancelled" value={c.stats.cancelled} />
        <StatTile label="Avg party" value={c.stats.avgParty} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6">
          <Panel title="Contact">
            <div className="space-y-3 text-sm">
              <a href={`mailto:${c.email}`} className="flex items-center gap-2 text-parchment hover:text-gold"><Mail className="size-4 text-bronze" />{c.email}</a>
              {canEdit ? (
                <div className="flex items-end gap-2"><Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} wrapClassName="flex-1" /><Button size="sm" variant="subtle" className="mb-1" disabled={phone === (c.phone ?? '')} onClick={() => m.mutate({ phone })}>Save</Button></div>
              ) : c.phone && <p className="flex items-center gap-2 text-parchment"><Phone className="size-4 text-bronze" />{c.phone}</p>}
              <p className="text-xs text-dim">Marketing emails: {c.marketingOptIn ? 'opted in' : 'not opted in'}</p>
            </div>
          </Panel>
          {canEdit && (
            <Panel title="Status & notes">
              <div className="space-y-4">
                <Toggle checked={c.isVip} onChange={(v) => m.mutate({ isVip: v })} label="VIP guest" description="Highlighted across reservations and the dashboard." />
                <Textarea label="Guest notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferences, allergies, favourite drinks…" />
                <Button size="sm" variant="subtle" disabled={notes === (c.notes ?? '')} loading={m.isPending} onClick={() => m.mutate({ notes })}>Save notes</Button>
              </div>
            </Panel>
          )}
          {!canEdit && c.notes && <Panel title="Notes"><p className="text-sm text-parchment">{c.notes}</p></Panel>}
        </div>
        <div className="space-y-6 xl:col-span-2">
          <Panel title="Reservation history" bodyClassName="p-0">
            {c.reservations.length === 0 ? <p className="p-6 text-sm text-muted">No reservations.</p> : (
              <Table>
                <thead><tr><Th>Date</Th><Th>Reference</Th><Th>Party</Th><Th>Table</Th><Th>Occasion</Th><Th>Status</Th></tr></thead>
                <tbody>
                  {c.reservations.map((r) => (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <Td><Link to={`/admin/reservations?open=${r.id}&scope=all`} className="text-cream hover:text-gold-light">{fmtDate(r.date, 'short')}</Link><span className="block text-xs text-dim">{fmtTime(r.time)}</span></Td>
                      <Td className="text-muted">{r.code}</Td>
                      <Td>{r.partySize}</Td>
                      <Td>{r.table?.label ?? '—'}</Td>
                      <Td className="text-muted">{r.occasion ?? '—'}</Td>
                      <Td><StatusBadge status={r.status} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>
          {c.activity.length > 0 && (
            <Panel title="Activity">
              <ol className="space-y-2 border-l border-line pl-4 text-xs">
                {c.activity.map((a) => <li key={a.id}><p className="text-parchment">{a.summary}</p><p className="text-dim">{a.user?.name ?? 'Guest'} · {fmtDateTime(a.createdAt)}</p></li>)}
              </ol>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

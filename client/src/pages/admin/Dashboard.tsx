import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, CalendarCheck, CalendarDays, Clock, ConciergeBell, Crown, Inbox, Martini, Megaphone, TriangleAlert, Users } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { fmtDate, fmtTime, money, num, relativeTime, STATUS_LABEL } from '../../lib/format';
import type { ActivityEntry, ReservationStatus } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { ErrorState, PageLoader } from '../../components/ui';
import { ChartTable, Legend, PageTitle, Panel, SERIES, SimpleBarChart, SimpleLineChart, StatTile, StatusBadge } from '../../components/admin/kit';

interface DashboardData {
  stats: {
    totalReservations: number; pendingReservations: number; confirmedReservations: number; todayReservations: number; todayCovers: number;
    upcomingEvents: number; menuItems: number; menuAvailable: number; lowStock: number; unreadMessages: number; newInquiries: number;
  };
  today: { id: number; code: string; guestName: string; time: string; partySize: number; status: ReservationStatus; table: { label: string } | null; customer: { isVip: boolean }; specialRequests: string | null }[];
  charts: {
    daily: { date: string; bookings: number; covers: number; isFuture: boolean; isToday: boolean }[];
    byHour: { hour: string; bookings: number }[];
    status: { status: ReservationStatus; count: number }[];
  };
  lowStock: { id: number; name: string; unit: string; quantity: number; minLevel: number }[];
  recentActivity: ActivityEntry[];
  sales: null | { today: number; last30: number; prev30: number; avgTicket: number; daily: { date: string; revenue: number }[] };
  posConnected: boolean;
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const q = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => api.get<DashboardData>('/admin/dashboard'), refetchInterval: 60_000 });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const { stats, today, charts, lowStock, recentActivity, sales } = q.data;
  const statusTotal = charts.status.reduce((s, x) => s + x.count, 0);
  const salesDelta = sales && sales.prev30 ? ((sales.last30 - sales.prev30) / sales.prev30) * 100 : null;
  const hour = new Date().getHours();

  return (
    <div className="space-y-6">
      <PageTitle title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user?.name.split(' ')[0]}`} description={`Here's the house for ${fmtDate(new Date().toLocaleDateString('en-CA'))}.`} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-4">
        <StatTile label="Tonight" value={stats.todayReservations} sub={`${stats.todayCovers} covers booked`} icon={ConciergeBell} />
        <StatTile label="Pending requests" value={stats.pendingReservations} sub={<Link to="/admin/reservations?status=PENDING&scope=upcoming" className="text-gold hover:underline">Review now →</Link>} icon={Clock} tone={stats.pendingReservations ? 'warning' : undefined} />
        <StatTile label="Confirmed (upcoming)" value={stats.confirmedReservations} sub={`${num(stats.totalReservations)} reservations all-time`} icon={CalendarCheck} />
        <StatTile label="Upcoming events" value={stats.upcomingEvents} sub={stats.newInquiries ? `${stats.newInquiries} new enquir${stats.newInquiries === 1 ? 'y' : 'ies'}` : 'No new enquiries'} icon={Megaphone} />
        <StatTile label="Menu items" value={stats.menuItems} sub={`${stats.menuAvailable} available · ${stats.menuItems - stats.menuAvailable} 86'd`} icon={Martini} />
        <StatTile label="Low stock" value={stats.lowStock} sub={stats.lowStock ? 'At or below minimum' : 'All stock healthy'} icon={Boxes} tone={stats.lowStock ? 'danger' : undefined} />
        <StatTile label="Unread messages" value={stats.unreadMessages} sub={<Link to="/admin/messages" className="text-gold hover:underline">Open inbox →</Link>} icon={Inbox} />
        {sales ? (
          <StatTile label="Sales · last 30 days" value={money(sales.last30, { compact: true })} sub={salesDelta !== null ? `${salesDelta >= 0 ? '▲' : '▼'} ${Math.abs(salesDelta).toFixed(1)}% vs prior 30 · avg ticket ${money(sales.avgTicket)}` : `Avg ticket ${money(sales.avgTicket)}`} icon={CalendarDays} />
        ) : (
          <StatTile label="Sales" value="—" sub="Connect your POS to see sales (see README → POS)" icon={CalendarDays} />
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Covers per day · last 2 weeks & next 2 weeks" className="xl:col-span-2" action={<Legend items={[{ label: 'Past', color: SERIES[0] }, { label: 'Booked ahead', color: SERIES[1] }]} />}>
          <SimpleBarChart
            data={charts.daily}
            x="date"
            y="covers"
            name="Covers"
            height={260}
            colorFor={(r) => (r.isFuture ? SERIES[1] : SERIES[0])}
            xFormat={(d) => fmtDate(d, 'day')}
            labelFormat={(d) => fmtDate(d, 'weekday')}
          />
          <ChartTable rows={charts.daily} columns={[{ key: 'date', label: 'Date' }, { key: 'bookings', label: 'Bookings' }, { key: 'covers', label: 'Covers' }]} />
        </Panel>
        <Panel title="Popular booking times · 90 days">
          <SimpleBarChart data={charts.byHour} x="hour" y="bookings" name="Bookings" height={260} xFormat={(h) => fmtTime(h).replace(':00', '')} labelFormat={(h) => fmtTime(h)} />
          <ChartTable rows={charts.byHour} columns={[{ key: 'hour', label: 'Hour' }, { key: 'bookings', label: 'Bookings' }]} />
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel
          title={`Tonight's book · ${today.length}`}
          className="xl:col-span-2"
          bodyClassName="p-0"
          action={can('reservations.view') && <Link to="/admin/reservations?scope=today" className="text-xs text-gold hover:underline">Manage →</Link>}
        >
          {today.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No reservations tonight yet.</p>
          ) : (
            <ul className="max-h-[360px] divide-y divide-line/60 overflow-y-auto">
              {today.map((r) => (
                <li key={r.id}>
                  <Link to={`/admin/reservations?open=${r.id}&scope=today`} className="flex items-center gap-4 px-5 py-3 hover:bg-white/[0.02]">
                    <span className="w-20 shrink-0 whitespace-nowrap font-display text-xl text-cream">{fmtTime(r.time)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm text-cream">
                        {r.guestName}
                        {r.customer.isVip && <Crown className="size-3.5 text-gold" aria-label="VIP" />}
                      </span>
                      <span className="block truncate text-xs text-dim">{r.code} · {r.partySize} guests · Table {r.table?.label ?? '—'}{r.specialRequests && ` · ${r.specialRequests}`}</span>
                    </span>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Reservation outcomes · 30 days back, 14 ahead">
          <ul className="space-y-3">
            {(['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as ReservationStatus[]).map((s) => {
              const c = charts.status.find((x) => x.status === s)?.count ?? 0;
              const pct = statusTotal ? (c / statusTotal) * 100 : 0;
              return (
                <li key={s}>
                  <div className="mb-1 flex justify-between text-xs"><span className="text-parchment">{STATUS_LABEL[s]}</span><span className="tabular-nums text-muted">{c} · {pct.toFixed(0)}%</span></div>
                  <div className="h-2 rounded-full bg-ash"><div className="h-2 rounded-full" style={{ width: `${pct}%`, background: SERIES[0] }} /></div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {sales && (
          <Panel title="Revenue per day · 30 days (POS)" className="xl:col-span-2">
            <SimpleLineChart data={sales.daily} x="date" y="revenue" name="Revenue" height={240} xFormat={(d) => fmtDate(d, 'day')} labelFormat={(d) => fmtDate(d, 'weekday')} valueFormat={(v) => money(v, { compact: true })} />
            <ChartTable rows={sales.daily} columns={[{ key: 'date', label: 'Date' }, { key: 'revenue', label: 'Revenue', format: (v) => money(Number(v)) }]} />
          </Panel>
        )}
        {can('inventory.view') && (
          <Panel title="Low stock alerts" action={<Link to="/admin/inventory?stock=low" className="text-xs text-gold hover:underline">Inventory →</Link>} bodyClassName="p-0">
            {lowStock.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted">Nothing below minimum.</p>
            ) : (
              <ul className="divide-y divide-line/60">
                {lowStock.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <TriangleAlert className={l.quantity === 0 ? 'size-4 text-danger' : 'size-4 text-amber'} />
                    <span className="flex-1 text-parchment">{l.name}</span>
                    <span className="tabular-nums text-xs text-muted">{num(l.quantity, 2)} / {num(l.minLevel, 2)} {l.unit}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        <Panel title="Recent activity" bodyClassName="p-0" className={sales ? 'xl:col-span-3' : 'xl:col-span-2'} action={can('activity.view') && <Link to="/admin/activity" className="text-xs text-gold hover:underline">All →</Link>}>
          {recentActivity.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No activity yet.</p>
          ) : (
            <ul className={clsx('divide-y divide-line/60', sales && 'xl:grid xl:grid-cols-2 xl:divide-y-0')}>
              {recentActivity.map((a) => (
                <li key={a.id} className={clsx('flex gap-3 px-5 py-3 text-sm', sales && 'xl:border-b xl:border-line/60 xl:odd:border-r')}>
                  <Users className="mt-0.5 size-4 shrink-0 text-bronze" />
                  <div className="min-w-0">
                    <p className="text-parchment">{a.summary}</p>
                    <p className="text-xs text-dim">{a.user?.name ?? 'Website'} · {relativeTime(a.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

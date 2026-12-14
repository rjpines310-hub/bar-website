import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, PlugZap } from 'lucide-react';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { addDaysISO, fmtDate, money, num, SEATING_LABEL, STATUS_LABEL, titleCase, todayVenue, WEEKDAYS_SHORT } from '../../lib/format';
import type { ReservationStatus, SeatingPreference } from '../../lib/types';
import { useToast } from '../../context/Toast';
import { Button, EmptyState, ErrorState, Input, PageLoader } from '../../components/ui';
import { ChartTable, PageTitle, Panel, SimpleBarChart, SimpleLineChart, StatTile, Table, Tabs, Td, Th } from '../../components/admin/kit';

type Tab = 'reservations' | 'menu' | 'inventory' | 'sales';

interface ResReport {
  summary: { total: number; covers: number; avgPartySize: number; noShowRate: number; cancellationRate: number };
  byStatus: { status: ReservationStatus; count: number; covers: number }[];
  bySource: { source: string; count: number }[];
  bySeating: { seating: SeatingPreference; count: number }[];
  byWeekday: { dow: number; bookings: number; covers: number }[];
  byDay: { date: string; bookings: number; covers: number }[];
}
interface MenuReport { hasSales: boolean; metric: 'unitsSold' | 'views'; top: { name: string; category: string; unitsSold: number; revenue: number; views: number }[]; byCategory: { category: string; units: number; revenue: number; items: number }[]; items: { id: number; name: string; category: string; price: number; unitsSold: number; revenue: number; views: number; available: boolean }[] }
interface InvReport { summary: { items: number; low: number; value: number }; valueByCategory: { category: string; value: number }[]; movements: { type: string; count: number; quantity: number }[]; topUsage: { name: string; unit: string; used: number }[]; items: { sku: string; name: string; category: string; unit: string; quantity: number; minLevel: number; value: number; status: string }[] }
interface SalesReport { posConnected: boolean; summary?: { revenue: number; tickets: number; avgTicket: number; discounts: number }; daily?: { date: string; revenue: number; tickets: number }[] }

function ReservationsReport({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['admin', 'reports', 'reservations', from, to], queryFn: () => api.get<ResReport>('/admin/reports/reservations', { from, to }) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const d = q.data;
  const weekday = [1, 2, 3, 4, 5, 6, 0].map((dow) => ({ day: WEEKDAYS_SHORT[dow], covers: d.byWeekday.find((w) => w.dow === dow)?.covers ?? 0 }));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Reservations" value={num(d.summary.total)} />
        <StatTile label="Covers" value={num(d.summary.covers)} />
        <StatTile label="Avg party" value={d.summary.avgPartySize} />
        <StatTile label="No-show rate" value={`${d.summary.noShowRate}%`} sub="of resolved bookings" />
        <StatTile label="Cancellation rate" value={`${d.summary.cancellationRate}%`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Covers per day" className="xl:col-span-2">
          {d.byDay.length ? <SimpleBarChart data={d.byDay} x="date" y="covers" name="Covers" height={260} xFormat={(v) => fmtDate(v, 'day')} labelFormat={(v) => fmtDate(v, 'weekday')} /> : <p className="text-sm text-muted">No data in range.</p>}
          <ChartTable rows={d.byDay} columns={[{ key: 'date', label: 'Date' }, { key: 'bookings', label: 'Bookings' }, { key: 'covers', label: 'Covers' }]} />
        </Panel>
        <Panel title="Covers by weekday">
          <SimpleBarChart data={weekday} x="day" y="covers" name="Covers" height={260} />
          <ChartTable rows={weekday} columns={[{ key: 'day', label: 'Day' }, { key: 'covers', label: 'Covers' }]} />
        </Panel>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="By status" bodyClassName="p-0">
          <Table className="!min-w-0"><tbody>{d.byStatus.map((s) => <tr key={s.status}><Td>{STATUS_LABEL[s.status]}</Td><Td className="text-right tabular-nums">{s.count}</Td><Td className="text-right tabular-nums text-dim">{s.covers} cov</Td></tr>)}</tbody></Table>
        </Panel>
        <Panel title="By source" bodyClassName="p-0">
          <Table className="!min-w-0"><tbody>{d.bySource.map((s) => <tr key={s.source}><Td className="capitalize">{s.source}</Td><Td className="text-right tabular-nums">{s.count}</Td></tr>)}</tbody></Table>
        </Panel>
        <Panel title="By seating preference" bodyClassName="p-0">
          <Table className="!min-w-0"><tbody>{d.bySeating.map((s) => <tr key={s.seating}><Td>{SEATING_LABEL[s.seating]}</Td><Td className="text-right tabular-nums">{s.count}</Td></tr>)}</tbody></Table>
        </Panel>
      </div>
    </div>
  );
}

function MenuReportView({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['admin', 'reports', 'menu', from, to], queryFn: () => api.get<MenuReport>('/admin/reports/menu', { from, to }) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const d = q.data;
  const metricLabel = d.hasSales ? 'Units sold' : 'Menu views';
  return (
    <div className="space-y-6">
      {!d.hasSales && <p className="rounded-[3px] border border-line bg-coal px-4 py-3 text-sm text-muted">No POS sales in this range — popularity is ranked by digital menu views instead.</p>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={`Popular drinks & dishes · ${metricLabel.toLowerCase()}`}>
          <SimpleBarChart data={d.top} x="name" y={d.metric} name={metricLabel} layout="vertical" height={340} />
          <ChartTable rows={d.top} columns={[{ key: 'name', label: 'Item' }, { key: 'unitsSold', label: 'Units' }, { key: 'revenue', label: 'Revenue', format: (v) => money(Number(v)) }, { key: 'views', label: 'Views' }]} />
        </Panel>
        <Panel title="Category performance" bodyClassName="p-0">
          <Table className="!min-w-0">
            <thead><tr><Th>Category</Th><Th className="text-right">Items</Th><Th className="text-right">Units</Th><Th className="text-right">Revenue</Th></tr></thead>
            <tbody>{d.byCategory.map((c) => <tr key={c.category}><Td>{c.category}</Td><Td className="text-right tabular-nums">{c.items}</Td><Td className="text-right tabular-nums">{num(c.units)}</Td><Td className="text-right tabular-nums">{money(c.revenue)}</Td></tr>)}</tbody>
          </Table>
        </Panel>
      </div>
      <Panel title="All items" bodyClassName="p-0">
        <div className="max-h-[480px] overflow-y-auto">
          <Table>
            <thead><tr><Th>Item</Th><Th>Category</Th><Th className="text-right">Price</Th><Th className="text-right">Units</Th><Th className="text-right">Revenue</Th><Th className="text-right">Views</Th></tr></thead>
            <tbody>{d.items.map((i) => <tr key={i.id}><Td className="text-cream">{i.name}</Td><Td className="text-muted">{i.category}</Td><Td className="text-right tabular-nums">{money(i.price)}</Td><Td className="text-right tabular-nums">{num(i.unitsSold)}</Td><Td className="text-right tabular-nums">{money(i.revenue)}</Td><Td className="text-right tabular-nums text-muted">{num(i.views)}</Td></tr>)}</tbody>
          </Table>
        </div>
      </Panel>
    </div>
  );
}

function InventoryReportView({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['admin', 'reports', 'inventory', from, to], queryFn: () => api.get<InvReport>('/admin/reports/inventory', { from, to }) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const d = q.data;
  const valueRows = d.valueByCategory.map((v) => ({ ...v, label: titleCase(v.category) }));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Active items" value={d.summary.items} />
        <StatTile label="Below minimum" value={d.summary.low} tone={d.summary.low ? 'danger' : undefined} />
        <StatTile label="Stock value" value={money(d.summary.value, { compact: true })} sub="At cost" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Stock value by category">
          <SimpleBarChart data={valueRows} x="label" y="value" name="Value" layout="vertical" height={300} valueFormat={(v) => money(v, { compact: true })} />
          <ChartTable rows={valueRows} columns={[{ key: 'label', label: 'Category' }, { key: 'value', label: 'Value', format: (v) => money(Number(v)) }]} />
        </Panel>
        <div className="space-y-6">
          <Panel title="Movements in range" bodyClassName="p-0">
            <Table className="!min-w-0"><thead><tr><Th>Type</Th><Th className="text-right">Entries</Th><Th className="text-right">Net units</Th></tr></thead>
              <tbody>{d.movements.length ? d.movements.map((m) => <tr key={m.type}><Td>{titleCase(m.type)}</Td><Td className="text-right tabular-nums">{m.count}</Td><Td className="text-right tabular-nums">{num(m.quantity, 2)}</Td></tr>) : <tr><Td colSpan={3} className="text-muted">No movements.</Td></tr>}</tbody>
            </Table>
          </Panel>
          <Panel title="Highest usage" bodyClassName="p-0">
            <Table className="!min-w-0"><tbody>{d.topUsage.length ? d.topUsage.map((u) => <tr key={u.name}><Td>{u.name}</Td><Td className="text-right tabular-nums">{num(u.used, 2)} {u.unit}</Td></tr>) : <tr><Td className="text-muted">No usage recorded.</Td></tr>}</tbody></Table>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function SalesReportView({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['admin', 'reports', 'sales', from, to], queryFn: () => api.get<SalesReport>('/admin/reports/sales', { from, to }) });
  if (q.isLoading) return <PageLoader />;
  if (q.isError || !q.data) return <ErrorState message={errorMessage(q.error)} />;
  const d = q.data;
  if (!d.posConnected)
    return <Panel><EmptyState icon={PlugZap} title="POS not connected" description="Sales reporting activates once your POS posts tickets to /api/pos/sales. See the README section 'POS integration'." /></Panel>;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Revenue" value={money(d.summary!.revenue, { compact: true })} />
        <StatTile label="Tickets" value={num(d.summary!.tickets)} />
        <StatTile label="Average ticket" value={money(d.summary!.avgTicket)} />
        <StatTile label="Discounts given" value={money(d.summary!.discounts, { compact: true })} />
      </div>
      <Panel title="Revenue per day">
        <SimpleLineChart data={d.daily!} x="date" y="revenue" name="Revenue" height={280} xFormat={(v) => fmtDate(v, 'day')} labelFormat={(v) => fmtDate(v, 'weekday')} valueFormat={(v) => money(v, { compact: true })} />
        <ChartTable rows={d.daily!} columns={[{ key: 'date', label: 'Date' }, { key: 'tickets', label: 'Tickets' }, { key: 'revenue', label: 'Revenue', format: (v) => money(Number(v)) }]} />
      </Panel>
    </div>
  );
}

export default function ReportsPage() {
  const today = todayVenue();
  const [tab, setTab] = useState<Tab>('reservations');
  const [from, setFrom] = useState(addDaysISO(today, -29));
  const [to, setTo] = useState(today);
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const preset = (days: number) => { setFrom(addDaysISO(today, -(days - 1))); setTo(today); };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile(`/admin/reports/${tab}`, { from, to, format: 'csv' }, `${tab}.csv`);
      toast('Export downloaded');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageTitle title="Reports & analytics" description="Performance across reservations, menu, inventory and sales." actions={<Button variant="outline" loading={exporting} onClick={exportCsv}><Download className="size-4" /> Export CSV</Button>} />
      <div className="mb-5 flex flex-col gap-3 rounded-[4px] border border-line bg-coal p-3 sm:flex-row sm:items-end">
        <Input label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        <div className="flex gap-1 sm:pb-0.5">
          {[7, 30, 90].map((d) => <Button key={d} size="sm" variant="subtle" onClick={() => preset(d)}>{d}d</Button>)}
          <Button size="sm" variant="subtle" onClick={() => { setFrom(today); setTo(addDaysISO(today, 30)); }}>Next 30d</Button>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'reservations', label: 'Reservations' }, { value: 'menu', label: 'Menu performance' }, { value: 'inventory', label: 'Inventory' }, { value: 'sales', label: 'Sales (POS)' }]} />
      {tab === 'reservations' && <ReservationsReport from={from} to={to} />}
      {tab === 'menu' && <MenuReportView from={from} to={to} />}
      {tab === 'inventory' && <InventoryReportView from={from} to={to} />}
      {tab === 'sales' && <SalesReportView from={from} to={to} />}
    </div>
  );
}

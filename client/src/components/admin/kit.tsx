import type { ReactNode } from 'react';
import clsx from 'clsx';
import { Search, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ReservationStatus } from '../../lib/types';
import { STATUS_LABEL } from '../../lib/format';
import { Badge } from '../ui';

// Validated (dataviz validator, dark surface #121009): both pass band, chroma, CVD and contrast checks.
export const SERIES = ['#b08a42', '#4f8ad0'] as const;
const AXIS = '#6f675a';
const GRID = '#24201a';

export function PageTitle({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={clsx('min-w-0 rounded-[4px] border border-line bg-coal', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-parchment">{title}</h2>
          {action}
        </div>
      )}
      <div className={bodyClassName ?? 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

export function StatTile({ label, value, sub, icon: Icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: React.ComponentType<{ className?: string }>; tone?: 'warning' | 'danger' }) {
  return (
    <div className="min-w-0 rounded-[4px] border border-line bg-coal p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
        {Icon && <Icon className={clsx('size-4', tone === 'warning' ? 'text-amber' : tone === 'danger' ? 'text-danger' : 'text-bronze')} />}
      </div>
      <p className="mt-3 font-display text-4xl leading-none text-cream">{value}</p>
      {sub && <p className="mt-2 text-xs text-dim">{sub}</p>}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={clsx('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-[3px] border border-line bg-ink/60 pr-8 pl-9 text-sm text-cream placeholder:text-dim focus:border-gold/60 focus:outline-none"
      />
      {value && (
        <button onClick={() => onChange('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-dim hover:text-cream" aria-label="Clear">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function FilterSelect({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-[3px] border border-line bg-ink/60 px-3 pr-8 text-sm text-parchment focus:border-gold/60 focus:outline-none"
    >
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="no-scrollbar mb-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx('-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold tracking-wide transition', value === t.value ? 'border-gold text-cream' : 'border-transparent text-muted hover:text-cream')}
        >
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-ash px-1.5 py-px text-[0.65rem] text-parchment">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Table shell: horizontal scroll on narrow screens, consistent header styling. */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={clsx('w-full min-w-[640px] text-left text-sm', className)}>{children}</table>
    </div>
  );
}
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th className={clsx('border-b border-line bg-ink/40 px-4 py-2.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-muted', className)}>{children}</th>
);
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) => (
  <td colSpan={colSpan} className={clsx('border-b border-line/60 px-4 py-3 align-middle text-parchment', className)}>{children}</td>
);

const STATUS_TONE: Record<ReservationStatus, 'warning' | 'success' | 'info' | 'muted' | 'danger'> = {
  PENDING: 'warning', CONFIRMED: 'success', SEATED: 'info', COMPLETED: 'muted', CANCELLED: 'danger', NO_SHOW: 'danger',
};
export function StatusBadge({ status }: { status: ReservationStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

// ───────── Charts ─────────

interface TipProps { active?: boolean; payload?: { value: number; name: string; color?: string; payload: Record<string, unknown> }[]; label?: string | number }

function ChartTooltip({ active, payload, label, format, labelFormat }: TipProps & { format?: (v: number, name: string) => string; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[3px] border border-line bg-ink/95 px-3 py-2 text-xs shadow-xl shadow-black/60">
      <p className="mb-1 text-muted">{labelFormat ? labelFormat(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-cream">
          <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-parchment">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">{format ? format(p.value, p.name) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-parchment">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-[2px]" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}

interface BarProps<T> {
  data: T[];
  x: keyof T & string;
  y: keyof T & string;
  name: string;
  height?: number;
  colorFor?: (row: T) => string;
  xFormat?: (v: string) => string;
  labelFormat?: (v: string) => string;
  valueFormat?: (v: number) => string;
  layout?: 'vertical' | 'horizontal';
}

export function SimpleBarChart<T extends Record<string, unknown>>({ data, x, y, name, height = 240, colorFor, xFormat, labelFormat, valueFormat, layout = 'horizontal' }: BarProps<T>) {
  const vertical = layout === 'vertical';
  return (
    <div style={{ height }} role="img" aria-label={`${name} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={vertical ? 'vertical' : 'horizontal'} margin={{ top: 4, right: vertical ? 16 : 4, bottom: 0, left: vertical ? 4 : -18 }} barCategoryGap={vertical ? 6 : '18%'}>
          <CartesianGrid stroke={GRID} vertical={vertical} horizontal={!vertical} />
          {vertical ? (
            <>
              <XAxis type="number" tick={{ fill: AXIS, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={valueFormat ? (v: number) => valueFormat(v) : undefined} />
              <YAxis type="category" dataKey={x as string} width={130} tick={{ fill: '#d9cfbd', fontSize: 11 }} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey={x as string} tick={{ fill: AXIS, fontSize: 11 }} axisLine={{ stroke: GRID }} tickLine={false} tickFormatter={xFormat} interval="preserveStartEnd" minTickGap={8} />
              <YAxis tick={{ fill: AXIS, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} tickFormatter={valueFormat ? (v: number) => valueFormat(v) : undefined} width={valueFormat ? 64 : 48} />
            </>
          )}
          <Tooltip cursor={{ fill: 'rgba(201,164,92,0.07)' }} content={<ChartTooltip format={valueFormat ? (v) => valueFormat(v) : undefined} labelFormat={labelFormat ?? xFormat} />} />
          <Bar dataKey={y as string} name={name} radius={vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={vertical ? 18 : 28} fill={SERIES[0]} stroke="#121009" strokeWidth={1}>
            {colorFor && data.map((row, i) => <Cell key={i} fill={colorFor(row)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SimpleLineChart<T extends Record<string, unknown>>({ data, x, y, name, height = 240, xFormat, labelFormat, valueFormat }: BarProps<T>) {
  return (
    <div style={{ height }} role="img" aria-label={`${name} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -6 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey={x as string} tick={{ fill: AXIS, fontSize: 11 }} axisLine={{ stroke: GRID }} tickLine={false} tickFormatter={xFormat} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tick={{ fill: AXIS, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={valueFormat ? (v: number) => valueFormat(v) : undefined} width={64} />
          <Tooltip cursor={{ stroke: '#6f675a', strokeDasharray: '3 3' }} content={<ChartTooltip format={valueFormat ? (v) => valueFormat(v) : undefined} labelFormat={labelFormat ?? xFormat} />} />
          <Line type="linear" dataKey={y as string} name={name} stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: SERIES[0], stroke: '#121009', strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Accessible data table alternative for any chart. */
export function ChartTable({ rows, columns }: { rows: Record<string, unknown>[]; columns: { key: string; label: string; format?: (v: unknown) => string }[] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer text-dim hover:text-muted">View as table</summary>
      <div className="mt-2 max-h-56 overflow-auto">
        <table className="w-full text-left">
          <thead><tr>{columns.map((c) => <th key={c.key} className="border-b border-line py-1 pr-3 font-semibold text-muted">{c.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className="border-b border-line/40 py-1 pr-3 text-parchment tabular-nums">{c.format ? c.format(r[c.key]) : String(r[c.key] ?? '')}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowDownUp, Boxes, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { fmtDateTime, money, num, titleCase } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import type { InventoryCategory, InventoryItem, InventoryTx, InventoryTxType, Paged } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Pagination, Select, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, StatTile, Table, Tabs, Td, Th } from '../../components/admin/kit';

const CATS: InventoryCategory[] = ['SPIRIT', 'LIQUEUR', 'BEER', 'WINE', 'MIXER', 'SYRUP', 'GARNISH', 'FOOD', 'SUPPLY'];
const TX: { value: InventoryTxType; label: string; help: string }[] = [
  { value: 'RESTOCK', label: 'Restock (delivery)', help: 'Adds the quantity to stock.' },
  { value: 'USAGE', label: 'Usage', help: 'Removes stock used in service.' },
  { value: 'WASTE', label: 'Waste / breakage', help: 'Removes spoiled or broken stock.' },
  { value: 'RETURN', label: 'Return to stock', help: 'Adds back returned items.' },
  { value: 'ADJUSTMENT', label: 'Stock count', help: 'Sets stock to the counted quantity.' },
];

type ListResp = Paged<InventoryItem> & { summary: { lowStockCount: number; stockValue: number } };

function AdjustModal({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const [type, setType] = useState<InventoryTxType>('RESTOCK');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => api.post<{ item: InventoryItem }>(`/admin/inventory/${item.id}/adjust`, { type, quantity, reason }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); toast(`${item.name}: now ${num(r.item.quantity, 2)} ${item.unit}`); onClose(); },
  });
  const e = fieldErrors(m.error);
  const q = Number(quantity) || 0;
  const preview = type === 'ADJUSTMENT' ? q : ['RESTOCK', 'RETURN'].includes(type) ? item.quantity + q : item.quantity - q;
  return (
    <Modal open onClose={onClose} title="Record stock movement" description={`${item.name} · ${num(item.quantity, 2)} ${item.unit} on hand`} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()} disabled={quantity === ''}>Record</Button></>}>
      <div className="grid gap-4">
        <Select label="Movement" value={type} onChange={(ev) => setType(ev.target.value as InventoryTxType)} hint={TX.find((t) => t.value === type)?.help}>
          {TX.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
        <Input label={type === 'ADJUSTMENT' ? `Counted quantity (${item.unit})` : `Quantity (${item.unit})`} type="number" min={0} step="0.01" value={quantity} onChange={(ev) => setQuantity(ev.target.value)} error={e.quantity} autoFocus required />
        <Input label="Reason / reference" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="Invoice #, event, spillage…" error={e.reason} />
        {quantity !== '' && (
          <p className={clsx('rounded-[3px] px-3 py-2 text-sm', preview < 0 ? 'bg-danger/10 text-danger' : preview <= item.minLevel ? 'bg-amber/10 text-amber' : 'bg-ash text-parchment')}>
            New level: <strong>{num(preview, 2)} {item.unit}</strong>{preview < 0 ? ' — not enough stock' : preview <= item.minLevel ? ' — at or below minimum' : ''}
          </p>
        )}
        {m.isError && !Object.keys(e).length && <p className="text-sm text-danger">{errorMessage(m.error)}</p>}
      </div>
    </Modal>
  );
}

function ItemModal({ item, onClose }: { item: Partial<InventoryItem> & { quantity?: number }; onClose: () => void }) {
  const [f, setF] = useState({ name: item.name ?? '', sku: item.sku ?? '', category: item.category ?? 'SPIRIT', unit: item.unit ?? 'bottle', quantity: String(item.quantity ?? 0), minLevel: String(item.minLevel ?? 0), costPerUnit: item.costPerUnit != null ? String(item.costPerUnit) : '', supplier: item.supplier ?? '', isActive: item.isActive ?? true });
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => {
      const body = { ...f, costPerUnit: f.costPerUnit === '' ? null : f.costPerUnit, supplier: f.supplier || null };
      if (item.id) {
        const { quantity: _q, ...rest } = body;
        return api.put(`/admin/inventory/${item.id}`, rest);
      }
      return api.post('/admin/inventory', body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); toast('Stock item saved'); onClose(); },
  });
  const e = fieldErrors(m.error);
  const set = (k: keyof typeof f) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal open onClose={onClose} title={item.id ? `Edit ${item.name}` : 'Add stock item'} size="md" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Name" value={f.name} onChange={set('name')} error={e.name} required wrapClassName="sm:col-span-2" />
        <Input label="SKU" value={f.sku} onChange={set('sku')} error={e.sku} required />
        <Select label="Category" value={f.category} onChange={set('category')}>{CATS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
        <Input label="Unit" value={f.unit} onChange={set('unit')} error={e.unit} required hint="bottle, keg, kg, litre…" />
        {!item.id && <Input label="Opening quantity" type="number" min={0} step="0.01" value={f.quantity} onChange={set('quantity')} error={e.quantity} />}
        <Input label="Minimum level" type="number" min={0} step="0.01" value={f.minLevel} onChange={set('minLevel')} error={e.minLevel} hint="Alert when stock falls to this level" />
        <Input label="Cost per unit (₱)" type="number" min={0} step="0.01" value={f.costPerUnit} onChange={set('costPerUnit')} error={e.costPerUnit} />
        <Input label="Supplier" value={f.supplier} onChange={set('supplier')} wrapClassName="sm:col-span-2" />
        <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Active" description="Inactive items are hidden from stock lists and alerts." />
      </div>
      {item.id && <p className="mt-4 text-xs text-dim">To change the quantity, use “Record movement” so the change is tracked.</p>}
      {m.isError && !Object.keys(e).length && <p className="mt-3 text-sm text-danger">{errorMessage(m.error)}</p>}
    </Modal>
  );
}

function StockTab() {
  const { can } = useAuth();
  const canEdit = can('inventory.manage');
  const qc = useQueryClient();
  const toast = useToast();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [category, setCategory] = useState('');
  const [stock, setStock] = useState(params.get('stock') ?? '');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState<InventoryItem | null>(null);
  const [editing, setEditing] = useState<Partial<InventoryItem> | null>(null);
  const [deleting, setDeleting] = useState<InventoryItem | null>(null);
  const list = useQuery({ queryKey: ['admin', 'inventory', 'list', { q, category, stock, page }], queryFn: () => api.get<ListResp>('/admin/inventory', { q, category, stock, page }), placeholderData: keepPreviousData });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/admin/inventory/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); toast('Stock item deleted'); setDeleting(null); },
  });
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Items tracked" value={list.data?.meta.total ?? '—'} icon={Boxes} />
        <StatTile label="Low stock" value={list.data?.summary.lowStockCount ?? '—'} icon={TriangleAlert} tone={list.data?.summary.lowStockCount ? 'danger' : undefined} sub={<button className="text-gold hover:underline" onClick={() => setStock('low')}>Show low items</button>} />
        <StatTile label="Stock value" value={list.data ? money(list.data.summary.stockValue, { compact: true }) : '—'} sub="At cost" />
        {canEdit && <div className="flex items-center justify-center rounded-[4px] border border-dashed border-line"><Button variant="outline" onClick={() => setEditing({})}><Plus className="size-4" /> Add stock item</Button></div>}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, SKU, supplier" className="sm:w-72" />
        <FilterSelect label="Category" value={category} onChange={(v) => { setCategory(v); setPage(1); }} options={[{ value: '', label: 'All categories' }, ...CATS.map((c) => ({ value: c, label: titleCase(c) }))]} />
        <FilterSelect label="Stock level" value={stock} onChange={(v) => { setStock(v); setPage(1); }} options={[{ value: '', label: 'Any level' }, { value: 'low', label: 'Low stock' }, { value: 'ok', label: 'Healthy' }]} />
      </div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={Boxes} title="No stock items match" /> : (
          <Table>
            <thead><tr><Th>Item</Th><Th>Category</Th><Th className="w-56">On hand</Th><Th className="text-right">Min</Th><Th className="text-right">Value</Th><Th /></tr></thead>
            <tbody className={clsx(list.isFetching && 'opacity-60')}>
              {list.data!.data.map((i) => {
                const pct = Math.min(100, i.minLevel ? (i.quantity / (i.minLevel * 2.5)) * 100 : 100);
                return (
                  <tr key={i.id} className="hover:bg-white/[0.02]">
                    <Td><p className="text-cream">{i.name}</p><p className="text-xs text-dim">{i.sku}{i.supplier && ` · ${i.supplier}`}</p></Td>
                    <Td className="text-muted">{titleCase(i.category)}</Td>
                    <Td>
                      <div className="flex items-center gap-3">
                        <span className={clsx('w-20 tabular-nums', i.isLow ? 'text-danger' : 'text-cream')}>{num(i.quantity, 2)} <span className="text-xs text-dim">{i.unit}</span></span>
                        <div className="h-1.5 flex-1 rounded-full bg-ash"><div className={clsx('h-1.5 rounded-full', i.isLow ? 'bg-danger' : 'bg-[#b08a42]')} style={{ width: `${pct}%` }} /></div>
                        {i.isLow && <Badge tone="danger">Low</Badge>}
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums text-muted">{num(i.minLevel, 2)}</Td>
                    <Td className="text-right tabular-nums text-muted">{i.costPerUnit != null ? money(i.quantity * i.costPerUnit) : '—'}</Td>
                    <Td>
                      {canEdit && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="subtle" onClick={() => setAdjusting(i)}><ArrowDownUp className="size-3.5" /> Record movement</Button>
                          <IconButton label="Edit" onClick={() => setEditing(i)}><Pencil className="size-4" /></IconButton>
                          <IconButton label="Delete" onClick={() => setDeleting(i)}><Trash2 className="size-4" /></IconButton>
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
      {adjusting && <AdjustModal item={adjusting} onClose={() => setAdjusting(null)} />}
      {editing && <ItemModal item={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} title={`Delete ${deleting?.name}?`} message="Its movement history will also be deleted. To keep history, mark it inactive instead." danger confirmLabel="Delete" loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id)} onClose={() => setDeleting(null)} />
    </>
  );
}

function MovementsTab() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin', 'inventory', 'tx', { type, page }], queryFn: () => api.get<Paged<InventoryTx>>('/admin/inventory/transactions', { type, page }), placeholderData: keepPreviousData });
  return (
    <>
      <div className="mb-4"><FilterSelect label="Type" value={type} onChange={(v) => { setType(v); setPage(1); }} options={[{ value: '', label: 'All movements' }, ...TX.map((t) => ({ value: t.value, label: t.label }))]} /></div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={ArrowDownUp} title="No movements" /> : (
          <Table>
            <thead><tr><Th>When</Th><Th>Item</Th><Th>Type</Th><Th className="text-right">Change</Th><Th className="text-right">After</Th><Th>Reason</Th><Th>By</Th></tr></thead>
            <tbody>
              {list.data!.data.map((t) => (
                <tr key={t.id}>
                  <Td className="whitespace-nowrap text-muted">{fmtDateTime(t.createdAt)}</Td>
                  <Td className="text-cream">{t.item.name}</Td>
                  <Td><Badge tone={t.type === 'RESTOCK' || t.type === 'RETURN' ? 'success' : t.type === 'WASTE' ? 'danger' : t.type === 'ADJUSTMENT' ? 'info' : 'neutral'}>{titleCase(t.type)}</Badge></Td>
                  <Td className={clsx('text-right tabular-nums', t.quantityChange > 0 ? 'text-success' : 'text-danger')}>{t.quantityChange > 0 ? '+' : ''}{num(t.quantityChange, 2)} {t.item.unit}</Td>
                  <Td className="text-right tabular-nums">{num(t.quantityAfter, 2)}</Td>
                  <Td className="max-w-xs truncate text-muted">{t.reason ?? '—'}</Td>
                  <Td className="text-muted">{t.user?.name ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
    </>
  );
}

export default function InventoryPage() {
  const [tab, setTab] = useState<'stock' | 'movements'>('stock');
  return (
    <div>
      <PageTitle title="Inventory" description="Beverages and ingredients, with every movement recorded." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'Stock levels' }, { value: 'movements', label: 'Movements' }]} />
      {tab === 'stock' ? <StockTab /> : <MovementsTab />}
    </div>
  );
}

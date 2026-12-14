import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Pencil, Percent, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { addDaysISO, fmtDate, promoSchedule, promoValue, todayVenue, WEEKDAYS_SHORT } from '../../lib/format';
import type { AdminMenuItem, Category, DiscountType, Paged, Promotion } from '../../lib/types';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Select, Textarea, Toggle } from '../../components/ui';
import { PageTitle, Panel, Tabs } from '../../components/admin/kit';
import { ImageUpload } from '../../components/admin/ImageUpload';

const DISCOUNT_LABEL: Record<DiscountType, string> = { PERCENTAGE: 'Percentage off', FIXED_AMOUNT: 'Fixed amount off', SPECIAL_PRICE: 'Special price', BUY_ONE_GET_ONE: 'Buy one, get one' };
const STATE_TONE = { running: 'success', scheduled: 'info', expired: 'muted', inactive: 'muted' } as const;

interface Form {
  id?: number; title: string; description: string; discountType: DiscountType; discountValue: string; startDate: string; endDate: string; daysOfWeek: number[];
  startTime: string; endTime: string; imageUrl: string | null; imagePublicId: string | null; appliesToAll: boolean; categoryIds: number[]; itemIds: number[]; isActive: boolean;
}
const blank = (): Form => ({ title: '', description: '', discountType: 'PERCENTAGE', discountValue: '', startDate: todayVenue(), endDate: addDaysISO(todayVenue(), 30), daysOfWeek: [], startTime: '', endTime: '', imageUrl: null, imagePublicId: null, appliesToAll: false, categoryIds: [], itemIds: [], isActive: true });
const fromPromo = (p: Promotion): Form => ({
  id: p.id, title: p.title, description: p.description, discountType: p.discountType, discountValue: p.discountValue != null ? String(p.discountValue) : '', startDate: p.startDate, endDate: p.endDate,
  daysOfWeek: p.daysOfWeek, startTime: p.startTime ?? '', endTime: p.endTime ?? '', imageUrl: p.imageUrl, imagePublicId: p.imagePublicId ?? null, appliesToAll: p.appliesToAll,
  categoryIds: p.categories.map((c) => c.id), itemIds: p.items.map((i) => i.id), isActive: p.isActive,
});

function PromoEditor({ initial, onClose }: { initial: Form; onClose: () => void }) {
  const [f, setF] = useState(initial);
  const [itemSearch, setItemSearch] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const cats = useQuery({ queryKey: ['admin', 'menu', 'categories'], queryFn: () => api.get<Category[]>('/admin/menu/categories') });
  const items = useQuery({ queryKey: ['admin', 'menu', 'items', 'all'], queryFn: () => api.get<Paged<AdminMenuItem>>('/admin/menu/items', { pageSize: 100, sort: 'name' }) });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, discountValue: f.discountType === 'BUY_ONE_GET_ONE' || f.discountValue === '' ? null : f.discountValue, startTime: f.startTime || null, endTime: f.endTime || null };
      return f.id ? api.put(`/admin/promotions/${f.id}`, body) : api.post('/admin/promotions', body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'promotions'] }); qc.invalidateQueries({ queryKey: ['promotions'] }); toast('Promotion saved'); onClose(); },
  });
  const e = fieldErrors(save.error);
  const toggleIn = (arr: number[], v: number) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const filteredItems = (items.data?.data ?? []).filter((i) => !itemSearch || i.name.toLowerCase().includes(itemSearch.toLowerCase()));

  return (
    <Modal open onClose={onClose} title={f.id ? 'Edit promotion' : 'Create promotion'} size="xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save promotion</Button></>}>
      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <div className="space-y-4">
          <ImageUpload value={f.imageUrl} onChange={(url, id) => setF({ ...f, imageUrl: url, imagePublicId: id })} folder="promotions" label="Image" />
          <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Active" description="Inactive promotions are hidden even within their dates." />
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Input label="Title" value={f.title} onChange={(ev) => setF({ ...f, title: ev.target.value })} error={e.title} required wrapClassName="sm:col-span-2" />
          <Textarea label="Description" value={f.description} onChange={(ev) => setF({ ...f, description: ev.target.value })} error={e.description} required wrapClassName="sm:col-span-2" />
          <Select label="Discount type" value={f.discountType} onChange={(ev) => setF({ ...f, discountType: ev.target.value as DiscountType })}>
            {(Object.keys(DISCOUNT_LABEL) as DiscountType[]).map((d) => <option key={d} value={d}>{DISCOUNT_LABEL[d]}</option>)}
          </Select>
          <Input label={f.discountType === 'PERCENTAGE' ? 'Percent off' : 'Amount (₱)'} type="number" min={0} value={f.discountValue} disabled={f.discountType === 'BUY_ONE_GET_ONE'} onChange={(ev) => setF({ ...f, discountValue: ev.target.value })} error={e.discountValue} />
          <Input label="Start date" type="date" value={f.startDate} onChange={(ev) => setF({ ...f, startDate: ev.target.value })} error={e.startDate} required />
          <Input label="End date" type="date" value={f.endDate} onChange={(ev) => setF({ ...f, endDate: ev.target.value })} error={e.endDate} required />
          <Input label="From (time)" type="time" value={f.startTime} onChange={(ev) => setF({ ...f, startTime: ev.target.value })} error={e.startTime} hint="Optional — e.g. happy hour" />
          <Input label="Until (time)" type="time" value={f.endTime} onChange={(ev) => setF({ ...f, endTime: ev.target.value })} error={e.endTime} />
          <div className="sm:col-span-2">
            <p className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Days <span className="normal-case tracking-normal text-dim">(none selected = every day)</span></p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS_SHORT.map((d, i) => (
                <button key={d} type="button" aria-pressed={f.daysOfWeek.includes(i)} onClick={() => setF({ ...f, daysOfWeek: toggleIn(f.daysOfWeek, i) })} className={clsx('h-8 w-12 rounded-[3px] border text-xs', f.daysOfWeek.includes(i) ? 'border-gold bg-gold/15 text-gold-light' : 'border-line text-muted hover:text-cream')}>{d}</button>
              ))}
            </div>
          </div>
          <div className="space-y-3 sm:col-span-2">
            <Toggle checked={f.appliesToAll} onChange={(v) => setF({ ...f, appliesToAll: v })} label="Applies to the whole menu" />
            {!f.appliesToAll && (
              <>
                <div>
                  <p className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Categories</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(cats.data ?? []).map((c) => (
                      <button key={c.id} type="button" aria-pressed={f.categoryIds.includes(c.id)} onClick={() => setF({ ...f, categoryIds: toggleIn(f.categoryIds, c.id) })} className={clsx('rounded-full border px-3 py-1 text-xs', f.categoryIds.includes(c.id) ? 'border-gold bg-gold/15 text-gold-light' : 'border-line text-muted hover:text-cream')}>{c.name}</button>
                    ))}
                  </div>
                  {e.categoryIds && <p className="mt-1 text-xs text-danger">{e.categoryIds}</p>}
                </div>
                <div>
                  <p className="mb-2 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Specific items ({f.itemIds.length})</p>
                  <input value={itemSearch} onChange={(ev) => setItemSearch(ev.target.value)} placeholder="Filter items…" className="mb-2 h-8 w-full rounded-[3px] border border-line bg-ink/60 px-3 text-sm text-cream" aria-label="Filter items" />
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-[3px] border border-line p-2">
                    {filteredItems.map((i) => (
                      <label key={i.id} className="flex cursor-pointer items-center gap-2 text-sm text-parchment">
                        <input type="checkbox" checked={f.itemIds.includes(i.id)} onChange={() => setF({ ...f, itemIds: toggleIn(f.itemIds, i.id) })} className="accent-[#c9a45c]" />
                        {i.name} <span className="text-xs text-dim">· {i.category.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {save.isError && !Object.keys(e).length && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(save.error)}</p>}
    </Modal>
  );
}

export default function PromotionsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [state, setState] = useState('');
  const [editing, setEditing] = useState<Form | null>(null);
  const [deleting, setDeleting] = useState<Promotion | null>(null);
  const list = useQuery({ queryKey: ['admin', 'promotions', state], queryFn: () => api.get<Promotion[]>('/admin/promotions', { state }) });
  const toggle = useMutation({
    mutationFn: (p: Promotion) => api.patch<Promotion>(`/admin/promotions/${p.id}/active`, { isActive: !p.isActive }),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ['admin', 'promotions'] }); qc.invalidateQueries({ queryKey: ['promotions'] }); toast(p.isActive ? 'Promotion activated' : 'Promotion deactivated'); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/admin/promotions/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'promotions'] }); toast('Promotion deleted'); setDeleting(null); },
  });
  return (
    <div>
      <PageTitle title="Promotions" description="Happy hours, offers and specials shown on the website." actions={<Button onClick={() => setEditing(blank())}><Plus className="size-4" /> Create promotion</Button>} />
      <Tabs value={state} onChange={setState} tabs={[{ value: '', label: 'All' }, { value: 'running', label: 'Running' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'expired', label: 'Expired' }, { value: 'inactive', label: 'Inactive' }]} />
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.length === 0 ? (
        <Panel><EmptyState icon={Percent} title="No promotions" action={<Button onClick={() => setEditing(blank())}>Create promotion</Button>} /></Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.data!.map((p) => (
            <div key={p.id} className="flex flex-col overflow-hidden rounded-[4px] border border-line bg-coal">
              <div className="relative h-32 bg-smoke">
                {p.imageUrl && <img src={p.imageUrl} alt="" className="size-full object-cover opacity-70" />}
                <Badge tone={STATE_TONE[p.state ?? 'inactive']} className="absolute top-3 left-3">{p.state}</Badge>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <p className="font-display text-xl italic text-gold">{promoValue(p)}</p>
                <p className="text-cream">{p.title}</p>
                <p className="mt-1 text-xs text-muted">{promoSchedule(p)}</p>
                <p className="mt-1 text-xs text-dim">{fmtDate(p.startDate, 'short')} → {fmtDate(p.endDate, 'short')}</p>
                <p className="mt-2 text-xs text-parchment">{p.appliesToAll ? 'Whole menu' : [...p.categories, ...p.items].map((x) => x.name).join(', ')}</p>
                <div className="mt-auto flex items-center justify-between pt-4">
                  <Toggle checked={p.isActive} onChange={() => toggle.mutate(p)} label={p.isActive ? 'Active' : 'Inactive'} />
                  <div className="flex">
                    <IconButton label="Edit" onClick={() => setEditing(fromPromo(p))}><Pencil className="size-4" /></IconButton>
                    <IconButton label="Delete" onClick={() => setDeleting(p)}><Trash2 className="size-4" /></IconButton>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && <PromoEditor initial={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} title={`Delete “${deleting?.title}”?`} message="This promotion will be removed from the website." danger confirmLabel="Delete" loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id)} onClose={() => setDeleting(null)} />
    </div>
  );
}

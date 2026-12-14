import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Flame, FolderTree, Martini, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { money, num } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import type { AdminMenuItem, Category, Paged } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Pagination, Select, Textarea, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, Table, Td, Th } from '../../components/admin/kit';
import { ImageUpload } from '../../components/admin/ImageUpload';

type ItemForm = {
  id?: number; categoryId: number | ''; name: string; description: string; ingredients: string; price: string; abv: string; volumeMl: string;
  imageUrl: string | null; imagePublicId: string | null; isAvailable: boolean; isFeatured: boolean; isBestseller: boolean; tags: string; sortOrder: number;
};

const toForm = (i?: AdminMenuItem): ItemForm => ({
  id: i?.id, categoryId: i?.categoryId ?? '', name: i?.name ?? '', description: i?.description ?? '', ingredients: i?.ingredients.join(', ') ?? '',
  price: i ? String(i.price) : '', abv: i?.abv != null ? String(i.abv) : '', volumeMl: i?.volumeMl != null ? String(i.volumeMl) : '',
  imageUrl: i?.imageUrl ?? null, imagePublicId: i?.imagePublicId ?? null, isAvailable: i?.isAvailable ?? true, isFeatured: i?.isFeatured ?? false,
  isBestseller: i?.isBestseller ?? false, tags: i?.tags.join(', ') ?? '', sortOrder: i?.sortOrder ?? 0,
});

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function ItemEditor({ item, categories, onClose }: { item: ItemForm; categories: Category[]; onClose: () => void }) {
  const [f, setF] = useState(item);
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => {
      const body = {
        categoryId: f.categoryId, name: f.name, description: f.description, ingredients: list(f.ingredients), price: f.price,
        abv: f.abv === '' ? null : f.abv, volumeMl: f.volumeMl === '' ? null : f.volumeMl, imageUrl: f.imageUrl, imagePublicId: f.imagePublicId,
        isAvailable: f.isAvailable, isFeatured: f.isFeatured, isBestseller: f.isBestseller, tags: list(f.tags), sortOrder: f.sortOrder,
      };
      return f.id ? api.put(`/admin/menu/items/${f.id}`, body) : api.post('/admin/menu/items', body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'menu'] });
      qc.invalidateQueries({ queryKey: ['menu'] });
      toast(f.id ? 'Menu item updated' : 'Menu item added');
      onClose();
    },
  });
  const e = fieldErrors(save.error);
  const set = (k: keyof ItemForm) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal open onClose={onClose} title={f.id ? `Edit ${item.name}` : 'Add menu item'} size="xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{f.id ? 'Save changes' : 'Add to menu'}</Button></>}>
      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <div className="space-y-4">
          <ImageUpload value={f.imageUrl} onChange={(url, publicId) => setF({ ...f, imageUrl: url, imagePublicId: publicId })} folder="menu" label="Product image" aspect="aspect-[4/5]" />
          <div className="space-y-3 rounded-[3px] border border-line p-3">
            <Toggle checked={f.isAvailable} onChange={(v) => setF({ ...f, isAvailable: v })} label="Available" description="Shown as unavailable on the menu when off." />
            <Toggle checked={f.isFeatured} onChange={(v) => setF({ ...f, isFeatured: v })} label="Featured" description="Appears on the homepage." />
            <Toggle checked={f.isBestseller} onChange={(v) => setF({ ...f, isBestseller: v })} label="Bestseller label" />
          </div>
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Input label="Name" value={f.name} onChange={set('name')} error={e.name} required wrapClassName="sm:col-span-2" />
          <Select label="Category" value={f.categoryId} onChange={(ev) => setF({ ...f, categoryId: Number(ev.target.value) || '' })} error={e.categoryId} required>
            <option value="">Choose…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Input label="Price (₱)" type="number" min={0} step="0.01" value={f.price} onChange={set('price')} error={e.price} required />
          <Textarea label="Description" value={f.description} onChange={set('description')} error={e.description} required rows={4} wrapClassName="sm:col-span-2" />
          <Input label="Ingredients" value={f.ingredients} onChange={set('ingredients')} error={e.ingredients} hint="Comma-separated, e.g. Rye whiskey, Muscovado, Bitters" wrapClassName="sm:col-span-2" />
          <Input label="ABV %" type="number" min={0} max={100} step="0.1" value={f.abv} onChange={set('abv')} error={e.abv} hint="Use 0 for zero-proof drinks" />
          <Input label="Serve size (ml)" type="number" min={0} value={f.volumeMl} onChange={set('volumeMl')} error={e.volumeMl} />
          <Input label="Tags" value={f.tags} onChange={set('tags')} hint="Comma-separated, e.g. smoky, local" />
          <Input label="Sort order" type="number" min={0} value={f.sortOrder} onChange={(ev) => setF({ ...f, sortOrder: Number(ev.target.value) })} hint="Lower numbers show first" />
        </div>
      </div>
      {save.isError && !Object.keys(e).length && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(save.error)}</p>}
    </Modal>
  );
}

export function MenuItemsPage() {
  const { can } = useAuth();
  const canEdit = can('menu.manage');
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [categoryId, setCategoryId] = useState('');
  const [availability, setAvailability] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ItemForm | null>(null);
  const [deleting, setDeleting] = useState<AdminMenuItem | null>(null);

  const cats = useQuery({ queryKey: ['admin', 'menu', 'categories'], queryFn: () => api.get<Category[]>('/admin/menu/categories') });
  const items = useQuery({
    queryKey: ['admin', 'menu', 'items', { q, categoryId, availability, sort, page }],
    queryFn: () => api.get<Paged<AdminMenuItem>>('/admin/menu/items', { q, categoryId, availability, sort, page, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });
  const patch = useMutation({
    mutationFn: ({ id, ...body }: { id: number } & Partial<Pick<AdminMenuItem, 'isAvailable' | 'isFeatured' | 'isBestseller'>>) => api.patch(`/admin/menu/items/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'menu', 'items'] }); qc.invalidateQueries({ queryKey: ['menu'] }); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/admin/menu/items/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'menu'] }); toast('Item removed from menu'); setDeleting(null); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  return (
    <div>
      <PageTitle
        title="Menu"
        description="Everything guests see on the digital menu."
        actions={<>
          <Link to="/admin/menu/categories" className="inline-flex h-10 items-center gap-2 rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50"><FolderTree className="size-4" /> Categories</Link>
          {canEdit && <Button onClick={() => setEditing(toForm())}><Plus className="size-4" /> Add item</Button>}
        </>}
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search items" className="sm:w-72" />
        <FilterSelect label="Category" value={categoryId} onChange={(v) => { setCategoryId(v); setPage(1); }} options={[{ value: '', label: 'All categories' }, ...(cats.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} />
        <FilterSelect label="Availability" value={availability} onChange={(v) => { setAvailability(v); setPage(1); }} options={[{ value: '', label: 'Any availability' }, { value: 'available', label: 'Available' }, { value: 'unavailable', label: 'Unavailable' }]} />
        <FilterSelect label="Sort" value={sort} onChange={setSort} options={[{ value: '', label: 'Menu order' }, { value: 'name', label: 'Name' }, { value: 'price', label: 'Price ↑' }, { value: '-price', label: 'Price ↓' }, { value: 'views', label: 'Most viewed' }, { value: 'updated', label: 'Recently updated' }]} />
      </div>
      <Panel bodyClassName="p-0">
        {items.isLoading ? <PageLoader /> : items.isError ? <ErrorState message={errorMessage(items.error)} onRetry={() => items.refetch()} /> : items.data!.data.length === 0 ? (
          <EmptyState icon={Martini} title="No items found" action={canEdit && <Button onClick={() => setEditing(toForm())}>Add item</Button>} />
        ) : (
          <Table>
            <thead><tr><Th>Item</Th><Th>Category</Th><Th className="text-right">Price</Th><Th className="text-center">Available</Th><Th className="text-center">Labels</Th><Th className="text-right">Views</Th><Th /></tr></thead>
            <tbody className={clsx(items.isFetching && 'opacity-60')}>
              {items.data!.data.map((i) => (
                <tr key={i.id} className="hover:bg-white/[0.02]">
                  <Td>
                    <div className="flex items-center gap-3">
                      <div className="size-11 shrink-0 overflow-hidden rounded-[2px] bg-smoke">{i.imageUrl && <img src={i.imageUrl} alt="" className="size-full object-cover" loading="lazy" />}</div>
                      <div className="min-w-0"><p className="truncate text-cream">{i.name}</p><p className="truncate text-xs text-dim">{i.ingredients.slice(0, 3).join(', ')}</p></div>
                    </div>
                  </Td>
                  <Td className="text-muted">{i.category.name}</Td>
                  <Td className="text-right tabular-nums text-cream">{money(i.price)}</Td>
                  <Td className="text-center">
                    {canEdit ? (
                      <div className="flex justify-center"><Toggle checked={i.isAvailable} onChange={(v) => patch.mutate({ id: i.id, isAvailable: v })} label="" /></div>
                    ) : i.isAvailable ? <Badge tone="success">Yes</Badge> : <Badge tone="muted">No</Badge>}
                  </Td>
                  <Td>
                    <div className="flex justify-center gap-1">
                      <button disabled={!canEdit} onClick={() => patch.mutate({ id: i.id, isFeatured: !i.isFeatured })} title={i.isFeatured ? 'Featured — click to unfeature' : 'Mark featured'} aria-label="Toggle featured" className={clsx('rounded-[3px] p-1.5', i.isFeatured ? 'text-gold' : 'text-line hover:text-muted')}><Star className="size-4" fill={i.isFeatured ? 'currentColor' : 'none'} /></button>
                      <button disabled={!canEdit} onClick={() => patch.mutate({ id: i.id, isBestseller: !i.isBestseller })} title={i.isBestseller ? 'Bestseller — click to remove' : 'Mark bestseller'} aria-label="Toggle bestseller" className={clsx('rounded-[3px] p-1.5', i.isBestseller ? 'text-amber' : 'text-line hover:text-muted')}><Flame className="size-4" /></button>
                    </div>
                  </Td>
                  <Td className="text-right tabular-nums text-muted">{num(i.viewCount)}</Td>
                  <Td>
                    {canEdit && (
                      <div className="flex justify-end">
                        <IconButton label={`Edit ${i.name}`} onClick={() => setEditing(toForm(i))}><Pencil className="size-4" /></IconButton>
                        <IconButton label={`Delete ${i.name}`} onClick={() => setDeleting(i)}><Trash2 className="size-4" /></IconButton>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {items.data && <Pagination page={items.data.meta.page} totalPages={items.data.meta.totalPages} total={items.data.meta.total} onPage={setPage} />}
      {editing && <ItemEditor item={editing} categories={cats.data ?? []} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} title={`Delete ${deleting?.name}?`} message="This removes the item from the menu permanently. To hide it temporarily, mark it unavailable instead." danger confirmLabel="Delete" loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id)} onClose={() => setDeleting(null)} />
    </div>
  );
}

export function CategoriesPage() {
  const { can } = useAuth();
  const canEdit = can('menu.manage');
  const qc = useQueryClient();
  const toast = useToast();
  const cats = useQuery({ queryKey: ['admin', 'menu', 'categories'], queryFn: () => api.get<Category[]>('/admin/menu/categories') });
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const [del, setDel] = useState<Category | null>(null);
  const save = useMutation({
    mutationFn: (c: Partial<Category>) => {
      const body = { name: c.name, description: c.description, sortOrder: c.sortOrder ?? 0, isActive: c.isActive ?? true };
      return c.id ? api.put(`/admin/menu/categories/${c.id}`, body) : api.post('/admin/menu/categories', body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'menu'] }); qc.invalidateQueries({ queryKey: ['menu'] }); toast('Category saved'); setEdit(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/menu/categories/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'menu'] }); toast('Category deleted'); setDel(null); },
    onError: (e) => { toast(errorMessage(e), 'error'); setDel(null); },
  });
  const e = fieldErrors(save.error);
  return (
    <div>
      <PageTitle title="Menu categories" description="Order and visibility of menu sections." actions={<>
        <Link to="/admin/menu" className="inline-flex h-10 items-center rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50">← Items</Link>
        {canEdit && <Button onClick={() => setEdit({ name: '', description: '', sortOrder: ((cats.data?.length ?? 0) + 1) * 10, isActive: true })}><Plus className="size-4" /> Add category</Button>}
      </>} />
      <Panel bodyClassName="p-0">
        {cats.isLoading ? <PageLoader /> : cats.isError ? <ErrorState message={errorMessage(cats.error)} /> : (
          <Table>
            <thead><tr><Th>Order</Th><Th>Name</Th><Th>Description</Th><Th className="text-right">Items</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {cats.data!.map((c) => (
                <tr key={c.id} className="hover:bg-white/[0.02]">
                  <Td className="tabular-nums text-dim">{c.sortOrder}</Td>
                  <Td className="text-cream">{c.name}</Td>
                  <Td className="max-w-md truncate text-muted">{c.description}</Td>
                  <Td className="text-right tabular-nums">{c.itemCount}</Td>
                  <Td>{c.isActive ? <Badge tone="success">Visible</Badge> : <Badge tone="muted">Hidden</Badge>}</Td>
                  <Td>{canEdit && <div className="flex justify-end"><IconButton label="Edit" onClick={() => setEdit(c)}><Pencil className="size-4" /></IconButton><IconButton label="Delete" onClick={() => setDel(c)}><Trash2 className="size-4" /></IconButton></div>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit category' : 'Add category'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => edit && save.mutate(edit)}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4">
            <Input label="Name" value={edit.name ?? ''} onChange={(ev) => setEdit({ ...edit, name: ev.target.value })} error={e.name} required />
            <Textarea label="Description" value={edit.description ?? ''} onChange={(ev) => setEdit({ ...edit, description: ev.target.value })} error={e.description} />
            <Input label="Sort order" type="number" min={0} value={edit.sortOrder ?? 0} onChange={(ev) => setEdit({ ...edit, sortOrder: Number(ev.target.value) })} />
            <Toggle checked={edit.isActive ?? true} onChange={(v) => setEdit({ ...edit, isActive: v })} label="Visible on website" />
            {save.isError && !Object.keys(e).length && <p className="text-sm text-danger">{errorMessage(save.error)}</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title={`Delete ${del?.name}?`} message="Only empty categories can be deleted." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

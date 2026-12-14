import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Activity, Archive, Image as ImageIcon, Inbox, Mail, MailOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { fmtDateTime, relativeTime, titleCase, WEEKDAYS } from '../../lib/format';
import type { ActivityEntry, ContactMessage, GalleryCategory, GalleryImage, Paged, Settings } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Pagination, Select, Textarea, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, Table, Tabs, Td, Th } from '../../components/admin/kit';
import { ImageUpload } from '../../components/admin/ImageUpload';
import { useDebounced } from '../../lib/hooks';

// ───────── Website content ─────────

type Key = keyof Settings;
const SECTIONS: { key: Key; label: string }[] = [
  { key: 'hero', label: 'Homepage banner' },
  { key: 'about', label: 'About' },
  { key: 'announcement', label: 'Announcement' },
  { key: 'contact', label: 'Contact' },
  { key: 'hours', label: 'Business hours' },
  { key: 'social', label: 'Social links' },
  { key: 'reservations', label: 'Reservations' },
  { key: 'general', label: 'General' },
  { key: 'seo', label: 'SEO' },
];

function SectionForm<K extends Key>({ k, value }: { k: K; value: Settings[K] }) {
  const [v, setV] = useState<Settings[K]>(value);
  const qc = useQueryClient();
  const toast = useToast();
  useEffect(() => setV(value), [value]);
  const save = useMutation({
    mutationFn: () => api.put(`/admin/settings/${k}`, v),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['public-settings'] }); toast('Website updated'); },
  });
  const e = fieldErrors(save.error);
  const dirty = JSON.stringify(v) !== JSON.stringify(value);
  const obj = v as Record<string, unknown>;
  const set = (field: string, val: unknown) => setV({ ...(v as object), [field]: val } as Settings[K]);
  const text = (field: string, label: string, opts: { area?: boolean; hint?: string; type?: string; rows?: number } = {}) =>
    opts.area ? (
      <Textarea key={field} label={label} value={String(obj[field] ?? '')} rows={opts.rows ?? 4} onChange={(ev) => set(field, ev.target.value)} error={e[field]} hint={opts.hint} wrapClassName="sm:col-span-2" />
    ) : (
      <Input key={field} label={label} type={opts.type ?? 'text'} value={String(obj[field] ?? '')} onChange={(ev) => set(field, opts.type === 'number' ? Number(ev.target.value) : ev.target.value)} error={e[field]} hint={opts.hint} />
    );

  let body: React.ReactNode = null;
  switch (k) {
    case 'hero':
      body = <>
        <div className="sm:col-span-2"><ImageUpload value={String(obj.imageUrl || '') || null} onChange={(url) => set('imageUrl', url ?? '')} folder="site" label="Background image" aspect="aspect-[21/9]" /></div>
        {text('eyebrow', 'Eyebrow')}{text('title', 'Headline')}{text('subtitle', 'Subtitle', { area: true, rows: 3 })}
        {text('videoUrl', 'Background video URL (optional)', { hint: 'MP4 link. When set, the video plays instead of the image (image is the poster).' })}
      </>;
      break;
    case 'about': {
      const hl = (obj.highlights as { value: string; label: string }[]) ?? [];
      body = <>
        <ImageUpload value={String(obj.imageUrl || '') || null} onChange={(url) => set('imageUrl', url ?? '')} folder="site" label="Main image" />
        <ImageUpload value={String(obj.secondaryImageUrl || '') || null} onChange={(url) => set('secondaryImageUrl', url ?? '')} folder="site" label="Secondary image" />
        {text('heading', 'Heading')}<div />{text('body', 'Story', { area: true, rows: 7, hint: 'Separate paragraphs with a blank line.' })}
        <div className="space-y-2 sm:col-span-2">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Highlights (up to 4)</p>
          {hl.map((h, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label="Highlight value" value={h.value} onChange={(ev) => set('highlights', hl.map((x, j) => (j === i ? { ...x, value: ev.target.value } : x)))} className="h-9 w-24 rounded-[3px] border border-line bg-ink/60 px-3 text-sm text-cream" />
              <input aria-label="Highlight label" value={h.label} onChange={(ev) => set('highlights', hl.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))} className="h-9 flex-1 rounded-[3px] border border-line bg-ink/60 px-3 text-sm text-cream" />
              <IconButton label="Remove highlight" onClick={() => set('highlights', hl.filter((_, j) => j !== i))}><Trash2 className="size-4" /></IconButton>
            </div>
          ))}
          {hl.length < 4 && <Button size="sm" variant="subtle" onClick={() => set('highlights', [...hl, { value: '', label: '' }])}><Plus className="size-3.5" /> Add highlight</Button>}
        </div>
      </>;
      break;
    }
    case 'announcement':
      body = <>
        <div className="sm:col-span-2"><Toggle checked={Boolean(obj.enabled)} onChange={(x) => set('enabled', x)} label="Show announcement bar" description="Displayed above the navigation on every page." /></div>
        {text('message', 'Message', { area: true, rows: 2 })}{text('linkLabel', 'Link label')}{text('linkUrl', 'Link URL', { hint: 'Internal path like /events or a full URL' })}
      </>;
      break;
    case 'contact':
      body = <>{text('addressLine', 'Address')}{text('city', 'City / postcode')}{text('phone', 'Phone')}{text('email', 'Email', { type: 'email' })}{text('mapQuery', 'Google Maps search', { hint: 'What the embedded map searches for' })}<div />{text('directions', 'Directions', { area: true, rows: 2 })}</>;
      break;
    case 'social':
      body = <>{['instagram', 'facebook', 'tiktok', 'x', 'spotify'].map((s) => text(s, titleCase(s === 'x' ? 'X (Twitter)' : s), { type: 'url', hint: 'Full URL, or leave empty to hide' }))}</>;
      break;
    case 'general':
      body = <>{text('name', 'Bar name')}{text('tagline', 'Tagline')}{text('shortDescription', 'Short description', { area: true, rows: 2 })}{text('legalDrinkingAge', 'Legal drinking age', { type: 'number', hint: 'Used by the age gate and booking form' })}{text('currency', 'Currency code', { hint: 'ISO code, e.g. PHP' })}{text('locale', 'Locale', { hint: 'e.g. en-PH' })}</>;
      break;
    case 'seo':
      body = <>{text('title', 'Default page title', { hint: 'Up to 70 characters' })}<div />{text('description', 'Meta description', { area: true, rows: 2, hint: 'Up to 170 characters' })}<div className="sm:col-span-2"><ImageUpload value={String(obj.ogImage || '') || null} onChange={(url) => set('ogImage', url ?? '')} folder="site" label="Social share image" aspect="aspect-[1200/630]" /></div></>;
      break;
    case 'reservations':
      body = <>
        <div className="space-y-3 sm:col-span-2">
          <Toggle checked={Boolean(obj.enabled)} onChange={(x) => set('enabled', x)} label="Accept online reservations" />
          <Toggle checked={Boolean(obj.autoConfirm)} onChange={(x) => set('autoConfirm', x)} label="Auto-confirm online bookings" description="When off, new bookings arrive as Pending for staff to confirm." />
        </div>
        {text('durationMinutes', 'Table time (minutes)', { type: 'number' })}
        <Select label="Slot interval" value={Number(obj.slotIntervalMinutes)} onChange={(ev) => set('slotIntervalMinutes', Number(ev.target.value))}>{[15, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</Select>
        {text('maxPartySize', 'Max party size online', { type: 'number' })}
        {text('leadTimeMinutes', 'Minimum notice (minutes)', { type: 'number' })}
        {text('maxAdvanceDays', 'Book up to (days ahead)', { type: 'number' })}
        {text('lastSeatingMinutesBeforeClose', 'Last seating before close (minutes)', { type: 'number' })}
        {text('policy', 'Booking policy', { area: true, rows: 3 })}
      </>;
      break;
    case 'hours': {
      const days = (obj.days as Settings['hours']['days']) ?? [];
      const order = [1, 2, 3, 4, 5, 6, 0];
      body = <>
        <div className="space-y-2 sm:col-span-2">
          {order.map((d) => {
            const day = days.find((x) => x.day === d)!;
            const upd = (patch: Partial<typeof day>) => set('days', days.map((x) => (x.day === d ? { ...x, ...patch } : x)));
            return (
              <div key={d} className="flex flex-wrap items-center gap-3 rounded-[3px] border border-line px-3 py-2">
                <span className="w-24 text-sm text-cream">{WEEKDAYS[d]}</span>
                <Toggle checked={!day.closed} onChange={(open) => upd({ closed: !open })} label={day.closed ? 'Closed' : 'Open'} />
                <input type="time" aria-label={`${WEEKDAYS[d]} opens`} disabled={day.closed} value={day.open} onChange={(ev) => upd({ open: ev.target.value })} className="h-9 rounded-[3px] border border-line bg-ink/60 px-2 text-sm text-cream disabled:opacity-40" />
                <span className="text-dim">to</span>
                <input type="time" aria-label={`${WEEKDAYS[d]} closes`} disabled={day.closed} value={day.close} onChange={(ev) => upd({ close: ev.target.value })} className="h-9 rounded-[3px] border border-line bg-ink/60 px-2 text-sm text-cream disabled:opacity-40" />
                {!day.closed && day.close <= day.open && <span className="text-xs text-dim">closes after midnight</span>}
              </div>
            );
          })}
        </div>
        {text('note', 'Note', { area: true, rows: 2 })}
      </>;
      break;
    }
  }
  return (
    <Panel title={SECTIONS.find((s) => s.key === k)?.label} action={<Button size="sm" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>Save & publish</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">{body}</div>
      {save.isError && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(save.error)}{Object.keys(e).length > 0 && `: ${Object.entries(e).map(([f, m]) => `${f} — ${m}`).join('; ')}`}</p>}
    </Panel>
  );
}

export function ContentPage() {
  const [tab, setTab] = useState<Key>('hero');
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<Settings>('/admin/settings') });
  return (
    <div>
      <PageTitle title="Website content" description="Edit what guests see. Changes go live as soon as you save." actions={<a href="/" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50">Preview site ↗</a>} />
      <Tabs value={tab} onChange={setTab} tabs={SECTIONS.map((s) => ({ value: s.key, label: s.label }))} />
      {q.isLoading ? <PageLoader /> : q.isError || !q.data ? <ErrorState message={errorMessage(q.error)} /> : <SectionForm key={tab} k={tab} value={q.data[tab]} />}
    </div>
  );
}

// ───────── Gallery ─────────

const GCATS: GalleryCategory[] = ['INTERIOR', 'COCKTAILS', 'FOOD', 'EVENTS'];

export function GalleryAdmin() {
  const qc = useQueryClient();
  const toast = useToast();
  const [cat, setCat] = useState('');
  const list = useQuery({ queryKey: ['admin', 'gallery', cat], queryFn: () => api.get<GalleryImage[]>('/admin/gallery', { category: cat }) });
  const [edit, setEdit] = useState<Partial<GalleryImage> | null>(null);
  const [del, setDel] = useState<GalleryImage | null>(null);
  const invalidate = () => { qc.invalidateQueries({ queryKey: ['admin', 'gallery'] }); qc.invalidateQueries({ queryKey: ['gallery'] }); };
  const save = useMutation({
    mutationFn: () => {
      const body = { title: edit!.title, alt: edit!.alt, url: edit!.url, publicId: edit!.publicId, category: edit!.category, sortOrder: edit!.sortOrder ?? 0, isPublished: edit!.isPublished ?? true };
      return edit!.id ? api.put(`/admin/gallery/${edit!.id}`, body) : api.post('/admin/gallery', body);
    },
    onSuccess: () => { invalidate(); toast('Gallery updated'); setEdit(null); },
  });
  const togglePub = useMutation({
    mutationFn: (g: GalleryImage) => api.put(`/admin/gallery/${g.id}`, { ...g, isPublished: !g.isPublished }),
    onSuccess: () => invalidate(),
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({ mutationFn: (id: number) => api.del(`/admin/gallery/${id}`), onSuccess: () => { invalidate(); toast('Image removed'); setDel(null); } });
  const e = fieldErrors(save.error);
  return (
    <div>
      <PageTitle title="Gallery" description="Photos shown on the gallery page and homepage." actions={<Button onClick={() => setEdit({ title: '', alt: '', url: '', category: (cat || 'INTERIOR') as GalleryCategory, sortOrder: 0, isPublished: true })}><Plus className="size-4" /> Add photo</Button>} />
      <Tabs value={cat} onChange={setCat} tabs={[{ value: '', label: 'All' }, ...GCATS.map((c) => ({ value: c, label: titleCase(c) }))]} />
      {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.length === 0 ? <Panel><EmptyState icon={ImageIcon} title="No photos" /></Panel> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {list.data!.map((g) => (
            <div key={g.id} className={clsx('group overflow-hidden rounded-[4px] border border-line bg-coal', !g.isPublished && 'opacity-50')}>
              <div className="relative aspect-[4/3] bg-smoke">
                <img src={g.url.replace(/w=\d+/, 'w=500')} alt={g.alt ?? g.title} className="size-full object-cover" loading="lazy" />
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                  <IconButton label="Edit" className="bg-ink/80" onClick={() => setEdit(g)}><Pencil className="size-3.5" /></IconButton>
                  <IconButton label="Delete" className="bg-ink/80" onClick={() => setDel(g)}><Trash2 className="size-3.5" /></IconButton>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 p-2.5">
                <div className="min-w-0"><p className="truncate text-xs text-cream">{g.title}</p><p className="text-[0.65rem] text-dim">{titleCase(g.category)} · #{g.sortOrder}</p></div>
                <Toggle checked={!!g.isPublished} onChange={() => togglePub.mutate(g)} label="" />
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit photo' : 'Add photo'} size="md" footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} disabled={!edit?.url} onClick={() => save.mutate()}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><ImageUpload value={edit.url || null} onChange={(url, publicId) => setEdit({ ...edit, url: url ?? '', publicId })} folder="gallery" label="Photo" /></div>
            {e.url && <p className="text-xs text-danger sm:col-span-2">{e.url}</p>}
            <Input label="Title" value={edit.title ?? ''} onChange={(ev) => setEdit({ ...edit, title: ev.target.value })} error={e.title} required />
            <Select label="Category" value={edit.category} onChange={(ev) => setEdit({ ...edit, category: ev.target.value as GalleryCategory })}>{GCATS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
            <Input label="Alt text" value={edit.alt ?? ''} onChange={(ev) => setEdit({ ...edit, alt: ev.target.value })} hint="Describe the photo for screen readers" />
            <Input label="Sort order" type="number" min={0} value={edit.sortOrder ?? 0} onChange={(ev) => setEdit({ ...edit, sortOrder: Number(ev.target.value) })} />
            <Toggle checked={edit.isPublished ?? true} onChange={(v) => setEdit({ ...edit, isPublished: v })} label="Published" />
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title="Remove this photo?" message={`“${del?.title}” will be removed from the website.`} danger confirmLabel="Remove" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

// ───────── Messages ─────────

export function MessagesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ContactMessage | null>(null);
  const [del, setDel] = useState<ContactMessage | null>(null);
  const list = useQuery({ queryKey: ['admin', 'messages', { status, q, page }], queryFn: () => api.get<Paged<ContactMessage> & { unread: number }>('/admin/messages', { status, q, page }), placeholderData: keepPreviousData });
  const upd = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ContactMessage['status'] }) => api.patch<ContactMessage>(`/admin/messages/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'messages'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({ mutationFn: (id: number) => api.del(`/admin/messages/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'messages'] }); toast('Message deleted'); setDel(null); setOpen(null); } });
  const openMsg = (m: ContactMessage) => { setOpen(m); if (m.status === 'NEW') upd.mutate({ id: m.id, status: 'READ' }); };
  return (
    <div>
      <PageTitle title="Messages" description={`Contact form submissions${list.data?.unread ? ` · ${list.data.unread} unread` : ''}.`} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search messages" className="sm:w-72" />
        <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: '', label: 'Inbox' }, { value: 'NEW', label: 'Unread' }, { value: 'READ', label: 'Read' }, { value: 'ARCHIVED', label: 'Archived' }]} />
      </div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={Inbox} title="Inbox zero" description="No messages here." /> : (
          <ul className="divide-y divide-line/60">
            {list.data!.data.map((m) => (
              <li key={m.id}>
                <button onClick={() => openMsg(m)} className={clsx('flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-white/[0.025] sm:px-5', m.status === 'NEW' && 'bg-gold/[0.03]')}>
                  {m.status === 'NEW' ? <Mail className="mt-0.5 size-4 shrink-0 text-gold" /> : <MailOpen className="mt-0.5 size-4 shrink-0 text-dim" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3"><p className={clsx('truncate text-sm', m.status === 'NEW' ? 'font-semibold text-cream' : 'text-parchment')}>{m.name} — {m.subject}</p><span className="shrink-0 text-xs text-dim">{relativeTime(m.createdAt)}</span></div>
                    <p className="truncate text-xs text-muted">{m.message}</p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ''} description={open ? `${open.name} · ${fmtDateTime(open.createdAt)}` : ''} footer={open && <>
        <Button variant="danger" size="sm" onClick={() => setDel(open)}><Trash2 className="size-3.5" /> Delete</Button>
        {open.status !== 'ARCHIVED' ? <Button variant="subtle" size="sm" onClick={() => { upd.mutate({ id: open.id, status: 'ARCHIVED' }); setOpen(null); toast('Archived'); }}><Archive className="size-3.5" /> Archive</Button> : <Button variant="subtle" size="sm" onClick={() => { upd.mutate({ id: open.id, status: 'READ' }); setOpen(null); }}>Move to inbox</Button>}
        <Button variant="subtle" size="sm" onClick={() => { upd.mutate({ id: open.id, status: 'NEW' }); setOpen(null); }}>Mark unread</Button>
        <a href={`mailto:${open.email}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`} className="inline-flex h-8 items-center gap-2 rounded-[3px] bg-gold px-3 text-xs font-semibold text-ink hover:bg-gold-light"><Mail className="size-3.5" /> Reply by email</a>
      </>}>
        {open && <div className="space-y-4"><p className="text-sm text-muted">{open.email}{open.phone && ` · ${open.phone}`}</p><p className="whitespace-pre-wrap leading-relaxed text-parchment">{open.message}</p></div>}
      </Modal>
      <ConfirmDialog open={!!del} title="Delete message?" message="This can't be undone." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

// ───────── Activity ─────────

const ENTITY_TYPES = ['reservation', 'menu_item', 'menu_category', 'event', 'promotion', 'inventory', 'customer', 'user', 'role', 'settings', 'gallery', 'table', 'message'];

export function ActivityPage() {
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin', 'activity', { entityType, page }], queryFn: () => api.get<Paged<ActivityEntry>>('/admin/activity', { entityType, page }), placeholderData: keepPreviousData });
  return (
    <div>
      <PageTitle title="Activity log" description="An audit trail of changes made by staff and guests." />
      <div className="mb-4"><FilterSelect label="Area" value={entityType} onChange={(v) => { setEntityType(v); setPage(1); }} options={[{ value: '', label: 'Everything' }, ...ENTITY_TYPES.map((t) => ({ value: t, label: titleCase(t) }))]} /></div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={Activity} title="No activity" /> : (
          <Table>
            <thead><tr><Th>When</Th><Th>Who</Th><Th>Area</Th><Th>What happened</Th><Th>IP</Th></tr></thead>
            <tbody>
              {list.data!.data.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap text-muted" ><span title={fmtDateTime(a.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}>{relativeTime(a.createdAt)}</span></Td>
                  <Td className="text-cream">{a.user?.name ?? <span className="text-dim">Website</span>}</Td>
                  <Td><Badge>{titleCase(a.entityType)}</Badge></Td>
                  <Td>{a.summary}</Td>
                  <Td className="text-xs text-dim">{a.ip ?? '—'}</Td>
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

// ───────── Account ─────────

export function AccountPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: () => api.post('/auth/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword }),
    onSuccess: () => { toast('Password changed. Other sessions were signed out.'); setF({ currentPassword: '', newPassword: '', confirm: '' }); },
    onError: (e) => setErr(fieldErrors(e)),
  });
  return (
    <div className="max-w-2xl">
      <PageTitle title="Your account" />
      <Panel title="Profile" className="mb-6">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-dim">Name</dt><dd className="text-cream">{user?.name}</dd></div>
          <div><dt className="text-xs text-dim">Email</dt><dd className="text-cream">{user?.email}</dd></div>
          <div><dt className="text-xs text-dim">Role</dt><dd className="text-cream">{user?.roleName}</dd></div>
          <div><dt className="text-xs text-dim">Permissions</dt><dd className="text-cream">{user?.permissions.length}</dd></div>
        </dl>
      </Panel>
      <Panel title="Change password">
        <form className="grid gap-4" onSubmit={(e) => {
          e.preventDefault();
          if (f.newPassword !== f.confirm) return setErr({ confirm: 'Passwords do not match' });
          setErr({});
          m.mutate();
        }}>
          <Input label="Current password" type="password" autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} error={err.currentPassword} required />
          <Input label="New password" type="password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} error={err.newPassword} hint="At least 10 characters with a letter and a number." required />
          <Input label="Confirm new password" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} error={err.confirm} required />
          {m.isError && !Object.keys(err).length && <p className="text-sm text-danger">{errorMessage(m.error)}</p>}
          <div><Button type="submit" loading={m.isPending}>Update password</Button></div>
        </form>
      </Panel>
    </div>
  );
}

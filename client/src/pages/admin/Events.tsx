import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Eye, EyeOff, Inbox, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { EVENT_TYPE_LABEL, fmtDateTime, fromVenueInput, money, relativeTime, toVenueInput } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import type { AdminEvent, EventInquiry, EventType, Paged } from '../../lib/types';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Pagination, Select, Textarea, Toggle } from '../../components/ui';
import { FilterSelect, PageTitle, Panel, SearchInput, Table, Tabs, Td, Th } from '../../components/admin/kit';
import { ImageUpload } from '../../components/admin/ImageUpload';

const TYPES = Object.keys(EVENT_TYPE_LABEL) as EventType[];

interface EventForm {
  id?: number; title: string; type: EventType; summary: string; description: string; performer: string; startAt: string; endAt: string;
  posterUrl: string | null; posterPublicId: string | null; coverCharge: string; capacity: string; isPublished: boolean; isFeatured: boolean;
}

function blankEvent(): EventForm {
  const start = new Date(Date.now() + 7 * 86400_000);
  start.setUTCHours(13, 0, 0, 0); // 21:00 Manila
  return {
    title: '', type: 'DJ_NIGHT', summary: '', description: '', performer: '', startAt: toVenueInput(start.toISOString()),
    endAt: toVenueInput(new Date(start.getTime() + 4 * 3600_000).toISOString()), posterUrl: null, posterPublicId: null, coverCharge: '', capacity: '', isPublished: false, isFeatured: false,
  };
}

const fromEvent = (e: AdminEvent): EventForm => ({
  id: e.id, title: e.title, type: e.type, summary: e.summary, description: e.description, performer: e.performer ?? '', startAt: toVenueInput(e.startAt), endAt: toVenueInput(e.endAt),
  posterUrl: e.posterUrl, posterPublicId: e.posterPublicId, coverCharge: e.coverCharge != null ? String(e.coverCharge) : '', capacity: e.capacity != null ? String(e.capacity) : '', isPublished: e.isPublished, isFeatured: e.isFeatured,
});

function EventEditor({ initial, onClose }: { initial: EventForm; onClose: () => void }) {
  const [f, setF] = useState(initial);
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, startAt: fromVenueInput(f.startAt), endAt: fromVenueInput(f.endAt), coverCharge: f.coverCharge === '' ? null : f.coverCharge, capacity: f.capacity === '' ? null : f.capacity, performer: f.performer || null };
      return f.id ? api.put(`/admin/events/${f.id}`, body) : api.post('/admin/events', body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'events'] }); qc.invalidateQueries({ queryKey: ['events'] }); toast(f.id ? 'Event updated' : 'Event created'); onClose(); },
  });
  const e = fieldErrors(save.error);
  const set = (k: keyof EventForm) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal open onClose={onClose} title={f.id ? 'Edit event' : 'Create event'} size="xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{f.id ? 'Save changes' : 'Create event'}</Button></>}>
      <div className="grid gap-6 md:grid-cols-[280px_1fr]">
        <div className="space-y-4">
          <ImageUpload value={f.posterUrl} onChange={(url, id) => setF({ ...f, posterUrl: url, posterPublicId: id })} folder="events" label="Poster" aspect="aspect-[4/5]" />
          <div className="space-y-3 rounded-[3px] border border-line p-3">
            <Toggle checked={f.isPublished} onChange={(v) => setF({ ...f, isPublished: v })} label="Published" description="Visible on the website" />
            <Toggle checked={f.isFeatured} onChange={(v) => setF({ ...f, isFeatured: v })} label="Featured" />
          </div>
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Input label="Title" value={f.title} onChange={set('title')} error={e.title} required wrapClassName="sm:col-span-2" />
          <Select label="Type" value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABEL[t]}</option>)}</Select>
          <Input label="Performer / host" value={f.performer} onChange={set('performer')} error={e.performer} />
          <Input label="Starts (venue time)" type="datetime-local" value={f.startAt} onChange={set('startAt')} error={e.startAt} required />
          <Input label="Ends" type="datetime-local" value={f.endAt} onChange={set('endAt')} error={e.endAt} required />
          <Input label="Cover charge (₱)" type="number" min={0} value={f.coverCharge} onChange={set('coverCharge')} error={e.coverCharge} hint="Leave empty for free entry" />
          <Input label="Capacity" type="number" min={1} value={f.capacity} onChange={set('capacity')} error={e.capacity} />
          <Input label="Summary" value={f.summary} onChange={set('summary')} error={e.summary} required maxLength={280} wrapClassName="sm:col-span-2" hint="One line shown on event cards." />
          <Textarea label="Description" value={f.description} onChange={set('description')} error={e.description} required rows={7} wrapClassName="sm:col-span-2" hint="Separate paragraphs with a blank line." />
        </div>
      </div>
      {save.isError && !Object.keys(e).length && <p className="mt-4 text-sm text-danger" role="alert">{errorMessage(save.error)}</p>}
    </Modal>
  );
}

export function EventsAdmin() {
  const qc = useQueryClient();
  const toast = useToast();
  const [when, setWhen] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [published, setPublished] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<EventForm | null>(null);
  const [deleting, setDeleting] = useState<AdminEvent | null>(null);
  const list = useQuery({
    queryKey: ['admin', 'events', { when, q, published, page }],
    queryFn: () => api.get<Paged<AdminEvent>>('/admin/events', { when: when === 'all' ? '' : when, q, published, page }),
    placeholderData: keepPreviousData,
  });
  const pub = useMutation({
    mutationFn: (e: AdminEvent) => api.patch<AdminEvent>(`/admin/events/${e.id}/publish`, { isPublished: !e.isPublished }),
    onSuccess: (e) => { qc.invalidateQueries({ queryKey: ['admin', 'events'] }); qc.invalidateQueries({ queryKey: ['events'] }); toast(e.isPublished ? 'Event published' : 'Event unpublished'); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.del(`/admin/events/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'events'] }); toast('Event deleted'); setDeleting(null); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  return (
    <div>
      <PageTitle title="Events" description="DJ nights, live music, tastings and specials." actions={<>
        <Link to="/admin/events/inquiries" className="inline-flex h-10 items-center gap-2 rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50"><Inbox className="size-4" /> Enquiries</Link>
        <Button onClick={() => setEditing(blankEvent())}><Plus className="size-4" /> Create event</Button>
      </>} />
      <Tabs value={when} onChange={(v) => { setWhen(v); setPage(1); }} tabs={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: 'all', label: 'All' }]} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput value={search} onChange={setSearch} placeholder="Search title or performer" className="sm:w-72" />
        <FilterSelect label="Visibility" value={published} onChange={setPublished} options={[{ value: '', label: 'Any visibility' }, { value: 'true', label: 'Published' }, { value: 'false', label: 'Drafts' }]} />
      </div>
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? (
          <EmptyState icon={Megaphone} title="No events here" action={<Button onClick={() => setEditing(blankEvent())}>Create event</Button>} />
        ) : (
          <Table>
            <thead><tr><Th>Event</Th><Th>When</Th><Th>Type</Th><Th className="text-right">Entry</Th><Th className="text-right">Enquiries</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {list.data!.data.map((e) => (
                <tr key={e.id} className="hover:bg-white/[0.02]">
                  <Td>
                    <div className="flex items-center gap-3">
                      <div className="size-11 shrink-0 overflow-hidden rounded-[2px] bg-smoke">{e.posterUrl && <img src={e.posterUrl} alt="" className="size-full object-cover" />}</div>
                      <div className="min-w-0"><p className="truncate text-cream">{e.title}</p><p className="truncate text-xs text-dim">{e.performer}</p></div>
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{fmtDateTime(e.startAt, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Td>
                  <Td><Badge>{EVENT_TYPE_LABEL[e.type]}</Badge></Td>
                  <Td className="text-right tabular-nums">{e.coverCharge ? money(e.coverCharge) : 'Free'}</Td>
                  <Td className="text-right tabular-nums">{e.inquiryCount ?? 0}</Td>
                  <Td>{e.isPublished ? <Badge tone="success">Published</Badge> : <Badge tone="muted">Draft</Badge>}{e.isFeatured && <Badge tone="gold" className="ml-1">Featured</Badge>}</Td>
                  <Td>
                    <div className="flex justify-end">
                      <IconButton label={e.isPublished ? 'Unpublish' : 'Publish'} onClick={() => pub.mutate(e)}>{e.isPublished ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</IconButton>
                      <IconButton label="Edit" onClick={() => setEditing(fromEvent(e))}><Pencil className="size-4" /></IconButton>
                      <IconButton label="Delete" onClick={() => setDeleting(e)}><Trash2 className="size-4" /></IconButton>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
      {editing && <EventEditor initial={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} title={`Delete “${deleting?.title}”?`} message="The event and all its enquiries will be removed. To hide it, unpublish instead." danger confirmLabel="Delete" loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id)} onClose={() => setDeleting(null)} />
    </div>
  );
}

export function InquiriesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [del, setDel] = useState<EventInquiry | null>(null);
  const list = useQuery({ queryKey: ['admin', 'events', 'inquiries', { status, page }], queryFn: () => api.get<Paged<EventInquiry>>('/admin/events/inquiries', { status, page }), placeholderData: keepPreviousData });
  const upd = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => api.patch(`/admin/events/inquiries/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'events', 'inquiries'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); toast('Enquiry updated'); },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/events/inquiries/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'events', 'inquiries'] }); toast('Enquiry deleted'); setDel(null); },
  });
  return (
    <div>
      <PageTitle title="Event enquiries" description="Ticket and table requests submitted from event pages." actions={<Link to="/admin/events" className="inline-flex h-10 items-center rounded-[3px] border border-line px-4 text-sm text-parchment hover:border-gold/50">← Events</Link>} />
      <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: 'All' }, { value: 'NEW', label: 'New' }, { value: 'CONTACTED', label: 'Contacted' }, { value: 'CONFIRMED', label: 'Confirmed' }, { value: 'CLOSED', label: 'Closed' }]} />
      <Panel bodyClassName="p-0">
        {list.isLoading ? <PageLoader /> : list.isError ? <ErrorState message={errorMessage(list.error)} /> : list.data!.data.length === 0 ? <EmptyState icon={Inbox} title="No enquiries" /> : (
          <ul className="divide-y divide-line/60">
            {list.data!.data.map((i) => (
              <li key={i.id} className={clsx('flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:p-5', i.status === 'NEW' && 'bg-gold/[0.03]')}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-cream">{i.name} <span className="text-dim">· {i.guests} guest{i.guests === 1 ? '' : 's'} · {relativeTime(i.createdAt)}</span></p>
                  <p className="text-xs text-gold">{i.event.title} — {fmtDateTime(i.event.startAt)}</p>
                  {i.message && <p className="mt-2 text-sm text-parchment">{i.message}</p>}
                  <p className="mt-2 text-xs text-muted"><a className="hover:text-gold" href={`mailto:${i.email}?subject=${encodeURIComponent(`Re: ${i.event.title}`)}`}>{i.email}</a>{i.phone && <> · <a className="hover:text-gold" href={`tel:${i.phone}`}>{i.phone}</a></>}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select aria-label="Enquiry status" value={i.status} onChange={(e) => upd.mutate({ id: i.id, status: e.target.value })} className="h-8 rounded-[3px] border border-line bg-ink px-2 text-xs text-parchment">
                    {['NEW', 'CONTACTED', 'CONFIRMED', 'CLOSED'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
                  </select>
                  <IconButton label="Delete enquiry" onClick={() => setDel(i)}><Trash2 className="size-4" /></IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {list.data && <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />}
      <ConfirmDialog open={!!del} title="Delete enquiry?" message="This can't be undone." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

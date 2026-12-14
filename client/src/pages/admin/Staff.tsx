import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Pencil, Plus, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { relativeTime } from '../../lib/format';
import type { Permission, Role, StaffUser } from '../../lib/types';
import { useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Input, Modal, PageLoader, Select, Textarea, Toggle } from '../../components/ui';
import { PageTitle, Panel, Table, Td, Th } from '../../components/admin/kit';

export function StaffPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: () => api.get<StaffUser[]>('/admin/users') });
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api.get<Role[]>('/admin/roles') });
  const [edit, setEdit] = useState<{ id?: number; name: string; email: string; phone: string; position: string; roleId: number | ''; password: string; isActive: boolean } | null>(null);
  const [del, setDel] = useState<StaffUser | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = edit!;
      return id ? api.put(`/admin/users/${id}`, body) : api.post('/admin/users', body);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); toast('Staff account saved'); setEdit(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/users/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast('Account deleted'); setDel(null); },
    onError: (e) => { toast(errorMessage(e), 'error'); setDel(null); },
  });
  const e = fieldErrors(save.error);
  return (
    <div>
      <PageTitle title="Staff" description="Who can sign in to the back of house, and with which role." actions={<Button onClick={() => setEdit({ name: '', email: '', phone: '', position: '', roleId: '', password: '', isActive: true })}><Plus className="size-4" /> Add staff</Button>} />
      <Panel bodyClassName="p-0">
        {users.isLoading ? <PageLoader /> : users.isError ? <ErrorState message={errorMessage(users.error)} /> : users.data!.length === 0 ? <EmptyState icon={UserCog} title="No staff yet" /> : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Role</Th><Th>Position</Th><Th>Last sign-in</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {users.data!.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <Td><p className="text-cream">{u.name}{u.id === user?.id && <span className="ml-2 text-xs text-dim">(you)</span>}</p><p className="text-xs text-dim">{u.email}</p></Td>
                  <Td><Badge tone={u.role.name === 'Super Admin' ? 'gold' : 'neutral'}>{u.role.name}</Badge></Td>
                  <Td className="text-muted">{u.position ?? '—'}</Td>
                  <Td className="text-muted">{u.lastLoginAt ? relativeTime(u.lastLoginAt) : 'Never'}</Td>
                  <Td>{u.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="muted">Disabled</Badge>}</Td>
                  <Td>
                    <div className="flex justify-end">
                      <IconButton label={`Edit ${u.name}`} onClick={() => setEdit({ id: u.id, name: u.name, email: u.email, phone: u.phone ?? '', position: u.position ?? '', roleId: u.role.id, password: '', isActive: u.isActive })}><Pencil className="size-4" /></IconButton>
                      {u.id !== user?.id && <IconButton label={`Delete ${u.name}`} onClick={() => setDel(u)}><Trash2 className="size-4" /></IconButton>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit staff account' : 'Add staff account'} size="md" footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" value={edit.name} onChange={(ev) => setEdit({ ...edit, name: ev.target.value })} error={e.name} required />
            <Input label="Email" type="email" value={edit.email} onChange={(ev) => setEdit({ ...edit, email: ev.target.value })} error={e.email} required />
            <Select label="Role" value={edit.roleId} onChange={(ev) => setEdit({ ...edit, roleId: Number(ev.target.value) || '' })} error={e.roleId} required>
              <option value="">Choose…</option>
              {(roles.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
            <Input label="Position" value={edit.position} onChange={(ev) => setEdit({ ...edit, position: ev.target.value })} placeholder="Bartender, Host…" />
            <Input label="Phone" value={edit.phone} onChange={(ev) => setEdit({ ...edit, phone: ev.target.value })} />
            <Input label={edit.id ? 'Reset password' : 'Password'} type="password" autoComplete="new-password" value={edit.password} onChange={(ev) => setEdit({ ...edit, password: ev.target.value })} error={e.password} required={!edit.id} hint={edit.id ? 'Leave blank to keep current. Resetting signs them out everywhere.' : 'At least 10 characters with a letter and a number.'} />
            {edit.id !== user?.id && <Toggle checked={edit.isActive} onChange={(v) => setEdit({ ...edit, isActive: v })} label="Account active" description="Disabled accounts cannot sign in." />}
            {save.isError && !Object.keys(e).length && <p className="text-sm text-danger sm:col-span-2">{errorMessage(save.error)}</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title={`Delete ${del?.name}?`} message="They will lose access immediately. Their past activity stays in the log." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

export function RolesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api.get<Role[]>('/admin/roles') });
  const perms = useQuery({ queryKey: ['admin', 'permissions'], queryFn: () => api.get<Permission[]>('/admin/permissions') });
  const [edit, setEdit] = useState<{ id?: number; name: string; description: string; permissions: string[] } | null>(null);
  const [del, setDel] = useState<Role | null>(null);
  const save = useMutation({
    mutationFn: () => (edit!.id ? api.put(`/admin/roles/${edit!.id}`, edit) : api.post('/admin/roles', edit)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); qc.invalidateQueries({ queryKey: ['auth', 'me'] }); toast('Role saved'); setEdit(null); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/roles/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'roles'] }); toast('Role deleted'); setDel(null); },
    onError: (e) => { toast(errorMessage(e), 'error'); setDel(null); },
  });
  const groups = [...new Set((perms.data ?? []).map((p) => p.group))];
  const e = fieldErrors(save.error);

  return (
    <div>
      <PageTitle title="Roles & permissions" description="Control what each role can see and do. Changes apply on the next request." actions={<Button onClick={() => setEdit({ name: '', description: '', permissions: ['dashboard.view'] })}><Plus className="size-4" /> New role</Button>} />
      {roles.isLoading || perms.isLoading ? <PageLoader /> : roles.isError ? <ErrorState message={errorMessage(roles.error)} /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          {roles.data!.map((r) => (
            <Panel key={r.id} title={<span className="flex items-center gap-2">{r.isSystem ? <Lock className="size-3.5 text-gold" /> : <ShieldCheck className="size-3.5 text-bronze" />}{r.name}</span>} action={
              !r.isSystem && <div className="flex"><IconButton label="Edit role" onClick={() => setEdit({ id: r.id, name: r.name, description: r.description ?? '', permissions: r.permissions })}><Pencil className="size-4" /></IconButton><IconButton label="Delete role" onClick={() => setDel(r)}><Trash2 className="size-4" /></IconButton></div>
            }>
              <p className="text-sm text-muted">{r.description}</p>
              <p className="mt-3 text-xs text-dim">{r.userCount} staff · {r.isSystem ? 'all permissions (locked)' : `${r.permissions.length} permissions`}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {groups.map((g) => {
                  const inGroup = (perms.data ?? []).filter((p) => p.group === g);
                  const has = inGroup.filter((p) => r.permissions.includes(p.key)).length;
                  return has ? <Badge key={g} tone={has === inGroup.length ? 'gold' : 'neutral'}>{g}{has < inGroup.length && ` ${has}/${inGroup.length}`}</Badge> : null;
                })}
              </div>
            </Panel>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Edit role` : 'New role'} size="lg" footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save role</Button></>}>
        {edit && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Role name" value={edit.name} onChange={(ev) => setEdit({ ...edit, name: ev.target.value })} error={e.name} required />
              <Textarea label="Description" value={edit.description} onChange={(ev) => setEdit({ ...edit, description: ev.target.value })} rows={2} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {groups.map((g) => (
                <fieldset key={g} className="rounded-[3px] border border-line p-3">
                  <legend className="px-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">{g}</legend>
                  <div className="space-y-2">
                    {(perms.data ?? []).filter((p) => p.group === g).map((p) => (
                      <label key={p.key} className="flex cursor-pointer items-start gap-2 text-sm text-parchment">
                        <input type="checkbox" className="mt-0.5 accent-[#c9a45c]" checked={edit.permissions.includes(p.key)} onChange={(ev) => setEdit({ ...edit, permissions: ev.target.checked ? [...edit.permissions, p.key] : edit.permissions.filter((k) => k !== p.key) })} />
                        <span>{p.label}<span className="block text-[0.65rem] text-dim">{p.key}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            {save.isError && !Object.keys(e).length && <p className="text-sm text-danger">{errorMessage(save.error)}</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!del} title={`Delete role ${del?.name}?`} message="Roles still assigned to staff can't be deleted." danger confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </div>
  );
}

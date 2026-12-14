import { env } from '../config/env';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { parseId } from '../lib/utils';
import { logActivity } from '../services/activity.service';
import { PERMISSIONS, SUPER_ADMIN_ROLE } from '../constants/permissions';

const userSelect = {
  id: true, name: true, email: true, phone: true, position: true, isActive: true, lastLoginAt: true, createdAt: true,
  role: { select: { id: true, name: true } },
} as const;

async function isSuperRole(roleId: number) {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) throw badRequest('Role not found', { roleId: 'Choose a valid role' });
  return role.isSystem && role.name === SUPER_ADMIN_ROLE;
}

async function activeSuperAdminCount(excludeUserId?: number) {
  return prisma.user.count({
    where: { isActive: true, role: { name: SUPER_ADMIN_ROLE, isSystem: true }, ...(excludeUserId ? { id: { not: excludeUserId } } : {}) },
  });
}

const actorIsSuper = (req: Request) => req.user!.roleName === SUPER_ADMIN_ROLE;

// ───── Users ─────

// ───── Public-demo guards (DEMO_LOGINS=true) ─────
const isDemoUser = (email: string) => env.DEMO_LOGINS && env.demoEmails.includes(email.toLowerCase());
async function isDemoRole(roleId: number) {
  if (!env.DEMO_LOGINS) return false;
  return (await prisma.user.count({ where: { roleId, email: { in: env.demoEmails } } })) > 0;
}
const DEMO_LOCKED = 'Locked in demo mode so every visitor gets the same demo. Create your own account or role to try this.';

export async function listUsers(_req: Request, res: Response) {
  res.json(await prisma.user.findMany({ select: userSelect, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }));
}

export async function createUser(req: Request, res: Response) {
  const { password, ...data } = req.body;
  if ((await isSuperRole(data.roleId)) && !actorIsSuper(req)) throw forbidden('Only a Super Admin can create Super Admin accounts.');
  const user = await prisma.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 12) }, select: userSelect });
  await logActivity(req, { action: 'user.create', entityType: 'user', entityId: user.id, summary: `Created staff account for ${user.name} (${user.role.name})` });
  res.status(201).json(user);
}

export async function updateUser(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const existing = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!existing) throw notFound('User');
  const { password, ...data } = req.body;
  if (isDemoUser(existing.email) && (password || data.isActive === false || (data.email && data.email !== existing.email) || (data.roleId && data.roleId !== existing.roleId)))
    throw forbidden(DEMO_LOCKED);
  const targetIsSuper = existing.role.isSystem && existing.role.name === SUPER_ADMIN_ROLE;
  const becomingSuper = data.roleId ? await isSuperRole(data.roleId) : targetIsSuper;

  if ((targetIsSuper || becomingSuper) && !actorIsSuper(req)) throw forbidden('Only a Super Admin can modify Super Admin accounts.');
  if (id === req.user!.id && data.isActive === false) throw badRequest('You cannot deactivate your own account.');
  if (targetIsSuper && (!becomingSuper || data.isActive === false) && (await activeSuperAdminCount(id)) === 0)
    throw conflict('At least one active Super Admin is required.');

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...data,
      ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
      // Revoke sessions on password reset, deactivation or role change.
      ...(password || data.isActive === false || (data.roleId && data.roleId !== existing.roleId) ? { tokenVersion: { increment: 1 } } : {}),
    },
    select: userSelect,
  });
  await logActivity(req, { action: 'user.update', entityType: 'user', entityId: id, summary: `Updated staff account ${user.name}${password ? ' (password reset)' : ''}` });
  res.json(user);
}

export async function deleteUser(req: Request, res: Response) {
  const id = parseId(req.params.id);
  if (id === req.user!.id) throw badRequest('You cannot delete your own account.');
  const existing = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!existing) throw notFound('User');
  if (isDemoUser(existing.email)) throw forbidden(DEMO_LOCKED);
  const isSuper = existing.role.isSystem && existing.role.name === SUPER_ADMIN_ROLE;
  if (isSuper && !actorIsSuper(req)) throw forbidden('Only a Super Admin can delete Super Admin accounts.');
  if (isSuper && (await activeSuperAdminCount(id)) === 0) throw conflict('At least one active Super Admin is required.');
  await prisma.user.delete({ where: { id } });
  await logActivity(req, { action: 'user.delete', entityType: 'user', entityId: id, summary: `Deleted staff account ${existing.name}` });
  res.status(204).end();
}

// ───── Roles & permissions ─────

export async function listPermissions(_req: Request, res: Response) {
  res.json(PERMISSIONS);
}

export async function listRoles(_req: Request, res: Response) {
  const roles = await prisma.role.findMany({
    orderBy: { id: 'asc' },
    include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
  });
  res.json(
    roles.map(({ permissions, _count, ...r }) => ({
      ...r,
      userCount: _count.users,
      permissions: r.isSystem && r.name === SUPER_ADMIN_ROLE ? PERMISSIONS.map((p) => p.key) : permissions.map((p) => p.permission.key),
    })),
  );
}

async function permissionIds(keys: string[]) {
  const valid = new Set<string>(PERMISSIONS.map((p) => p.key));
  const bad = keys.filter((k) => !valid.has(k));
  if (bad.length) throw badRequest(`Unknown permission(s): ${bad.join(', ')}`);
  const rows = await prisma.permission.findMany({ where: { key: { in: keys } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function createRole(req: Request, res: Response) {
  const ids = await permissionIds(req.body.permissions);
  const role = await prisma.role.create({
    data: { name: req.body.name, description: req.body.description, permissions: { create: ids.map((permissionId) => ({ permissionId })) } },
  });
  await logActivity(req, { action: 'role.create', entityType: 'role', entityId: role.id, summary: `Created role ${role.name}` });
  res.status(201).json(role);
}

export async function updateRole(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) throw notFound('Role');
  if (role.isSystem) throw badRequest('The Super Admin role always has every permission and cannot be edited.');
  if (await isDemoRole(id)) throw forbidden(DEMO_LOCKED);
  const ids = await permissionIds(req.body.permissions);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    return tx.role.update({
      where: { id },
      data: { name: req.body.name, description: req.body.description, permissions: { create: ids.map((permissionId) => ({ permissionId })) } },
    });
  });
  await logActivity(req, { action: 'role.update', entityType: 'role', entityId: id, summary: `Updated role ${updated.name} (${ids.length} permissions)` });
  res.json(updated);
}

export async function deleteRole(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
  if (!role) throw notFound('Role');
  if (role.isSystem) throw badRequest('System roles cannot be deleted.');
  if (await isDemoRole(id)) throw forbidden(DEMO_LOCKED);
  if (role._count.users) throw conflict(`${role._count.users} staff member(s) still have this role. Reassign them first.`);
  await prisma.role.delete({ where: { id } });
  await logActivity(req, { action: 'role.delete', entityType: 'role', entityId: id, summary: `Deleted role ${role.name}` });
  res.status(204).end();
}

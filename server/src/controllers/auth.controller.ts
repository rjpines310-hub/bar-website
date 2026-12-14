import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { badRequest, forbidden, notFound, unauthorized } from '../lib/errors';
import { env } from '../config/env';
import { clearAuthCookie, loadAuthUser, setAuthCookie, signToken } from '../middleware/auth';
import { logActivity } from '../services/activity.service';

// Constant-time-ish dummy hash so unknown emails take as long as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export async function login(req: Request, res: Response) {
  const { email, password } = req.body as { email: string; password: string };
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) {
    await logActivity(req, { action: 'auth.failed', entityType: 'user', summary: `Failed sign-in for ${email}` });
    throw unauthorized('Invalid email or password.');
  }
  await startSession(req, res, user);
}

async function startSession(req: Request, res: Response, user: { id: number; name: string; tokenVersion: number }, via = '') {
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  setAuthCookie(res, signToken(user.id, user.tokenVersion));
  const authUser = await loadAuthUser(user.id);
  req.user = authUser ?? undefined;
  await logActivity(req, { action: 'auth.login', entityType: 'user', entityId: user.id, summary: `${user.name} signed in${via}` });
  res.json({ user: authUser });
}

/** Lists the one-click demo accounts (only when DEMO_LOGINS=true). */
export async function demoAccounts(_req: Request, res: Response) {
  if (!env.DEMO_LOGINS) return res.json({ enabled: false, accounts: [] });
  const users = await prisma.user.findMany({
    where: { email: { in: env.demoEmails }, isActive: true },
    select: { email: true, name: true, position: true, role: { select: { name: true, description: true } } },
  });
  users.sort((a, b) => env.demoEmails.indexOf(a.email) - env.demoEmails.indexOf(b.email));
  return res.json({
    enabled: true,
    accounts: users.map((u) => ({ email: u.email, name: u.name, position: u.position, role: u.role.name, roleDescription: u.role.description })),
  });
}

/** Signs in as a demo account without a password (only when DEMO_LOGINS=true). */
export async function demoLogin(req: Request, res: Response) {
  if (!env.DEMO_LOGINS) throw notFound('Demo sign-in');
  const email = String((req.body as { email?: unknown }).email ?? '').trim().toLowerCase();
  if (!env.demoEmails.includes(email)) throw forbidden('That is not a demo account.');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw unauthorized('This demo account is unavailable. Run the seed to restore it.');
  await startSession(req, res, user, ' (demo)');
}

export async function logout(_req: Request, res: Response) {
  clearAuthCookie(res);
  res.json({ ok: true });
}

export async function me(req: Request, res: Response) {
  res.json({ user: req.user });
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (env.DEMO_LOGINS && env.demoEmails.includes(user.email)) throw forbidden("Demo accounts can't change their password.");
  if (!(await bcrypt.compare(currentPassword, user.passwordHash)))
    throw badRequest('Current password is incorrect.', { currentPassword: 'Incorrect password' });
  // Bumping tokenVersion invalidates every other session.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), tokenVersion: { increment: 1 } },
  });
  setAuthCookie(res, signToken(updated.id, updated.tokenVersion));
  await logActivity(req, { action: 'auth.password', entityType: 'user', entityId: user.id, summary: `${user.name} changed their password` });
  res.json({ ok: true });
}

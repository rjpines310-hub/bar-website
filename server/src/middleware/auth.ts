import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { forbidden, unauthorized } from '../lib/errors';
import { PERMISSIONS, SUPER_ADMIN_ROLE, type PermissionKey } from '../constants/permissions';

export const AUTH_COOKIE = 'gh_session';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  roleId: number;
  roleName: string;
  permissions: PermissionKey[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface TokenPayload {
  sub: number;
  v: number;
}

export function signToken(userId: number, tokenVersion: number): string {
  return jwt.sign({ sub: userId, v: tokenVersion }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function setAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'strict',
    path: '/api',
    maxAge: 1000 * 60 * 60 * 12,
  });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', path: '/api' });
}

export async function loadAuthUser(userId: number, tokenVersion?: number): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
  if (!user || !user.isActive) return null;
  if (tokenVersion !== undefined && user.tokenVersion !== tokenVersion) return null;
  const isSuper = user.role.isSystem && user.role.name === SUPER_ADMIN_ROLE;
  const permissions = isSuper
    ? PERMISSIONS.map((p) => p.key)
    : (user.role.permissions.map((rp) => rp.permission.key) as PermissionKey[]);
  return { id: user.id, name: user.name, email: user.email, roleId: user.roleId, roleName: user.role.name, permissions };
}

/** Requires a valid session cookie (or Bearer token) and loads the user with fresh permissions. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = req.cookies?.[AUTH_COOKIE] ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
  if (!token) return next(unauthorized());
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as unknown as TokenPayload;
    const user = await loadAuthUser(Number(payload.sub), payload.v);
    if (!user) return next(unauthorized('Session expired. Please sign in again.'));
    req.user = user;
    next();
  } catch {
    next(unauthorized('Session expired. Please sign in again.'));
  }
}

/** Passes when the user holds ANY of the listed permissions. */
export function requirePermission(...keys: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (keys.some((k) => req.user!.permissions.includes(k))) return next();
    next(forbidden());
  };
}

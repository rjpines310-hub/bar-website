import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { AppError, unauthorized } from '../lib/errors';
import { env } from '../config/env';

/** Authenticates POS webhooks with a shared key (header: x-api-key). Disabled until POS_API_KEY is set. */
export function posAuth(req: Request, _res: Response, next: NextFunction) {
  if (!env.POS_API_KEY) return next(new AppError(503, 'POS integration is not configured (set POS_API_KEY).', 'POS_DISABLED'));
  const key = req.header('x-api-key') ?? '';
  const a = Buffer.from(key);
  const b = Buffer.from(env.POS_API_KEY);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return next(unauthorized('Invalid API key'));
  next();
}

/**
 * Idempotent sale ingestion. Re-sending the same externalId returns the existing sale.
 * Items are matched to menu items by id when supplied, else by exact name.
 */
export async function ingestSale(req: Request, res: Response) {
  const body = req.body as {
    externalId: string; paidAt: Date; guests?: number; discount: number;
    items: { menuItemId?: number; name: string; quantity: number; unitPrice: number }[];
  };
  const existing = await prisma.sale.findUnique({ where: { externalId: body.externalId } });
  if (existing) return res.status(200).json({ id: existing.id, duplicate: true });

  const names = body.items.filter((i) => !i.menuItemId).map((i) => i.name);
  const matches = names.length ? await prisma.menuItem.findMany({ where: { name: { in: names } }, select: { id: true, name: true } }) : [];
  const byName = new Map(matches.map((m) => [m.name, m.id]));
  const lines = body.items.map((i) => ({
    menuItemId: i.menuItemId ?? byName.get(i.name) ?? null,
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    lineTotal: +(i.quantity * i.unitPrice).toFixed(2),
  }));
  const subtotal = +lines.reduce((s, l) => s + l.lineTotal, 0).toFixed(2);
  const sale = await prisma.sale.create({
    data: {
      externalId: body.externalId,
      paidAt: body.paidAt,
      guests: body.guests,
      subtotal,
      discount: body.discount,
      total: Math.max(0, +(subtotal - body.discount).toFixed(2)),
      items: { create: lines },
    },
  });
  return res.status(201).json({ id: sale.id, duplicate: false });
}

import type { Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { parseId, str } from '../lib/utils';
import { dateOnly, todayLocal } from '../lib/time';
import { logActivity } from '../services/activity.service';
import { removeImage } from '../services/storage.service';

const include = {
  categories: { select: { category: { select: { id: true, name: true } } } },
  items: { select: { menuItem: { select: { id: true, name: true } } } },
} satisfies Prisma.PromotionInclude;

type WithRels = Prisma.PromotionGetPayload<{ include: typeof include }>;

function shape(p: WithRels) {
  const today = todayLocal();
  const start = p.startDate.toISOString().slice(0, 10);
  const end = p.endDate.toISOString().slice(0, 10);
  const state = !p.isActive ? 'inactive' : today < start ? 'scheduled' : today > end ? 'expired' : 'running';
  return {
    ...p,
    startDate: start,
    endDate: end,
    state,
    categories: p.categories.map((c) => c.category),
    items: p.items.map((i) => i.menuItem),
  };
}

export async function list(req: Request, res: Response) {
  const q = str(req.query.q);
  const rows = await prisma.promotion.findMany({
    where: q ? { title: { contains: q, mode: 'insensitive' } } : {},
    include,
    orderBy: [{ isActive: 'desc' }, { startDate: 'desc' }],
  });
  const shaped = rows.map(shape);
  const state = str(req.query.state);
  res.json(state ? shaped.filter((p) => p.state === state) : shaped);
}

function toData(body: Record<string, unknown>) {
  const { categoryIds, itemIds, startDate, endDate, appliesToAll, ...rest } = body as {
    categoryIds: number[]; itemIds: number[]; startDate: string; endDate: string; appliesToAll: boolean;
  };
  return {
    data: { ...rest, appliesToAll, startDate: dateOnly(startDate), endDate: dateOnly(endDate) },
    categoryIds: appliesToAll ? [] : categoryIds,
    itemIds: appliesToAll ? [] : itemIds,
  };
}

export async function create(req: Request, res: Response) {
  const { data, categoryIds, itemIds } = toData(req.body);
  const p = await prisma.promotion.create({
    data: {
      ...(data as Prisma.PromotionCreateInput),
      categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
      items: { create: itemIds.map((menuItemId) => ({ menuItemId })) },
    },
    include,
  });
  await logActivity(req, { action: 'promotion.create', entityType: 'promotion', entityId: p.id, summary: `Created promotion ${p.title}` });
  res.status(201).json(shape(p));
}

export async function update(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const existing = await prisma.promotion.findUnique({ where: { id } });
  if (!existing) throw notFound('Promotion');
  const { data, categoryIds, itemIds } = toData(req.body);
  const p = await prisma.$transaction(async (tx) => {
    await tx.promotionCategory.deleteMany({ where: { promotionId: id } });
    await tx.promotionItem.deleteMany({ where: { promotionId: id } });
    return tx.promotion.update({
      where: { id },
      data: {
        ...(data as Prisma.PromotionUpdateInput),
        categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
        items: { create: itemIds.map((menuItemId) => ({ menuItemId })) },
      },
      include,
    });
  });
  if (existing.imagePublicId && existing.imagePublicId !== p.imagePublicId) void removeImage(existing.imagePublicId);
  await logActivity(req, { action: 'promotion.update', entityType: 'promotion', entityId: id, summary: `Updated promotion ${p.title}` });
  res.json(shape(p));
}

export async function toggle(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const p = await prisma.promotion.update({ where: { id }, data: { isActive: Boolean(req.body?.isActive) }, include });
  await logActivity(req, { action: 'promotion.update', entityType: 'promotion', entityId: id, summary: `${p.isActive ? 'Activated' : 'Deactivated'} promotion ${p.title}` });
  res.json(shape(p));
}

export async function remove(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const p = await prisma.promotion.delete({ where: { id } });
  void removeImage(p.imagePublicId);
  await logActivity(req, { action: 'promotion.delete', entityType: 'promotion', entityId: id, summary: `Deleted promotion ${p.title}` });
  res.status(204).end();
}

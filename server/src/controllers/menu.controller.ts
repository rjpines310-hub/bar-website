import type { Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { conflict, notFound } from '../lib/errors';
import { pageParams, paged, parseId, str, uniqueSlug } from '../lib/utils';
import { logActivity } from '../services/activity.service';
import { removeImage } from '../services/storage.service';

// ───── Categories ─────

export async function listCategories(_req: Request, res: Response) {
  const cats = await prisma.menuCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { items: true } } },
  });
  res.json(cats.map(({ _count, ...c }) => ({ ...c, itemCount: _count.items })));
}

export async function createCategory(req: Request, res: Response) {
  const slug = await uniqueSlug(req.body.name, async (s) => !!(await prisma.menuCategory.findUnique({ where: { slug: s } })));
  const cat = await prisma.menuCategory.create({ data: { ...req.body, slug } });
  await logActivity(req, { action: 'category.create', entityType: 'menu_category', entityId: cat.id, summary: `Created category ${cat.name}` });
  res.status(201).json(cat);
}

export async function updateCategory(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const existing = await prisma.menuCategory.findUnique({ where: { id } });
  if (!existing) throw notFound('Category');
  const slug =
    existing.name === req.body.name
      ? existing.slug
      : await uniqueSlug(req.body.name, async (s) => !!(await prisma.menuCategory.findFirst({ where: { slug: s, id: { not: id } } })));
  const cat = await prisma.menuCategory.update({ where: { id }, data: { ...req.body, slug } });
  await logActivity(req, { action: 'category.update', entityType: 'menu_category', entityId: id, summary: `Updated category ${cat.name}` });
  res.json(cat);
}

export async function deleteCategory(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const count = await prisma.menuItem.count({ where: { categoryId: id } });
  if (count) throw conflict(`This category still contains ${count} item(s). Move or delete them first.`);
  const cat = await prisma.menuCategory.delete({ where: { id } });
  await logActivity(req, { action: 'category.delete', entityType: 'menu_category', entityId: id, summary: `Deleted category ${cat.name}` });
  res.status(204).end();
}

// ───── Items ─────

export async function listItems(req: Request, res: Response) {
  const p = pageParams(req.query, 25);
  const q = str(req.query.q);
  const categoryId = Number(req.query.categoryId) || undefined;
  const availability = str(req.query.availability);
  const where: Prisma.MenuItemWhereInput = {
    ...(categoryId ? { categoryId } : {}),
    ...(availability === 'available' ? { isAvailable: true } : availability === 'unavailable' ? { isAvailable: false } : {}),
    ...(req.query.featured === 'true' ? { isFeatured: true } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const sortMap: Record<string, Prisma.MenuItemOrderByWithRelationInput> = {
    name: { name: 'asc' }, price: { price: 'asc' }, '-price': { price: 'desc' }, updated: { updatedAt: 'desc' }, views: { viewCount: 'desc' },
  };
  const orderBy = sortMap[String(req.query.sort)] ?? [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }];
  const [items, total] = await Promise.all([
    prisma.menuItem.findMany({ where, skip: p.skip, take: p.take, orderBy, include: { category: { select: { id: true, name: true } } } }),
    prisma.menuItem.count({ where }),
  ]);
  res.json(paged(items, total, p));
}

export async function getItem(req: Request, res: Response) {
  const item = await prisma.menuItem.findUnique({ where: { id: parseId(req.params.id) }, include: { category: true } });
  if (!item) throw notFound('Menu item');
  res.json(item);
}

export async function createItem(req: Request, res: Response) {
  const slug = await uniqueSlug(req.body.name, async (s) => !!(await prisma.menuItem.findUnique({ where: { slug: s } })));
  const item = await prisma.menuItem.create({ data: { ...req.body, slug } });
  await logActivity(req, { action: 'menu.create', entityType: 'menu_item', entityId: item.id, summary: `Added ${item.name} to the menu` });
  res.status(201).json(item);
}

export async function updateItem(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const existing = await prisma.menuItem.findUnique({ where: { id } });
  if (!existing) throw notFound('Menu item');
  const slug =
    existing.name === req.body.name
      ? existing.slug
      : await uniqueSlug(req.body.name, async (s) => !!(await prisma.menuItem.findFirst({ where: { slug: s, id: { not: id } } })));
  const item = await prisma.menuItem.update({ where: { id }, data: { ...req.body, slug } });
  if (existing.imagePublicId && existing.imagePublicId !== item.imagePublicId) void removeImage(existing.imagePublicId);
  await logActivity(req, { action: 'menu.update', entityType: 'menu_item', entityId: id, summary: `Updated ${item.name}` });
  res.json(item);
}

/** Quick toggles (availability / featured / bestseller) used from the list view. */
export async function patchItem(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const item = await prisma.menuItem.update({ where: { id }, data: req.body });
  const changes = Object.entries(req.body).map(([k, v]) => `${k}=${v}`).join(', ');
  await logActivity(req, { action: 'menu.update', entityType: 'menu_item', entityId: id, summary: `${item.name}: ${changes}` });
  res.json(item);
}

export async function deleteItem(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const item = await prisma.menuItem.delete({ where: { id } });
  void removeImage(item.imagePublicId);
  await logActivity(req, { action: 'menu.delete', entityType: 'menu_item', entityId: id, summary: `Removed ${item.name} from the menu` });
  res.status(204).end();
}

import type { Request, Response } from 'express';
import { Prisma, type InventoryCategory, type InventoryTxType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { pageParams, paged, parseId, str } from '../lib/utils';
import { logActivity } from '../services/activity.service';
import { adjustStock, lowStockItems } from '../services/inventory.service';

export async function list(req: Request, res: Response) {
  const p = pageParams(req.query, 25);
  const q = str(req.query.q);
  const category = str(req.query.category)?.toUpperCase() as InventoryCategory | undefined;
  const stock = str(req.query.stock); // low | ok
  const baseWhere: Prisma.InventoryItemWhereInput = {
    ...(category ? { category } : {}),
    ...(req.query.includeInactive === 'true' ? {} : { isActive: true }),
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { sku: { contains: q, mode: 'insensitive' } }, { supplier: { contains: q, mode: 'insensitive' } }] } : {}),
  };

  let idFilter: number[] | undefined;
  if (stock === 'low' || stock === 'ok') {
    const low = new Set((await lowStockItems()).map((i) => i.id));
    const all = await prisma.inventoryItem.findMany({ where: baseWhere, select: { id: true } });
    idFilter = all.map((i) => i.id).filter((id) => (stock === 'low' ? low.has(id) : !low.has(id)));
  }
  const where: Prisma.InventoryItemWhereInput = { ...baseWhere, ...(idFilter ? { id: { in: idFilter } } : {}) };

  const [rows, total, lowAll] = await Promise.all([
    prisma.inventoryItem.findMany({ where, skip: p.skip, take: p.take, orderBy: [{ category: 'asc' }, { name: 'asc' }] }),
    prisma.inventoryItem.count({ where }),
    lowStockItems(),
  ]);
  const valuation = await prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`
    SELECT SUM(quantity * COALESCE(cost_per_unit, 0)) AS total FROM inventory_items WHERE is_active = true`;
  res.json({
    ...paged(rows.map((r) => ({ ...r, isLow: new Prisma.Decimal(r.quantity).lte(r.minLevel) })), total, p),
    summary: { lowStockCount: lowAll.length, stockValue: Number(valuation[0]?.total ?? 0) },
  });
}

export async function lowStock(_req: Request, res: Response) {
  const rows = await lowStockItems();
  res.json(rows.map((r) => ({ ...r, quantity: Number(r.quantity), minLevel: Number(r.min_level) })));
}

export async function get(req: Request, res: Response) {
  const item = await prisma.inventoryItem.findUnique({ where: { id: parseId(req.params.id) } });
  if (!item) throw notFound('Inventory item');
  res.json(item);
}

export async function create(req: Request, res: Response) {
  const { quantity, ...data } = req.body;
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.inventoryItem.create({ data: { ...data, quantity } });
    if (quantity > 0) {
      await tx.inventoryTransaction.create({
        data: { inventoryItemId: created.id, type: 'RESTOCK', quantityChange: quantity, quantityAfter: quantity, reason: 'Opening stock', userId: req.user!.id },
      });
    }
    return created;
  });
  await logActivity(req, { action: 'inventory.create', entityType: 'inventory', entityId: item.id, summary: `Added stock item ${item.name}` });
  res.status(201).json(item);
}

export async function update(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const item = await prisma.inventoryItem.update({ where: { id }, data: req.body });
  await logActivity(req, { action: 'inventory.update', entityType: 'inventory', entityId: id, summary: `Updated stock item ${item.name}` });
  res.json(item);
}

export async function remove(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const item = await prisma.inventoryItem.delete({ where: { id } });
  await logActivity(req, { action: 'inventory.delete', entityType: 'inventory', entityId: id, summary: `Deleted stock item ${item.name}` });
  res.status(204).end();
}

export async function adjust(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const { item, transaction } = await adjustStock(id, req.body, req.user!.id);
  const sign = Number(transaction.quantityChange) > 0 ? '+' : '';
  await logActivity(req, {
    action: 'inventory.adjust',
    entityType: 'inventory',
    entityId: id,
    summary: `${transaction.type.charAt(0)}${transaction.type.slice(1).toLowerCase()} ${item.name}: ${sign}${transaction.quantityChange} ${item.unit} (now ${item.quantity})`,
  });
  res.json({ item, transaction });
}

export async function transactions(req: Request, res: Response) {
  const p = pageParams(req.query, 25);
  const type = str(req.query.type)?.toUpperCase() as InventoryTxType | undefined;
  const where: Prisma.InventoryTransactionWhereInput = {
    ...(req.query.itemId ? { inventoryItemId: Number(req.query.itemId) } : {}),
    ...(type ? { type } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.inventoryTransaction.findMany({
      where,
      skip: p.skip,
      take: p.take,
      orderBy: { createdAt: 'desc' },
      include: { item: { select: { id: true, name: true, unit: true, sku: true } }, user: { select: { name: true } } },
    }),
    prisma.inventoryTransaction.count({ where }),
  ]);
  res.json(paged(rows, total, p));
}

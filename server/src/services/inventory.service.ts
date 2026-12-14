import { Prisma, type InventoryTxType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';

export interface AdjustInput {
  type: InventoryTxType;
  /** For RESTOCK/RETURN/USAGE/WASTE: a positive amount. For ADJUSTMENT: the counted on-hand quantity. */
  quantity: number;
  reason?: string;
}

/**
 * Records a stock movement atomically. The item row is locked (SELECT … FOR UPDATE)
 * so concurrent movements can't produce a lost update or negative stock.
 */
export async function adjustStock(itemId: number, input: AdjustInput, userId: number | null) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
      SELECT quantity FROM inventory_items WHERE id = ${itemId} FOR UPDATE`;
    if (!rows.length) throw notFound('Inventory item');
    const current = new Prisma.Decimal(rows[0].quantity);
    const amount = new Prisma.Decimal(input.quantity);

    let change: Prisma.Decimal;
    switch (input.type) {
      case 'RESTOCK':
      case 'RETURN':
        change = amount;
        break;
      case 'USAGE':
      case 'WASTE':
        change = amount.negated();
        break;
      case 'ADJUSTMENT':
        change = amount.minus(current);
        break;
    }
    const after = current.plus(change);
    if (after.isNegative()) throw badRequest(`Not enough stock: only ${current.toString()} on hand.`, { quantity: 'Exceeds stock on hand' });
    if (change.isZero()) throw badRequest('This movement would not change the stock level.', { quantity: 'No change' });

    const item = await tx.inventoryItem.update({ where: { id: itemId }, data: { quantity: after } });
    const transaction = await tx.inventoryTransaction.create({
      data: { inventoryItemId: itemId, type: input.type, quantityChange: change, quantityAfter: after, reason: input.reason || null, userId },
    });
    return { item, transaction };
  });
}

/** Items at or below their minimum level. */
export async function lowStockItems() {
  return prisma.$queryRaw<{ id: number; name: string; sku: string; unit: string; quantity: Prisma.Decimal; min_level: Prisma.Decimal; category: string }[]>`
    SELECT id, name, sku, unit, quantity, min_level, category
    FROM inventory_items
    WHERE is_active = true AND quantity <= min_level
    ORDER BY (quantity / NULLIF(min_level, 0)) ASC NULLS LAST, name ASC`;
}

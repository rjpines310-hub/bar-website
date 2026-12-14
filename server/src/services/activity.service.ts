import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { clientIp } from '../lib/utils';

interface LogInput {
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  meta?: Prisma.InputJsonValue;
}

/** Records an audit entry. Failures are logged but never break the request. */
export async function logActivity(req: Request | null, input: LogInput) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: req?.user?.id ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId != null ? String(input.entityId) : null,
        summary: input.summary.slice(0, 255),
        meta: input.meta,
        ip: req ? clientIp(req) : null,
      },
    });
  } catch (err) {
    console.error('[activity] failed to log', err);
  }
}

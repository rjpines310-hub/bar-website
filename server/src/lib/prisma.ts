import { Prisma, PrismaClient } from '@prisma/client';
import { env } from '../config/env';

// Serialise Decimal columns (prices, quantities) as JSON numbers rather than strings.
(Prisma.Decimal.prototype as unknown as { toJSON: () => number }).toJSON = function (this: Prisma.Decimal) {
  return this.toNumber();
};

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Serverless Postgres (e.g. Neon) may need a moment to wake from idle — allow a longer connect timeout. */
function datasourceUrl() {
  const url = env.DATABASE_URL;
  if (!env.isServerless || /[?&]connect_timeout=/.test(url)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'connect_timeout=15';
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ datasourceUrl: datasourceUrl(), log: env.isProd ? ['error'] : ['warn', 'error'] });

if (!env.isProd) globalForPrisma.prisma = prisma;

import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { AppError } from '../lib/errors';
import { env } from '../config/env';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } });
  }

  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? `File is too large (max ${env.MAX_UPLOAD_MB}MB).` : err.message;
    return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = (err.meta?.target as string[] | undefined)?.join(', ') ?? 'field';
      return res.status(409).json({ error: { code: 'CONFLICT', message: `A record with this ${target} already exists.` } });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found.' } });
    }
    if (err.code === 'P2003') {
      return res
        .status(409)
        .json({ error: { code: 'IN_USE', message: 'This record is referenced by other data and cannot be removed.' } });
    }
  }

  // Raw SQL / exclusion-constraint violations (double booking).
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('reservations_no_table_overlap')) {
    return res
      .status(409)
      .json({ error: { code: 'TABLE_UNAVAILABLE', message: 'That table is already booked for an overlapping time.' } });
  }

  if (err instanceof SyntaxError && 'body' in (err as object)) {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body.' } });
  }

  // eslint-disable-next-line no-console
  console.error(`[${req.method} ${req.originalUrl}]`, err);
  return res.status(500).json({
    error: { code: 'INTERNAL', message: env.isProd ? 'Something went wrong. Please try again.' : msg },
  });
}

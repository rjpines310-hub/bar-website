import type { Request, Response } from 'express';
import type { InquiryStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { pageParams, paged, parseId, str, uniqueSlug } from '../lib/utils';
import { logActivity } from '../services/activity.service';
import { removeImage } from '../services/storage.service';

export async function list(req: Request, res: Response) {
  const p = pageParams(req.query, 20);
  const q = str(req.query.q);
  const when = str(req.query.when);
  const now = new Date();
  const where: Prisma.EventWhereInput = {
    ...(when === 'upcoming' ? { endAt: { gte: now } } : when === 'past' ? { endAt: { lt: now } } : {}),
    ...(req.query.published === 'true' ? { isPublished: true } : req.query.published === 'false' ? { isPublished: false } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { performer: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.event.findMany({
      where,
      skip: p.skip,
      take: p.take,
      orderBy: { startAt: when === 'past' ? 'desc' : 'asc' },
      include: { _count: { select: { inquiries: true } } },
    }),
    prisma.event.count({ where }),
  ]);
  res.json(paged(rows.map(({ _count, ...e }) => ({ ...e, inquiryCount: _count.inquiries })), total, p));
}

export async function get(req: Request, res: Response) {
  const e = await prisma.event.findUnique({ where: { id: parseId(req.params.id) } });
  if (!e) throw notFound('Event');
  res.json(e);
}

export async function create(req: Request, res: Response) {
  const slug = await uniqueSlug(`${req.body.title}-${new Date(req.body.startAt).toISOString().slice(0, 10)}`, async (s) => !!(await prisma.event.findUnique({ where: { slug: s } })));
  const e = await prisma.event.create({ data: { ...req.body, slug } });
  await logActivity(req, { action: 'event.create', entityType: 'event', entityId: e.id, summary: `Created event ${e.title}` });
  res.status(201).json(e);
}

export async function update(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const existing = await prisma.event.findUnique({ where: { id } });
  if (!existing) throw notFound('Event');
  const e = await prisma.event.update({ where: { id }, data: req.body });
  if (existing.posterPublicId && existing.posterPublicId !== e.posterPublicId) void removeImage(existing.posterPublicId);
  const what = existing.isPublished !== e.isPublished ? (e.isPublished ? 'Published' : 'Unpublished') : 'Updated';
  await logActivity(req, { action: 'event.update', entityType: 'event', entityId: id, summary: `${what} event ${e.title}` });
  res.json(e);
}

export async function setPublished(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const e = await prisma.event.update({ where: { id }, data: { isPublished: Boolean(req.body?.isPublished) } });
  await logActivity(req, { action: 'event.update', entityType: 'event', entityId: id, summary: `${e.isPublished ? 'Published' : 'Unpublished'} event ${e.title}` });
  res.json(e);
}

export async function remove(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const e = await prisma.event.delete({ where: { id } });
  void removeImage(e.posterPublicId);
  await logActivity(req, { action: 'event.delete', entityType: 'event', entityId: id, summary: `Deleted event ${e.title}` });
  res.status(204).end();
}

// ───── Inquiries ─────

export async function listInquiries(req: Request, res: Response) {
  const p = pageParams(req.query, 20);
  const status = str(req.query.status)?.toUpperCase();
  const where: Prisma.EventInquiryWhereInput = {
    ...(status && ['NEW', 'CONTACTED', 'CONFIRMED', 'CLOSED'].includes(status) ? { status: status as InquiryStatus } : {}),
    ...(req.query.eventId ? { eventId: Number(req.query.eventId) } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.eventInquiry.findMany({ where, skip: p.skip, take: p.take, orderBy: { createdAt: 'desc' }, include: { event: { select: { id: true, title: true, startAt: true } } } }),
    prisma.eventInquiry.count({ where }),
  ]);
  res.json(paged(rows, total, p));
}

export async function updateInquiry(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const i = await prisma.eventInquiry.update({ where: { id }, data: { status: req.body.status }, include: { event: { select: { title: true } } } });
  await logActivity(req, { action: 'inquiry.update', entityType: 'event', entityId: i.eventId, summary: `Inquiry from ${i.name} (${i.event.title}) → ${i.status}` });
  res.json(i);
}

export async function deleteInquiry(req: Request, res: Response) {
  await prisma.eventInquiry.delete({ where: { id: parseId(req.params.id) } });
  res.status(204).end();
}

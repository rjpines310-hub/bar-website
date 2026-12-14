import type { Request, Response } from 'express';
import type { MessageStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import { pageParams, paged, parseId, str } from '../lib/utils';
import { parse } from '../middleware/validate';
import { logActivity } from '../services/activity.service';
import { getAllSettings, saveSetting, settingSchemas, SETTING_KEYS, type SettingKey } from '../services/settings.service';
import { removeImage, storeImage } from '../services/storage.service';

// ───── Settings ─────

export async function getSettings(_req: Request, res: Response) {
  res.json(await getAllSettings());
}

export async function updateSetting(req: Request, res: Response) {
  const key = String(req.params.key) as SettingKey;
  if (!SETTING_KEYS.includes(key)) throw notFound('Setting');
  const value = parse(settingSchemas[key], req.body);
  if (key === 'hours') {
    const days = new Set((value as { days: { day: number }[] }).days.map((d) => d.day));
    if (days.size !== 7) throw badRequest('Provide hours for each day of the week.');
  }
  await saveSetting(key, value as never);
  await logActivity(req, { action: 'settings.update', entityType: 'settings', entityId: key, summary: `Updated website ${key} settings` });
  res.json(value);
}

// ───── Uploads ─────

export async function upload(req: Request, res: Response) {
  if (!req.file) throw badRequest('Choose an image to upload.');
  const folder = str(req.body?.folder) ?? 'misc';
  const stored = await storeImage(req.file.buffer, folder);
  await logActivity(req, { action: 'upload.create', entityType: 'upload', entityId: stored.publicId.slice(0, 40), summary: `Uploaded image to ${folder}` });
  res.status(201).json(stored);
}

// ───── Gallery ─────

export async function listGallery(req: Request, res: Response) {
  const category = str(req.query.category)?.toUpperCase();
  res.json(
    await prisma.galleryImage.findMany({
      where: category ? { category: category as never } : {},
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    }),
  );
}

export async function createGallery(req: Request, res: Response) {
  const img = await prisma.galleryImage.create({ data: req.body });
  await logActivity(req, { action: 'gallery.create', entityType: 'gallery', entityId: img.id, summary: `Added gallery image "${img.title}"` });
  res.status(201).json(img);
}

export async function updateGallery(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const before = await prisma.galleryImage.findUnique({ where: { id } });
  if (!before) throw notFound('Image');
  const img = await prisma.galleryImage.update({ where: { id }, data: req.body });
  if (before.publicId && before.publicId !== img.publicId) void removeImage(before.publicId);
  await logActivity(req, { action: 'gallery.update', entityType: 'gallery', entityId: id, summary: `Updated gallery image "${img.title}"` });
  res.json(img);
}

export async function deleteGallery(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const img = await prisma.galleryImage.delete({ where: { id } });
  void removeImage(img.publicId);
  await logActivity(req, { action: 'gallery.delete', entityType: 'gallery', entityId: id, summary: `Removed gallery image "${img.title}"` });
  res.status(204).end();
}

// ───── Contact messages ─────

export async function listMessages(req: Request, res: Response) {
  const p = pageParams(req.query, 20);
  const status = str(req.query.status)?.toUpperCase();
  const q = str(req.query.q);
  const where: Prisma.ContactMessageWhereInput = {
    ...(status && ['NEW', 'READ', 'ARCHIVED'].includes(status) ? { status: status as MessageStatus } : { status: { not: 'ARCHIVED' } }),
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { subject: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const [rows, total, unread] = await Promise.all([
    prisma.contactMessage.findMany({ where, skip: p.skip, take: p.take, orderBy: { createdAt: 'desc' } }),
    prisma.contactMessage.count({ where }),
    prisma.contactMessage.count({ where: { status: 'NEW' } }),
  ]);
  res.json({ ...paged(rows, total, p), unread });
}

export async function updateMessage(req: Request, res: Response) {
  const m = await prisma.contactMessage.update({ where: { id: parseId(req.params.id) }, data: { status: req.body.status } });
  res.json(m);
}

export async function deleteMessage(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const m = await prisma.contactMessage.delete({ where: { id } });
  await logActivity(req, { action: 'message.delete', entityType: 'message', entityId: id, summary: `Deleted message from ${m.name}` });
  res.status(204).end();
}

// ───── Activity ─────

export async function activity(req: Request, res: Response) {
  const p = pageParams(req.query, 30);
  const entityType = str(req.query.entityType);
  const userId = Number(req.query.userId) || undefined;
  const where: Prisma.ActivityLogWhereInput = { ...(entityType ? { entityType } : {}), ...(userId ? { userId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({ where, skip: p.skip, take: p.take, orderBy: { createdAt: 'desc' }, include: { user: { select: { id: true, name: true } } } }),
    prisma.activityLog.count({ where }),
  ]);
  res.json(paged(rows, total, p));
}

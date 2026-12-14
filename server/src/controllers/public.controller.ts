import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { notFound } from '../lib/errors';
import { parse } from '../middleware/validate';
import { availabilityQuery } from '../validators/schemas';
import { getAllSettings } from '../services/settings.service';
import * as reservations from '../services/reservation.service';
import { logActivity } from '../services/activity.service';
import { sendMail } from '../services/mail.service';
import { env } from '../config/env';
import { dateOnly, todayLocal } from '../lib/time';
import { str } from '../lib/utils';

export async function settings(_req: Request, res: Response) {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await getAllSettings());
}

// ───── Menu ─────

export async function menuCategories(_req: Request, res: Response) {
  const categories = await prisma.menuCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, description: true, _count: { select: { items: true } } },
  });
  res.json(categories.map(({ _count, ...c }) => ({ ...c, itemCount: _count.items })));
}

const publicItemSelect = {
  id: true, name: true, slug: true, description: true, ingredients: true, price: true, abv: true, volumeMl: true,
  imageUrl: true, isAvailable: true, isFeatured: true, isBestseller: true, tags: true,
  category: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.MenuItemSelect;

export async function menuItems(req: Request, res: Response) {
  const q = str(req.query.q);
  const category = str(req.query.category);
  const featured = req.query.featured === 'true';
  const bestseller = req.query.bestseller === 'true';
  const where: Prisma.MenuItemWhereInput = {
    category: { isActive: true, ...(category ? { slug: category } : {}) },
    ...(featured ? { isFeatured: true } : {}),
    ...(bestseller ? { isBestseller: true } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
            { ingredients: { hasSome: [q, q.toLowerCase(), q.charAt(0).toUpperCase() + q.slice(1).toLowerCase()] } },
            { tags: { has: q.toLowerCase() } },
          ],
        }
      : {}),
  };
  const items = await prisma.menuItem.findMany({
    where,
    select: publicItemSelect,
    orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
    take: featured || bestseller ? 12 : undefined,
  });
  res.json(items);
}

export async function menuItem(req: Request, res: Response) {
  const item = await prisma.menuItem.findFirst({
    where: { slug: String(req.params.slug), category: { isActive: true } },
    select: publicItemSelect,
  });
  if (!item) throw notFound('Menu item');
  // Popularity signal for reports (fire-and-forget).
  void prisma.menuItem.update({ where: { id: item.id }, data: { viewCount: { increment: 1 } } }).catch(() => undefined);
  const related = await prisma.menuItem.findMany({
    where: { categoryId: item.category.id, id: { not: item.id }, isAvailable: true },
    select: { id: true, name: true, slug: true, price: true, imageUrl: true },
    take: 3,
    orderBy: [{ isBestseller: 'desc' }, { sortOrder: 'asc' }],
  });
  res.json({ ...item, related });
}

// ───── Events & promotions ─────

const publicEventSelect = {
  id: true, title: true, slug: true, type: true, summary: true, description: true, performer: true,
  startAt: true, endAt: true, posterUrl: true, coverCharge: true, capacity: true, isFeatured: true,
} satisfies Prisma.EventSelect;

export async function events(req: Request, res: Response) {
  const past = req.query.when === 'past';
  const now = new Date();
  const list = await prisma.event.findMany({
    where: { isPublished: true, ...(past ? { endAt: { lt: now } } : { endAt: { gte: now } }) },
    select: publicEventSelect,
    orderBy: { startAt: past ? 'desc' : 'asc' },
    take: Math.min(50, Number(req.query.limit) || 24),
  });
  res.json(list);
}

export async function event(req: Request, res: Response) {
  const e = await prisma.event.findFirst({ where: { slug: String(req.params.slug), isPublished: true }, select: publicEventSelect });
  if (!e) throw notFound('Event');
  res.json(e);
}

export async function eventInquiry(req: Request, res: Response) {
  const e = await prisma.event.findFirst({ where: { id: Number(req.params.id), isPublished: true } });
  if (!e) throw notFound('Event');
  if (e.endAt < new Date()) throw notFound('Upcoming event');
  const inquiry = await prisma.eventInquiry.create({ data: { ...req.body, eventId: e.id } });
  await logActivity(null, { action: 'inquiry.create', entityType: 'event', entityId: e.id, summary: `${inquiry.name} enquired about ${e.title} (${inquiry.guests} guests)` });
  void sendMail(inquiry.email, `We received your enquiry — ${e.title}`, 'Thank you for your enquiry', [['Event', e.title], ['Guests', String(inquiry.guests)]], 'Our events team will be in touch within one business day.');
  if (env.NOTIFY_EMAIL) void sendMail(env.NOTIFY_EMAIL, `Event enquiry: ${e.title}`, 'New event enquiry', [['Name', inquiry.name], ['Email', inquiry.email], ['Guests', String(inquiry.guests)], ['Message', inquiry.message ?? '—']], 'A guest submitted an event enquiry.');
  res.status(201).json({ ok: true, id: inquiry.id });
}

export async function promotions(_req: Request, res: Response) {
  const today = dateOnly(todayLocal());
  const list = await prisma.promotion.findMany({
    where: { isActive: true, startDate: { lte: today }, endDate: { gte: today } },
    include: {
      categories: { select: { category: { select: { id: true, name: true, slug: true } } } },
      items: { select: { menuItem: { select: { id: true, name: true, slug: true } } } },
    },
    orderBy: { startDate: 'asc' },
  });
  res.json(
    list.map(({ categories, items, imagePublicId: _p, ...p }) => ({
      ...p,
      categories: categories.map((c) => c.category),
      items: items.map((i) => i.menuItem),
    })),
  );
}

export async function gallery(req: Request, res: Response) {
  const category = str(req.query.category)?.toUpperCase();
  const valid = ['INTERIOR', 'COCKTAILS', 'FOOD', 'EVENTS'];
  const images = await prisma.galleryImage.findMany({
    where: { isPublished: true, ...(category && valid.includes(category) ? { category: category as never } : {}) },
    select: { id: true, title: true, alt: true, url: true, category: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  res.json(images);
}

// ───── Reservations ─────

export async function tableAvailability(req: Request, res: Response) {
  const q = parse(availabilityQuery, req.query);
  res.json(await reservations.availability(q.date, q.partySize, q.seatingPreference));
}

export async function createReservation(req: Request, res: Response) {
  const { ageConfirmed: _a, ...input } = req.body as reservations.CreateReservationInput & { ageConfirmed: true };
  const r = await reservations.createReservation(input, { source: 'website' });
  await logActivity(null, { action: 'reservation.create', entityType: 'reservation', entityId: r.id, summary: `Online booking ${r.code}: ${r.guestName}, ${r.partySize} guests on ${r.date.toISOString().slice(0, 10)} ${r.time}` });
  res.status(201).json(reservations.publicReservation(r));
}

export async function lookupReservation(req: Request, res: Response) {
  const r = await reservations.findByCodeAndEmail(req.body.code, req.body.email);
  res.json(reservations.publicReservation(r));
}

export async function cancelReservation(req: Request, res: Response) {
  const r = await reservations.cancelByGuest(req.body.code, req.body.email, req.body.reason);
  await logActivity(null, { action: 'reservation.cancel', entityType: 'reservation', entityId: r.id, summary: `Guest cancelled ${r.code}` });
  res.json(reservations.publicReservation(r));
}

// ───── Contact ─────

export async function contact(req: Request, res: Response) {
  const { website: _honeypot, ...data } = req.body;
  const msg = await prisma.contactMessage.create({ data });
  await logActivity(null, { action: 'message.create', entityType: 'message', entityId: msg.id, summary: `New message from ${msg.name}: ${msg.subject}` });
  if (env.NOTIFY_EMAIL) void sendMail(env.NOTIFY_EMAIL, `Contact: ${msg.subject}`, 'New contact message', [['From', `${msg.name} <${msg.email}>`], ['Phone', msg.phone ?? '—'], ['Message', msg.message]], 'A new message arrived via the website.');
  res.status(201).json({ ok: true });
}

// ───── SEO ─────

export async function sitemap(_req: Request, res: Response) {
  const base = env.PUBLIC_SITE_URL.replace(/\/$/, '');
  const [items, evts] = await Promise.all([
    prisma.menuItem.findMany({ where: { category: { isActive: true } }, select: { slug: true, updatedAt: true } }),
    prisma.event.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
  ]);
  const urls = [
    ...['', '/menu', '/reservations', '/events', '/gallery', '/contact', '/privacy'].map((p) => ({ loc: base + p, lastmod: undefined as Date | undefined })),
    ...items.map((i) => ({ loc: `${base}/menu/${i.slug}`, lastmod: i.updatedAt })),
    ...evts.map((e) => ({ loc: `${base}/events/${e.slug}`, lastmod: e.updatedAt })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>`;
  res.type('application/xml').send(xml);
}

export function robots(_req: Request, res: Response) {
  const base = env.PUBLIC_SITE_URL.replace(/\/$/, '');
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /api/public/sitemap.xml\n\nSitemap: ${base}/sitemap.xml\n`);
}

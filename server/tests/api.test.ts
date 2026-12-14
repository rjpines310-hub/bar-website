import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { addDays, todayLocal, weekdayOf } from '../src/lib/time';
import { getSetting } from '../src/services/settings.service';

const app = createApp();
const agent = request.agent(app);

/** First open service date at least `minDays` ahead (and beyond seeded data). */
async function openDate(minDays: number) {
  const hours = await getSetting('hours');
  for (let i = minDays; i < minDays + 14; i++) {
    const d = addDays(todayLocal(), i);
    if (!hours.days.find((h) => h.day === weekdayOf(d))!.closed) return d;
  }
  throw new Error('no open date');
}

const guest = (overrides: Record<string, unknown> = {}) => ({
  name: 'Test Guest',
  email: `guest.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`,
  phone: '+63 917 000 0000',
  partySize: 2,
  seatingPreference: 'NO_PREFERENCE',
  ageConfirmed: true,
  ...overrides,
});

const createdIds: number[] = [];

beforeAll(async () => {
  const res = await agent.post('/api/auth/login').send({ email: 'admin@thegildedhour.ph', password: 'GildedHour#2026' });
  expect(res.status).toBe(200);
});

afterAll(async () => {
  await prisma.reservation.deleteMany({ where: { id: { in: createdIds } } });
  await prisma.customer.deleteMany({ where: { email: { startsWith: 'guest.' }, reservations: { none: {} } } });
  await prisma.$disconnect();
});

describe('public API', () => {
  it('reports health and settings', async () => {
    expect((await request(app).get('/api/health')).body.ok).toBe(true);
    const s = await request(app).get('/api/public/settings');
    expect(s.body.general.name).toBe('The Gilded Hour');
    expect(s.body.general.legalDrinkingAge).toBe(18);
  });

  it('filters and searches the menu', async () => {
    const cat = await request(app).get('/api/public/menu/items?category=wine');
    expect(cat.body.length).toBeGreaterThan(0);
    expect(cat.body.every((i: { category: { slug: string } }) => i.category.slug === 'wine')).toBe(true);
    const search = await request(app).get('/api/public/menu/items?q=mango');
    expect(search.body.map((i: { name: string }) => i.name)).toContain('Mango Sour');
    expect(typeof search.body[0].price).toBe('number');
  });

  it('rejects invalid reservation input with field errors', async () => {
    const res = await request(app).post('/api/public/reservations').send({ name: '', email: 'nope', partySize: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toMatchObject({ name: expect.any(String), email: expect.any(String) });
  });

  it('requires age confirmation', async () => {
    const date = await openDate(25);
    const res = await request(app).post('/api/public/reservations').send(guest({ date, time: '19:00', ageConfirmed: false }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.ageConfirmed).toBeDefined();
  });

  it('rejects bookings on closed days and outside opening hours', async () => {
    const hours = await getSetting('hours');
    let closed = '';
    for (let i = 2; i < 10 && !closed; i++) {
      const d = addDays(todayLocal(), i);
      if (hours.days.find((h) => h.day === weekdayOf(d))!.closed) closed = d;
    }
    const r1 = await request(app).post('/api/public/reservations').send(guest({ date: closed, time: '19:00' }));
    expect(r1.status).toBe(400);
    const open = await openDate(25);
    const r2 = await request(app).post('/api/public/reservations').send(guest({ date: open, time: '11:00' }));
    expect(r2.status).toBe(400);
  });

  it('books, looks up and cancels a reservation', async () => {
    const date = await openDate(26);
    const avail = await request(app).get(`/api/public/reservations/availability?date=${date}&partySize=2`);
    const slot = avail.body.slots.find((s: { available: boolean }) => s.available);
    const g = guest({ date, time: slot.time });
    const res = await request(app).post('/api/public/reservations').send(g);
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^GH-[A-Z2-9]{6}$/);
    expect(res.body.status).toBe('PENDING');
    const row = await prisma.reservation.findUniqueOrThrow({ where: { code: res.body.code } });
    createdIds.push(row.id);
    expect(row.tableId).not.toBeNull();

    const wrong = await request(app).post('/api/public/reservations/lookup').send({ code: res.body.code, email: 'someone.else@example.com' });
    expect(wrong.status).toBe(404);
    const lookup = await request(app).post('/api/public/reservations/lookup').send({ code: res.body.code.toLowerCase(), email: g.email });
    expect(lookup.status).toBe(200);
    expect(lookup.body.canCancel).toBe(true);

    const dup = await request(app).post('/api/public/reservations').send({ ...g, time: slot.time });
    expect(dup.status).toBe(409);

    const cancel = await request(app).post('/api/public/reservations/cancel').send({ code: res.body.code, email: g.email });
    expect(cancel.body.status).toBe('CANCELLED');
    const again = await request(app).post('/api/public/reservations/cancel').send({ code: res.body.code, email: g.email });
    expect(again.status).toBe(400);
  });

  it('never double-books a table under concurrent requests', async () => {
    // Only table V2 seats 12, so at most one party of 12 fits per time window.
    const date = await openDate(30);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post('/api/public/reservations').send(guest({ date, time: '20:00', partySize: 12 }))),
    );
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    const row = await prisma.reservation.findUniqueOrThrow({ where: { code: ok[0].body.code } });
    createdIds.push(row.id);

    // Overlapping window (21:00 overlaps 20:00–22:00) is also refused; availability reflects it.
    const overlap = await request(app).post('/api/public/reservations').send(guest({ date, time: '21:00', partySize: 12 }));
    expect(overlap.status).toBe(409);
    const avail = await request(app).get(`/api/public/reservations/availability?date=${date}&partySize=12`);
    expect(avail.body.slots.find((s: { time: string }) => s.time === '20:30').available).toBe(false);
    expect(avail.body.slots.find((s: { time: string }) => s.time === '22:00').available).toBe(true);
  });

  it('enforces the database exclusion constraint even if the API is bypassed', async () => {
    const date = await openDate(30);
    const existing = await prisma.reservation.findFirstOrThrow({ where: { date: new Date(`${date}T00:00:00Z`), partySize: 12, status: 'PENDING' } });
    await expect(
      prisma.reservation.create({
        data: { ...existing, id: undefined, code: 'GH-TESTXX', createdAt: undefined, updatedAt: undefined },
      }),
    ).rejects.toThrow(/reservations_no_table_overlap/);
  });
});

describe('auth & permissions', () => {
  it('rejects bad credentials and anonymous admin access', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'admin@thegildedhour.ph', password: 'wrong' })).status).toBe(401);
    expect((await request(app).get('/api/admin/dashboard')).status).toBe(401);
  });

  it('limits staff to their permissions', async () => {
    const staff = request.agent(app);
    await staff.post('/api/auth/login').send({ email: 'staff@thegildedhour.ph', password: 'Staff#20261' }).expect(200);
    expect((await staff.get('/api/admin/reservations')).status).toBe(200);
    expect((await staff.get('/api/admin/users')).status).toBe(403);
    expect((await staff.post('/api/admin/menu/items').send({})).status).toBe(403);
  });
});

describe('admin reservation management', () => {
  it('refuses to assign a table that is already taken', async () => {
    const date = await openDate(33);
    const a = await agent.post('/api/admin/reservations').send({ ...guest({ date, time: '19:00', partySize: 2 }), source: 'phone' });
    const b = await agent.post('/api/admin/reservations').send({ ...guest({ date, time: '19:30', partySize: 2 }), source: 'phone' });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    createdIds.push(a.body.id, b.body.id);
    expect(a.body.tableId).not.toBe(b.body.tableId);
    const clash = await agent.patch(`/api/admin/reservations/${b.body.id}`).send({ tableId: a.body.tableId });
    expect(clash.status).toBe(409);
    // Cancelling A frees its table for B.
    await agent.patch(`/api/admin/reservations/${a.body.id}`).send({ status: 'CANCELLED' }).expect(200);
    const ok = await agent.patch(`/api/admin/reservations/${b.body.id}`).send({ tableId: a.body.tableId, status: 'CONFIRMED' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('CONFIRMED');
  });

  it('rejects invalid status transitions', async () => {
    const r = await prisma.reservation.findFirstOrThrow({ where: { status: 'COMPLETED' } });
    const res = await agent.patch(`/api/admin/reservations/${r.id}`).send({ status: 'PENDING' });
    expect(res.status).toBe(400);
  });
});

describe('inventory', () => {
  it('records movements atomically and prevents negative stock', async () => {
    const item = await prisma.inventoryItem.findFirstOrThrow({ where: { sku: 'SP-GIN-01' } });
    const start = Number(item.quantity);
    const over = await agent.post(`/api/admin/inventory/${item.id}/adjust`).send({ type: 'USAGE', quantity: start + 100 });
    expect(over.status).toBe(400);
    const restock = await agent.post(`/api/admin/inventory/${item.id}/adjust`).send({ type: 'RESTOCK', quantity: 6, reason: 'test' });
    expect(restock.body.item.quantity).toBe(start + 6);
    const count = await agent.post(`/api/admin/inventory/${item.id}/adjust`).send({ type: 'ADJUSTMENT', quantity: start, reason: 'stock take' });
    expect(count.body.item.quantity).toBe(start);
    expect(count.body.transaction.quantityChange).toBe(-6);
  });
});

describe('demo sign-in', () => {
  it('is off unless DEMO_LOGINS=true', async () => {
    const list = await request(app).get('/api/auth/demo-accounts');
    expect(list.body).toEqual({ enabled: false, accounts: [] });
    const login = await request(app).post('/api/auth/demo-login').send({ email: 'admin@thegildedhour.ph' });
    expect(login.status).toBe(404);
    expect(login.headers['set-cookie']).toBeUndefined();
  });
});

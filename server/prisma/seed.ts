/**
 * Seed script — idempotent for access control & settings; sample content is only
 * inserted into an empty database (or when run with --force-sample after a reset).
 *
 *   npm run db:seed
 */
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, type ReservationStatus, type SeatingArea, type SeatingPreference } from '@prisma/client';
import { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, SUPER_ADMIN_ROLE } from '../src/constants/permissions';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../src/services/settings.service';
import { addDays, dateOnly, localToInstant, minutesToTime, todayLocal, weekdayOf } from '../src/lib/time';
import { slugify } from '../src/lib/utils';

const prisma = new PrismaClient();

// Deterministic PRNG so every seed produces the same demo data.
let s = 20191108;
const rand = () => {
  s |= 0; s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const img = (id: string, w = 1200) => `https://images.unsplash.com/${id}?w=${w}&q=80&auto=format&fit=crop`;

// ───────────────────────── Access control ─────────────────────────
async function seedAccess() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key: p.key }, create: p, update: { label: p.label, group: p.group } });
  }
  const perms = await prisma.permission.findMany();
  const idOf = new Map(perms.map((p) => [p.key, p.id]));
  const descriptions: Record<string, string> = {
    [SUPER_ADMIN_ROLE]: 'Full access, including staff accounts and role permissions.',
    Manager: 'Runs daily operations: menu, reservations, events, inventory and reports.',
    Staff: 'Floor team: reservations, guest lookup and stock movements.',
  };
  for (const [name, keys] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    const existing = await prisma.role.findUnique({ where: { name } });
    if (existing) continue; // never overwrite permissions an admin has customised
    await prisma.role.create({
      data: {
        name,
        description: descriptions[name],
        isSystem: name === SUPER_ADMIN_ROLE,
        permissions: { create: keys.map((k) => ({ permissionId: idOf.get(k)! })) },
      },
    });
  }
}

async function seedUsers() {
  const roles = await prisma.role.findMany();
  const roleId = (n: string) => roles.find((r) => r.name === n)!.id;
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@thegildedhour.ph').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'GildedHour#2026';
  const users = [
    { name: 'Isabel Reyes', email: adminEmail, password: adminPassword, role: SUPER_ADMIN_ROLE, position: 'Owner' },
    { name: 'Marco Villanueva', email: 'manager@thegildedhour.ph', password: 'Manager#2026', role: 'Manager', position: 'General Manager' },
    { name: 'Lea Santos', email: 'staff@thegildedhour.ph', password: 'Staff#20261', role: 'Staff', position: 'Host' },
  ];
  for (const u of users) {
    const exists = await prisma.user.findUnique({ where: { email: u.email } });
    if (exists) continue;
    await prisma.user.create({
      data: { name: u.name, email: u.email, passwordHash: await bcrypt.hash(u.password, 12), roleId: roleId(u.role), position: u.position, phone: '+63 917 555 01' + between(10, 99) },
    });
  }
  return users;
}

async function seedSettings() {
  for (const key of SETTING_KEYS) {
    const exists = await prisma.websiteSetting.findUnique({ where: { key } });
    if (!exists) await prisma.websiteSetting.create({ data: { key, value: DEFAULT_SETTINGS[key] as Prisma.InputJsonValue } });
  }
}

// ───────────────────────── Menu ─────────────────────────
type Item = [name: string, description: string, ingredients: string[], price: number, image: string, flags?: { f?: boolean; b?: boolean; na?: boolean; abv?: number; ml?: number; tags?: string[] }];

const MENU: { name: string; description: string; items: Item[] }[] = [
  {
    name: 'Signature Cocktails',
    description: 'Seasonal creations built around Philippine botanicals and house-made cordials.',
    items: [
      ['Gilded Old Fashioned', 'Our house signature: barrel-aged rye stirred with muscovado and smoked over narra wood, finished with a burnt orange coin.', ['Rye whiskey', 'Muscovado syrup', 'Angostura bitters', 'Orange oil', 'Narra smoke'], 520, 'photo-1514362545857-3bc16c4c7d1b', { f: true, b: true, abv: 32, tags: ['stirred', 'smoky'] }],
      ['Calamansi Paloma', 'Bright and bitter: blanco tequila, pink grapefruit, calamansi and a rosemary-salt rim, lengthened with soda.', ['Blanco tequila', 'Pink grapefruit', 'Calamansi', 'Rosemary salt', 'Soda'], 450, 'photo-1609951651556-5334e2706168', { f: true, b: true, abv: 12, tags: ['citrus', 'highball'] }],
      ['Pandan Clover', 'A silky Clover Club built on pandan-infused gin with raspberry, lemon and egg white.', ['Pandan-infused gin', 'Raspberry', 'Lemon', 'Egg white'], 480, 'photo-1563223771-5fe4038fbfc9', { f: true, abv: 16, tags: ['sour', 'silky'] }],
      ['Batwan Bramble', 'Gin, crème de mûre and Negrense batwan fruit for a sour, jammy bramble over crushed ice.', ['London dry gin', 'Crème de mûre', 'Batwan', 'Lemon'], 460, 'photo-1536935338788-846bb9981813', { b: true, abv: 14, tags: ['sour', 'fruity'] }],
      ['Golden Hour Spritz', 'Bitter orange aperitivo, dalandan cordial and sparkling wine — the taste of 6PM in Poblacion.', ['Aperitivo', 'Dalandan cordial', 'Prosecco', 'Soda'], 420, 'photo-1560512823-829485b8bf24', { f: true, abv: 9, tags: ['bubbly', 'bitter'] }],
      ['Cacao Negroni', 'Gin, vermouth and Campari fat-washed with Davao cacao nibs for a rounder, chocolate-edged Negroni.', ['Gin', 'Sweet vermouth', 'Campari', 'Davao cacao'], 490, 'photo-1556679343-c7306c1976bc', { abv: 26, tags: ['stirred', 'bitter'] }],
      ['Mango Sour', 'Guimaras mango, aged rum, lime and a whisper of chili — tropical but restrained.', ['Aged rum', 'Guimaras mango', 'Lime', 'Siling labuyo tincture'], 440, 'photo-1587223962930-cb7f31384c19', { abv: 15, tags: ['sour', 'tropical'] }],
      ['Smoke & Ube', 'Mezcal, ube orgeat and lime shaken hard and served up with a toasted coconut rim.', ['Mezcal', 'Ube orgeat', 'Lime', 'Toasted coconut'], 510, 'photo-1607622750671-6cd9a99eabd1', { abv: 18, tags: ['smoky', 'nutty'] }],
    ],
  },
  {
    name: 'Classic Cocktails',
    description: 'The canon, done properly.',
    items: [
      ['Whiskey Sour', 'Bourbon, lemon, sugar and egg white, shaken until silky.', ['Bourbon', 'Lemon', 'Sugar', 'Egg white', 'Angostura'], 400, 'photo-1470337458703-46ad1756a187', { b: true, abv: 16 }],
      ['Mojito', 'White rum, fresh mint, lime and sugar, built over crushed ice.', ['White rum', 'Mint', 'Lime', 'Cane sugar', 'Soda'], 380, 'photo-1551538827-9c037cb4f32a', { b: true, abv: 10 }],
      ['Dry Martini', 'Gin or vodka, stirred ice-cold with dry vermouth. Olive or twist.', ['Gin or vodka', 'Dry vermouth', 'Olive or lemon twist'], 420, 'photo-1587223962930-cb7f31384c19', { abv: 30 }],
      ['Margarita', 'Tequila, triple sec and fresh lime, half salt rim.', ['Tequila', 'Triple sec', 'Lime', 'Sea salt'], 400, 'photo-1546171753-97d7676e4602', { abv: 18 }],
      ['Cuba Libre', 'Aged rum, cola and a generous squeeze of lime.', ['Aged rum', 'Cola', 'Lime'], 340, 'photo-1556679343-c7306c1976bc', { abv: 10 }],
      ['Aperol Spritz', 'Aperol, prosecco and soda with an orange wheel.', ['Aperol', 'Prosecco', 'Soda', 'Orange'], 380, 'photo-1560512823-829485b8bf24', { abv: 8 }],
    ],
  },
  {
    name: 'Whiskey',
    description: 'Served neat, with a drop of water, or on a single large cube. 45ml pours.',
    items: [
      ['Kavalan Classic', 'Taiwanese single malt — tropical fruit, vanilla and honey.', ['Single malt'], 680, 'photo-1527661591475-527312dd65f5', { abv: 40, ml: 45, tags: ['taiwan'] }],
      ['Nikka From the Barrel', 'Japanese blended whisky, high strength, rich and spicy.', ['Blended malt & grain'], 620, 'photo-1470337458703-46ad1756a187', { b: true, abv: 51.4, ml: 45, tags: ['japan'] }],
      ['Lagavulin 16', 'Islay single malt: peat smoke, iodine and dried fruit.', ['Single malt'], 780, 'photo-1514362545857-3bc16c4c7d1b', { abv: 43, ml: 45, tags: ['peated'] }],
      ['Buffalo Trace', 'Kentucky straight bourbon — caramel, vanilla and toffee.', ['Bourbon'], 420, 'photo-1527661591475-527312dd65f5', { abv: 40, ml: 45, tags: ['bourbon'] }],
      ['Redbreast 12', 'Irish single pot still — sherry, spice and orchard fruit.', ['Single pot still'], 650, 'photo-1470337458703-46ad1756a187', { abv: 40, ml: 45, tags: ['irish'] }],
    ],
  },
  {
    name: 'Vodka',
    description: '45ml pours, neat, chilled or with your mixer of choice.',
    items: [
      ['Grey Goose', 'French wheat vodka, soft and clean.', ['Wheat vodka'], 420, 'photo-1587223962930-cb7f31384c19', { abv: 40, ml: 45 }],
      ['Belvedere', 'Polish rye vodka with a creamy, peppery finish.', ['Rye vodka'], 440, 'photo-1546171753-97d7676e4602', { abv: 40, ml: 45 }],
      ['Ketel One', 'Dutch wheat vodka, crisp citrus character.', ['Wheat vodka'], 360, 'photo-1587223962930-cb7f31384c19', { abv: 40, ml: 45 }],
    ],
  },
  {
    name: 'Gin',
    description: 'Paired with premium tonic and a garnish to match. 45ml pours.',
    items: [
      ['Archipelago Botanical Gin', 'Filipino craft gin with calamansi, dalandan and pili nut. Served with tonic and a calamansi wheel.', ['Gin', 'Indian tonic', 'Calamansi'], 420, 'photo-1546171753-97d7676e4602', { f: true, abv: 40, ml: 45, tags: ['local'] }],
      ['Hendrick’s & Tonic', 'Cucumber and rose — classic and refreshing.', ['Gin', 'Tonic', 'Cucumber'], 400, 'photo-1513558161293-cdaf765ed2fd', { abv: 41.4, ml: 45 }],
      ['Monkey 47 & Tonic', 'Black Forest dry gin with 47 botanicals.', ['Gin', 'Tonic', 'Grapefruit'], 520, 'photo-1546171753-97d7676e4602', { abv: 47, ml: 45 }],
      ['Tanqueray No. Ten', 'Citrus-forward gin, made for a Martini.', ['Gin'], 420, 'photo-1513558161293-cdaf765ed2fd', { abv: 47.3, ml: 45 }],
    ],
  },
  {
    name: 'Rum',
    description: 'From light Caribbean styles to deep, molasses-rich sippers.',
    items: [
      ['Don Papa 10', 'Negros Occidental small-batch rum: candied fruit, vanilla and spice.', ['Aged rum'], 520, 'photo-1556679343-c7306c1976bc', { b: true, abv: 43, ml: 45, tags: ['local'] }],
      ['Diplomático Reserva Exclusiva', 'Venezuelan rum — toffee, orange peel and licorice.', ['Aged rum'], 480, 'photo-1470337458703-46ad1756a187', { abv: 40, ml: 45 }],
      ['Plantation 3 Stars', 'Light, crisp blend of Caribbean rums. Perfect in a daiquiri.', ['White rum'], 320, 'photo-1551538827-9c037cb4f32a', { abv: 41.2, ml: 45 }],
      ['Tanduay Double Rum', 'A Filipino classic: smooth, light and slightly sweet.', ['Rum'], 260, 'photo-1556679343-c7306c1976bc', { abv: 40, ml: 45, tags: ['local'] }],
    ],
  },
  {
    name: 'Beer',
    description: 'Local craft on draught and imported bottles.',
    items: [
      ['Gilded Lager (Draught)', 'Crisp house lager brewed with a Manila craft brewery.', ['Pilsner malt', 'Saaz hops'], 260, 'photo-1608270586620-248524c67de9', { b: true, abv: 4.8, ml: 400, tags: ['draught'] }],
      ['Craft IPA (Draught)', 'Rotating local IPA — ask your server for today’s tap.', ['Pale malt', 'American hops'], 320, 'photo-1535958636474-b021ee887b13', { abv: 6.5, ml: 400, tags: ['draught'] }],
      ['Tasting Flight', 'Four 150ml pours of our current taps.', ['Four rotating taps'], 480, 'photo-1612528443702-f6741f70a049', { f: true, tags: ['flight'] }],
      ['San Miguel Pale Pilsen', 'The national favourite, ice-cold.', ['Pale lager'], 160, 'photo-1567696911980-2eed69a46042', { abv: 5, ml: 330 }],
      ['Hoegaarden Wit', 'Belgian witbier with coriander and orange peel.', ['Wheat beer'], 290, 'photo-1608270586620-248524c67de9', { abv: 4.9, ml: 330 }],
    ],
  },
  {
    name: 'Wine',
    description: 'By the glass (150ml) or bottle — ask for our full list.',
    items: [
      ['Prosecco DOC', 'Veneto, Italy. Crisp green apple and pear.', ['Glera'], 380, 'photo-1585553616435-2dc0a54e271d', { abv: 11, ml: 150 }],
      ['Sauvignon Blanc', 'Marlborough, New Zealand. Passionfruit and cut grass.', ['Sauvignon blanc'], 420, 'photo-1585553616435-2dc0a54e271d', { abv: 13, ml: 150 }],
      ['Pinot Noir', 'Central Otago, New Zealand. Cherry, spice, silky tannins.', ['Pinot noir'], 520, 'photo-1474722883778-792e7990302f', { b: true, abv: 13.5, ml: 150 }],
      ['Malbec Reserva', 'Mendoza, Argentina. Plum, violet and cocoa.', ['Malbec'], 460, 'photo-1510812431401-41d2bd2722f3', { abv: 14, ml: 150 }],
    ],
  },
  {
    name: 'Non-Alcoholic',
    description: 'Zero-proof drinks made with the same care as everything else.',
    items: [
      ['Calamansi Highball (0%)', 'Calamansi, ginger, honey and soda over a clear ice spear.', ['Calamansi', 'Ginger', 'Wild honey', 'Soda'], 240, 'photo-1621263764928-df1444c5e859', { f: true, na: true, tags: ['zero-proof'] }],
      ['Garden Fizz (0%)', 'Cucumber, mint, lime and elderflower tonic.', ['Cucumber', 'Mint', 'Lime', 'Elderflower tonic'], 240, 'photo-1599021456807-25db0f974333', { na: true, tags: ['zero-proof'] }],
      ['Hibiscus Cooler (0%)', 'Hibiscus, raspberry, lemon and thyme.', ['Hibiscus', 'Raspberry', 'Lemon', 'Thyme'], 240, 'photo-1595981267035-7b04ca84a82d', { na: true, b: true, tags: ['zero-proof'] }],
      ['Fresh Dalandan Juice', 'Freshly squeezed native orange.', ['Dalandan'], 180, 'photo-1600271886742-f049cd451bba', { na: true }],
      ['Strawberry Shake', 'Benguet strawberries, milk and vanilla.', ['Strawberries', 'Milk', 'Vanilla'], 220, 'photo-1579954115545-a95591f28bfc', { na: true }],
    ],
  },
  {
    name: 'Food & Bar Snacks',
    description: 'Late-night plates from our small kitchen. Kitchen closes one hour before last call.',
    items: [
      ['Charcuterie & Cheese Board', 'Cured meats, three cheeses, pickles, fruit and toasted pan de sal.', ['Prosciutto', 'Salami', 'Kesong puti', 'Aged cheddar', 'Fruit', 'Pan de sal'], 980, 'photo-1541529086526-db283c563270', { f: true, b: true, tags: ['sharing'] }],
      ['Truffle Fries', 'Hand-cut fries, truffle oil, parmesan and herbs.', ['Potatoes', 'Truffle oil', 'Parmesan', 'Parsley'], 320, 'photo-1513104890138-7c749659a591', { b: true, tags: ['vegetarian'] }],
      ['Sticky Adobo Ribs', 'Pork ribs glazed in a reduced adobo with garlic chips.', ['Pork ribs', 'Soy', 'Cane vinegar', 'Garlic'], 690, 'photo-1544025162-d76694265947', { f: true, tags: ['sharing'] }],
      ['Margherita Flatbread', 'San Marzano tomato, mozzarella, basil.', ['Flatbread', 'Tomato', 'Mozzarella', 'Basil'], 520, 'photo-1513104890138-7c749659a591', { tags: ['vegetarian'] }],
      ['Sisig Bites', 'Crispy pork sisig croquettes with calamansi aioli.', ['Pork', 'Onion', 'Chili', 'Calamansi aioli'], 420, 'photo-1504674900247-0877df9cc836', { b: true }],
      ['Grilled Bowl', 'Charred chicken, greens, quinoa and seasonal vegetables.', ['Chicken', 'Quinoa', 'Greens', 'Vegetables'], 480, 'photo-1546069901-ba9599a7e63c', { tags: ['light'] }],
    ],
  },
];

async function seedMenu() {
  const items: { id: number; name: string; price: number; isBestseller: boolean; category: string }[] = [];
  for (const [ci, cat] of MENU.entries()) {
    const category = await prisma.menuCategory.create({
      data: { name: cat.name, slug: slugify(cat.name), description: cat.description, sortOrder: ci * 10 },
    });
    for (const [ii, [name, description, ingredients, price, image, flags = {}]] of cat.items.entries()) {
      const created = await prisma.menuItem.create({
        data: {
          categoryId: category.id,
          name,
          slug: slugify(name),
          description,
          ingredients,
          price,
          abv: flags.na ? 0 : flags.abv ?? null,
          volumeMl: flags.ml ?? null,
          imageUrl: img(image, 900),
          isFeatured: Boolean(flags.f),
          isBestseller: Boolean(flags.b),
          isAvailable: !(name === 'Lagavulin 16' || name === 'Monkey 47 & Tonic'), // demo "unavailable" state
          tags: flags.tags ?? [],
          sortOrder: ii * 10,
          viewCount: between(20, 400) + (flags.b ? 300 : 0),
        },
      });
      items.push({ id: created.id, name, price, isBestseller: Boolean(flags.b), category: cat.name });
    }
  }
  return items;
}

// ───────────────────────── Tables & reservations ─────────────────────────
const TABLES: [string, SeatingArea, number, number][] = [
  ['B1', 'BAR_COUNTER', 1, 2], ['B2', 'BAR_COUNTER', 1, 2], ['B3', 'BAR_COUNTER', 1, 2], ['B4', 'BAR_COUNTER', 1, 2],
  ['L1', 'LOUNGE', 2, 4], ['L2', 'LOUNGE', 2, 4], ['L3', 'LOUNGE', 2, 4], ['L4', 'LOUNGE', 4, 6],
  ['BT1', 'BOOTH', 2, 4], ['BT2', 'BOOTH', 2, 4], ['BT3', 'BOOTH', 4, 6],
  ['T1', 'TERRACE', 1, 2], ['T2', 'TERRACE', 2, 4], ['T3', 'TERRACE', 4, 6],
  ['V1', 'VIP_ROOM', 4, 8], ['V2', 'VIP_ROOM', 6, 12],
];

const FIRST = ['Miguel', 'Andrea', 'Paolo', 'Bea', 'Carlo', 'Nicole', 'Rafael', 'Trisha', 'Joaquin', 'Camille', 'Luis', 'Patricia', 'Gabriel', 'Isabella', 'Enzo', 'Sofia', 'Daniel', 'Kat', 'James', 'Hannah', 'Kenji', 'Mara', 'Oliver', 'Aisha', 'Lucas', 'Yuki', 'Ethan', 'Chloe', 'Ramon', 'Bianca', 'Leo', 'Clara', 'Nathan', 'Rina', 'Sam', 'Ines', 'Marco', 'Jasmine', 'Adrian', 'Pia'];
const LAST = ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Tan', 'Lim', 'Aquino', 'Ramos', 'Navarro', 'Castillo', 'Villanueva', 'Torres', 'Domingo', 'Chua', 'Fernandez', 'Ocampo', 'Sy', 'Lopez', 'Tanaka', 'Walker', 'Kim', 'Dela Cruz'];
const OCCASIONS = ['Birthday', 'Anniversary', 'Date night', 'Business', 'Celebration', null, null, null, null, null];
const REQUESTS = ['Window seat if possible', 'Celebrating a birthday — candle on dessert please', 'One guest is vegetarian', 'Quiet corner please', 'Allergic to shellfish', 'Arriving a little late', null, null, null, null, null, null];

async function seedReservations() {
  const tables = [];
  for (const [label, area, minCapacity, capacity] of TABLES) tables.push(await prisma.diningTable.create({ data: { label, area, minCapacity, capacity } }));

  const customers = [];
  const used = new Set<string>();
  while (customers.length < 60) {
    const first = pick(FIRST), last = pick(LAST);
    const email = `${first}.${last}`.toLowerCase().replace(/\s+/g, '') + (used.has(`${first}${last}`) ? between(2, 99) : '') + '@example.com';
    if (used.has(email)) continue;
    used.add(email); used.add(`${first}${last}`);
    customers.push(
      await prisma.customer.create({
        data: { name: `${first} ${last}`, email, phone: `+63 9${between(15, 99)} ${between(100, 999)} ${between(1000, 9999)}`, isVip: rand() < 0.12, marketingOptIn: rand() < 0.4, notes: rand() < 0.1 ? 'Prefers the corner booth. Bourbon drinker.' : null },
      }),
    );
  }

  const hours = DEFAULT_SETTINGS.hours.days;
  const today = todayLocal();
  const nowMs = Date.now();
  const busy = new Map<number, [number, number][]>();
  let created = 0;

  for (let offset = -60; offset <= 21; offset++) {
    const date = addDays(today, offset);
    const day = hours.find((d) => d.day === weekdayOf(date))!;
    if (day.closed) continue;
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const open = toMin(day.open);
    const closeMin = toMin(day.close) <= open ? toMin(day.close) + 1440 : toMin(day.close);
    const weekend = [4, 5, 6].includes(weekdayOf(date));
    const count = offset > 14 ? between(0, 3) : offset > 0 ? between(3, weekend ? 12 : 7) : between(weekend ? 10 : 5, weekend ? 18 : 10);

    for (let n = 0; n < count; n++) {
      const startMin = open + 30 * between(1, Math.max(1, Math.floor((closeMin - 60 - open) / 30)));
      const weightedMin = rand() < 0.6 ? open + 30 * between(4, 8) : startMin; // peak 19:00–21:00
      const m = Math.min(weightedMin, closeMin - 60);
      const startAt = localToInstant(date, '00:00', m);
      const endAt = new Date(startAt.getTime() + 120 * 60_000);
      const partySize = pick([2, 2, 2, 2, 3, 4, 4, 4, 5, 6, 2, 8]);
      const pref: SeatingPreference = pick(['NO_PREFERENCE', 'NO_PREFERENCE', 'NO_PREFERENCE', 'LOUNGE', 'BOOTH', 'BAR_COUNTER', 'TERRACE', 'VIP_ROOM']);
      const candidates = tables
        .filter((t) => t.capacity >= partySize && t.minCapacity <= partySize && (pref === 'NO_PREFERENCE' || t.area === pref))
        .sort((a, b) => a.capacity - b.capacity);
      const free = candidates.find((t) => !(busy.get(t.id) ?? []).some(([s, e]) => s < endAt.getTime() && e > startAt.getTime()));
      if (!free) continue;

      let status: ReservationStatus;
      if (endAt.getTime() < nowMs) status = pick(['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'NO_SHOW', 'CANCELLED']);
      else if (startAt.getTime() < nowMs) status = 'SEATED';
      else status = offset <= 2 ? pick(['CONFIRMED', 'CONFIRMED', 'CONFIRMED', 'PENDING', 'CANCELLED']) : pick(['PENDING', 'PENDING', 'CONFIRMED', 'CONFIRMED', 'CONFIRMED']);

      if (status !== 'CANCELLED') busy.set(free.id, [...(busy.get(free.id) ?? []), [startAt.getTime(), endAt.getTime()]]);
      const c = pick(customers);
      const createdAt = new Date(startAt.getTime() - between(1, 14) * 86400_000);
      await prisma.reservation.create({
        data: {
          code: `GH-${Math.floor(rand() * 36 ** 6).toString(36).toUpperCase().padStart(6, 'X').replace(/[01OI]/g, '7')}`,
          customerId: c.id,
          tableId: status === 'CANCELLED' && rand() < 0.5 ? null : free.id,
          guestName: c.name,
          email: c.email,
          phone: c.phone!,
          date: dateOnly(date),
          time: minutesToTime(m),
          startAt,
          endAt,
          partySize,
          seatingPreference: pref,
          occasion: pick(OCCASIONS),
          specialRequests: pick(REQUESTS),
          status,
          source: pick(['website', 'website', 'website', 'website', 'phone', 'walk-in']),
          confirmedAt: ['CONFIRMED', 'SEATED', 'COMPLETED'].includes(status) ? createdAt : null,
          cancelledAt: status === 'CANCELLED' ? new Date(Math.min(nowMs, startAt.getTime() - 3600_000)) : null,
          cancelReason: status === 'CANCELLED' ? pick(['Cancelled by guest', 'Change of plans', 'Cancelled by staff']) : null,
          createdAt: createdAt.getTime() > nowMs ? new Date(nowMs - 3600_000) : createdAt,
        },
      });
      created++;
    }
  }
  return created;
}

// ───────────────────────── Events & promotions ─────────────────────────
async function seedEvents() {
  const today = todayLocal();
  const at = (offset: number, time: string, hours: number) => {
    const start = localToInstant(addDays(today, offset), time);
    return { startAt: start, endAt: new Date(start.getTime() + hours * 3600_000) };
  };
  const nextDow = (dow: number, plusWeeks = 0) => {
    const cur = weekdayOf(today);
    return ((dow - cur + 7) % 7 || 7) + plusWeeks * 7;
  };
  const events = [
    { title: 'Velvet Frequencies', type: 'DJ_NIGHT', performer: 'DJ Kaia Lumen', summary: 'Deep house and disco edits until 2AM with resident DJ Kaia Lumen.', description: 'Our resident selector Kaia Lumen takes over the booth for a night of deep house, rare disco edits and late-night grooves.\n\nNo cover before 10PM. Tables for groups of four or more can be reserved with a minimum spend.', image: 'photo-1470225620780-dba8ba36b745', ...at(nextDow(5), '21:00', 5), coverCharge: 500, capacity: 180, isFeatured: true },
    { title: 'Jazz at the Gilded Hour', type: 'LIVE_MUSIC', performer: 'The Ruby Quartet', summary: 'An intimate evening of standards and bossa nova with The Ruby Quartet.', description: 'Every Wednesday the lights go low for live jazz. The Ruby Quartet plays two sets of standards, bossa nova and reimagined OPM classics.\n\nFirst set at 8:30PM. Reservations strongly recommended.', image: 'photo-1493225457124-a3eb161ffa5f', ...at(nextDow(3), '20:30', 3), coverCharge: null, capacity: 90, isFeatured: true },
    { title: 'Philippine Rum Masterclass', type: 'TASTING', performer: 'Head Bartender Paolo Cruz', summary: 'Taste six Philippine rums and learn how they are made, from cane to cask.', description: 'A guided tasting of six rums from Luzon, Negros and Mindanao led by our head bartender. Includes tasting notes, small bites and a cocktail to finish.\n\nLimited to 20 seats.', image: 'photo-1556679343-c7306c1976bc', ...at(nextDow(6, 1), '17:00', 2), coverCharge: 1800, capacity: 20, isFeatured: false },
    { title: 'Golden Era: Roaring Twenties Night', type: 'THEME_NIGHT', performer: 'The Gatsby Swing Band', summary: 'Dress the part: a 1920s night with swing, gin cocktails and a costume prize.', description: 'Feathers, fringe and fedoras encouraged. A live swing band, a menu of prohibition-era cocktails and a prize for the best-dressed table.', image: 'photo-1516450360452-9312f5e86fc7', ...at(nextDow(6, 2), '20:00', 6), coverCharge: 800, capacity: 160, isFeatured: true },
    { title: 'Sunset Sessions', type: 'DJ_NIGHT', performer: 'Marco Lim', summary: 'Laid-back Balearic and nu-disco on the terrace as the sun goes down.', description: 'Terrace-only session with sunset-friendly records and a spritz menu. Free entry.', image: 'photo-1574096079513-d8259312b785', ...at(nextDow(0, 1), '17:00', 4), coverCharge: null, capacity: 60, isFeatured: false },
    { title: 'Agave Society: Mezcal Pairing', type: 'TASTING', performer: 'Guest bartender from Oaxaca', summary: 'Four mezcals paired with four small plates from our kitchen.', description: 'A collaboration dinner exploring the range of agave spirits, paired with small plates.', image: 'photo-1607622750671-6cd9a99eabd1', ...at(nextDow(4, 3), '19:00', 3), coverCharge: 2500, capacity: 24, isFeatured: false },
    { title: 'Neon Disco Night', type: 'DJ_NIGHT', performer: 'DJ Noel Sy', summary: 'A night of classic disco and funk.', description: 'Classic disco and funk all night long.', image: 'photo-1501386761578-eac5c94b800a', ...at(-9, '21:00', 5), coverCharge: 500, capacity: 180, isFeatured: false },
    { title: 'Whisky & Vinyl', type: 'TASTING', performer: 'The Gilded Hour team', summary: 'Japanese whisky flight set to a soundtrack of city pop records.', description: 'A past favourite — three Japanese whiskies with a city pop listening session.', image: 'photo-1527661591475-527312dd65f5', ...at(-20, '19:30', 3), coverCharge: 1500, capacity: 30, isFeatured: false },
  ] as const;
  const created = [];
  for (const e of events) {
    const { image, ...data } = e;
    created.push(
      await prisma.event.create({
        data: { ...data, type: data.type, slug: slugify(`${e.title}-${e.startAt.toISOString().slice(0, 10)}`), posterUrl: img(image, 1200), isPublished: true },
      }),
    );
  }
  // Inquiries for upcoming events
  const inquiries: [number, string, string, number, string][] = [
    [0, 'Bianca Ocampo', 'bianca.ocampo@example.com', 6, 'Could we reserve a booth for a birthday group?'],
    [2, 'Kenji Tanaka', 'kenji.tanaka@example.com', 2, 'Are there still two seats for the rum masterclass?'],
    [3, 'Hannah Walker', 'hannah.walker@example.com', 10, 'Corporate group of ten — is there a package?'],
  ];
  for (const [i, name, email, guests, message] of inquiries) {
    await prisma.eventInquiry.create({ data: { eventId: created[i].id, name, email, guests, message, phone: '+63 917 555 0' + between(100, 999), status: i === 2 ? 'CONTACTED' : 'NEW' } });
  }
  return created.length;
}

async function seedPromotions() {
  const today = todayLocal();
  const cats = await prisma.menuCategory.findMany();
  const catId = (n: string) => cats.find((c) => c.name === n)!.id;
  const items = await prisma.menuItem.findMany({ where: { name: { in: ['Truffle Fries', 'Sisig Bites', 'Charcuterie & Cheese Board'] } } });
  await prisma.promotion.create({
    data: {
      title: 'Golden Hour', description: 'All signature cocktails at ₱290, Tuesday to Friday from 5 to 7PM.', discountType: 'SPECIAL_PRICE', discountValue: 290,
      startDate: dateOnly(addDays(today, -60)), endDate: dateOnly(addDays(today, 120)), daysOfWeek: [2, 3, 4, 5], startTime: '17:00', endTime: '19:00',
      imageUrl: img('photo-1560512823-829485b8bf24'), categories: { create: [{ categoryId: catId('Signature Cocktails') }] },
    },
  });
  await prisma.promotion.create({
    data: {
      title: 'Draught Buckets Thursday', description: 'Buy one, get one on all draught beer every Thursday night.', discountType: 'BUY_ONE_GET_ONE', discountValue: null,
      startDate: dateOnly(addDays(today, -30)), endDate: dateOnly(addDays(today, 90)), daysOfWeek: [4], startTime: '20:00', endTime: '23:00',
      imageUrl: img('photo-1612528443702-f6741f70a049'), categories: { create: [{ categoryId: catId('Beer') }] },
    },
  });
  await prisma.promotion.create({
    data: {
      title: 'Late Night Bites', description: '20% off selected bar snacks after 11PM.', discountType: 'PERCENTAGE', discountValue: 20,
      startDate: dateOnly(addDays(today, -10)), endDate: dateOnly(addDays(today, 60)), daysOfWeek: [], startTime: '23:00', endTime: '01:00',
      imageUrl: img('photo-1541529086526-db283c563270'), items: { create: items.map((i) => ({ menuItemId: i.id })) },
    },
  });
  await prisma.promotion.create({
    data: {
      title: 'Ladies’ Night Wednesdays', description: '₱150 off any glass of wine for every guest on Wednesday nights.', discountType: 'FIXED_AMOUNT', discountValue: 150,
      startDate: dateOnly(addDays(today, 14)), endDate: dateOnly(addDays(today, 104)), daysOfWeek: [3],
      imageUrl: img('photo-1510812431401-41d2bd2722f3'), isActive: true, categories: { create: [{ categoryId: catId('Wine') }] },
    },
  });
}

// ───────────────────────── Inventory ─────────────────────────
async function seedInventory(adminId: number) {
  const rows: [string, string, 'SPIRIT' | 'LIQUEUR' | 'BEER' | 'WINE' | 'MIXER' | 'SYRUP' | 'GARNISH' | 'FOOD' | 'SUPPLY', string, number, number, number, string][] = [
    ['Rye Whiskey (Rittenhouse)', 'SP-RYE-01', 'SPIRIT', 'bottle', 9, 4, 1650, 'Liquor Exchange PH'],
    ['Bourbon (Buffalo Trace)', 'SP-BOU-01', 'SPIRIT', 'bottle', 7, 4, 1800, 'Liquor Exchange PH'],
    ['Lagavulin 16', 'SP-SCO-01', 'SPIRIT', 'bottle', 1, 2, 5200, 'Premium Spirits Co.'],
    ['Kavalan Classic', 'SP-TWN-01', 'SPIRIT', 'bottle', 4, 2, 3900, 'Premium Spirits Co.'],
    ['London Dry Gin', 'SP-GIN-01', 'SPIRIT', 'bottle', 14, 6, 1100, 'Liquor Exchange PH'],
    ['Archipelago Botanical Gin', 'SP-GIN-02', 'SPIRIT', 'bottle', 3, 4, 1900, 'Local craft distillery'],
    ['Monkey 47', 'SP-GIN-03', 'SPIRIT', 'bottle', 0, 1, 3600, 'Premium Spirits Co.'],
    ['Blanco Tequila', 'SP-TEQ-01', 'SPIRIT', 'bottle', 8, 4, 1700, 'Liquor Exchange PH'],
    ['Mezcal Espadín', 'SP-MEZ-01', 'SPIRIT', 'bottle', 3, 2, 2900, 'Premium Spirits Co.'],
    ['Don Papa 10', 'SP-RUM-01', 'SPIRIT', 'bottle', 6, 3, 2400, 'Local distributor'],
    ['White Rum', 'SP-RUM-02', 'SPIRIT', 'bottle', 11, 5, 750, 'Liquor Exchange PH'],
    ['Grey Goose', 'SP-VOD-01', 'SPIRIT', 'bottle', 5, 3, 2100, 'Premium Spirits Co.'],
    ['Campari', 'LQ-CAM-01', 'LIQUEUR', 'bottle', 4, 3, 1200, 'Liquor Exchange PH'],
    ['Sweet Vermouth', 'LQ-VER-01', 'LIQUEUR', 'bottle', 5, 3, 900, 'Liquor Exchange PH'],
    ['Aperol', 'LQ-APE-01', 'LIQUEUR', 'bottle', 2, 3, 1050, 'Liquor Exchange PH'],
    ['Crème de Mûre', 'LQ-MUR-01', 'LIQUEUR', 'bottle', 3, 2, 1150, 'Liquor Exchange PH'],
    ['House Lager Keg (30L)', 'BR-KEG-01', 'BEER', 'keg', 3, 2, 6800, 'Craft brewery partner'],
    ['IPA Keg (20L)', 'BR-KEG-02', 'BEER', 'keg', 1, 2, 7200, 'Craft brewery partner'],
    ['San Miguel Pale Pilsen', 'BR-SMP-01', 'BEER', 'bottle', 96, 48, 48, 'SMB distributor'],
    ['Hoegaarden', 'BR-HOE-01', 'BEER', 'bottle', 30, 24, 110, 'Imported beverage co.'],
    ['Prosecco DOC', 'WN-PRO-01', 'WINE', 'bottle', 12, 8, 780, 'Wine Depot'],
    ['Sauvignon Blanc', 'WN-SAU-01', 'WINE', 'bottle', 9, 6, 950, 'Wine Depot'],
    ['Pinot Noir', 'WN-PIN-01', 'WINE', 'bottle', 6, 6, 1350, 'Wine Depot'],
    ['Malbec Reserva', 'WN-MAL-01', 'WINE', 'bottle', 8, 6, 1050, 'Wine Depot'],
    ['Indian Tonic Water', 'MX-TON-01', 'MIXER', 'bottle', 72, 48, 45, 'Mixer supply'],
    ['Soda Water', 'MX-SOD-01', 'MIXER', 'bottle', 64, 48, 30, 'Mixer supply'],
    ['Cola', 'MX-COL-01', 'MIXER', 'can', 40, 24, 35, 'Mixer supply'],
    ['Muscovado Syrup', 'SY-MUS-01', 'SYRUP', 'litre', 2.5, 1, 180, 'House-made'],
    ['Ube Orgeat', 'SY-UBE-01', 'SYRUP', 'litre', 0.6, 1, 420, 'House-made'],
    ['Dalandan Cordial', 'SY-DAL-01', 'SYRUP', 'litre', 1.8, 1, 260, 'House-made'],
    ['Calamansi', 'GA-CAL-01', 'GARNISH', 'kg', 4, 3, 120, 'Market supplier'],
    ['Limes', 'GA-LIM-01', 'GARNISH', 'kg', 2, 3, 160, 'Market supplier'],
    ['Fresh Mint', 'GA-MIN-01', 'GARNISH', 'bunch', 12, 8, 35, 'Market supplier'],
    ['Eggs', 'FD-EGG-01', 'FOOD', 'tray', 4, 2, 260, 'Farm supplier'],
    ['Potatoes', 'FD-POT-01', 'FOOD', 'kg', 15, 10, 90, 'Farm supplier'],
    ['Pork Ribs', 'FD-RIB-01', 'FOOD', 'kg', 6, 5, 380, 'Butcher'],
    ['Cocktail Napkins', 'SU-NAP-01', 'SUPPLY', 'pack', 18, 10, 85, 'Restaurant supply'],
    ['Clear Ice Blocks', 'SU-ICE-01', 'SUPPLY', 'block', 10, 12, 220, 'Ice supplier'],
  ];
  const nowMs = Date.now();
  for (const [name, sku, category, unit, qty, minLevel, cost, supplier] of rows) {
    const opening = +(qty + between(2, 8) * (unit === 'bottle' && qty > 40 ? 6 : 1)).toFixed(2);
    const item = await prisma.inventoryItem.create({ data: { name, sku, category, unit, quantity: qty, minLevel, costPerUnit: cost, supplier } });
    // History: opening stock 21 days ago, then usage / restocks summing to the current level.
    let level = opening;
    const txs: Prisma.InventoryTransactionCreateManyInput[] = [
      { inventoryItemId: item.id, type: 'RESTOCK', quantityChange: opening, quantityAfter: opening, reason: 'Opening stock', userId: adminId, createdAt: new Date(nowMs - 21 * 86400_000) },
    ];
    const steps = between(2, 4);
    for (let i = 1; i <= steps; i++) {
      const target = i === steps ? qty : +(opening - ((opening - qty) * i) / steps).toFixed(2);
      const change = +(target - level).toFixed(2);
      if (change === 0) continue;
      level = target;
      txs.push({
        inventoryItemId: item.id,
        type: change < 0 ? (rand() < 0.85 ? 'USAGE' : 'WASTE') : 'RESTOCK',
        quantityChange: change,
        quantityAfter: level,
        reason: change < 0 ? pick(['Weekend service', 'Bar usage', 'Spillage', 'Event night']) : 'Supplier delivery',
        userId: adminId,
        createdAt: new Date(nowMs - (21 - i * Math.floor(20 / steps)) * 86400_000),
      });
    }
    await prisma.inventoryTransaction.createMany({ data: txs });
  }
}

// ───────────────────────── Gallery, messages, sales ─────────────────────────
async function seedGallery() {
  const g: [string, 'INTERIOR' | 'COCKTAILS' | 'FOOD' | 'EVENTS', string][] = [
    ['The back bar after dark', 'INTERIOR', 'photo-1574096079513-d8259312b785'],
    ['Back bar and Edison lights', 'INTERIOR', 'photo-1543007630-9710e4a00a20'],
    ['The spirits library', 'INTERIOR', 'photo-1597290282695-edc43d0e7129'],
    ['Amber hour at the counter', 'INTERIOR', 'photo-1525268323446-0505b6fe7778'],
    ['The lounge', 'INTERIOR', 'photo-1514933651103-005eec06c04b'],
    ['Late night crowd', 'INTERIOR', 'photo-1575444758702-4a6b9222336e'],
    ['Gilded Old Fashioned', 'COCKTAILS', 'photo-1514362545857-3bc16c4c7d1b'],
    ['Batwan Bramble', 'COCKTAILS', 'photo-1536935338788-846bb9981813'],
    ['Pandan Clover', 'COCKTAILS', 'photo-1563223771-5fe4038fbfc9'],
    ['The finishing touch', 'COCKTAILS', 'photo-1607622750671-6cd9a99eabd1'],
    ['Calamansi Paloma', 'COCKTAILS', 'photo-1609951651556-5334e2706168'],
    ['Behind the bar', 'COCKTAILS', 'photo-1566417713940-fe7c737a9ef2'],
    ['Charcuterie board', 'FOOD', 'photo-1541529086526-db283c563270'],
    ['Sticky adobo ribs', 'FOOD', 'photo-1544025162-d76694265947'],
    ['Small plates', 'FOOD', 'photo-1504674900247-0877df9cc836'],
    ['Resident DJ night', 'EVENTS', 'photo-1470225620780-dba8ba36b745'],
    ['Live sets', 'EVENTS', 'photo-1493225457124-a3eb161ffa5f'],
    ['Saturday crowd', 'EVENTS', 'photo-1516450360452-9312f5e86fc7'],
  ];
  await prisma.galleryImage.createMany({ data: g.map(([title, category, id], i) => ({ title, alt: title, category, url: img(id, 1600), sortOrder: i * 10 })) });
}

async function seedMessages() {
  await prisma.contactMessage.createMany({
    data: [
      { name: 'Rina Chua', email: 'rina.chua@example.com', phone: '+63 917 555 0199', subject: 'Private hire for 40 guests', message: 'Hi! We are looking to book the VIP room and lounge for a company party of about 40 guests next month. Could you send packages?', status: 'NEW' },
      { name: 'Oliver Kim', email: 'oliver.kim@example.com', subject: 'Lost jacket', message: 'I think I left a black denim jacket at the bar on Saturday night near booth 2. Has anyone turned it in?', status: 'READ' },
      { name: 'Clara Domingo', email: 'clara.domingo@example.com', subject: 'Collaboration', message: 'I run a food blog in Manila and would love to feature your new seasonal menu. Are you open to a tasting visit?', status: 'NEW' },
    ],
  });
}

async function seedSales(menu: { id: number; name: string; price: number; isBestseller: boolean }[]) {
  const today = todayLocal();
  const weighted = menu.flatMap((m) => Array(m.isBestseller ? 5 : 1).fill(m));
  const hours = DEFAULT_SETTINGS.hours.days;
  let ticket = 1000;
  for (let offset = -45; offset <= -1; offset++) {
    const date = addDays(today, offset);
    const day = hours.find((d) => d.day === weekdayOf(date))!;
    if (day.closed) continue;
    const weekend = [4, 5, 6].includes(weekdayOf(date));
    const n = between(weekend ? 45 : 22, weekend ? 75 : 40);
    const sales = Array.from({ length: n }, () => {
      const lines = Array.from({ length: between(1, 5) }, () => {
        const m = pick(weighted);
        const quantity = between(1, 3);
        return { menuItemId: m.id, name: m.name, quantity, unitPrice: m.price, lineTotal: quantity * m.price };
      });
      const subtotal = lines.reduce((a, l) => a + l.lineTotal, 0);
      const discount = rand() < 0.15 ? Math.round(subtotal * 0.1) : 0;
      return {
        sale: { externalId: `DEMO-${++ticket}`, source: 'demo', subtotal, discount, total: subtotal - discount, guests: between(1, 6), paidAt: localToInstant(date, '00:00', between(18 * 60, 25 * 60 + 30)) },
        lines,
      };
    });
    const created = await prisma.sale.createManyAndReturn({ data: sales.map((x) => x.sale), select: { id: true, externalId: true } });
    const idOf = new Map(created.map((c) => [c.externalId, c.id]));
    await prisma.saleItem.createMany({ data: sales.flatMap((x) => x.lines.map((l) => ({ ...l, saleId: idOf.get(x.sale.externalId)! }))) });
  }
}

async function seedActivity(adminId: number) {
  const now = Date.now();
  await prisma.activityLog.createMany({
    data: [
      { userId: adminId, action: 'settings.update', entityType: 'settings', entityId: 'hero', summary: 'Updated website hero settings', createdAt: new Date(now - 3 * 86400_000) },
      { userId: adminId, action: 'event.create', entityType: 'event', summary: 'Created event Velvet Frequencies', createdAt: new Date(now - 2 * 86400_000) },
      { userId: adminId, action: 'menu.update', entityType: 'menu_item', summary: 'Lagavulin 16: isAvailable=false', createdAt: new Date(now - 26 * 3600_000) },
    ],
  });
}

async function main() {
  console.info('Seeding access control…');
  await seedAccess();
  const users = await seedUsers();
  await seedSettings();

  const hasContent = (await prisma.menuItem.count()) > 0;
  if (hasContent) {
    console.info('Sample content already present — skipping (run "npm run db:reset" for a fresh database).');
  } else {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: users[0].email } });
    console.info('Seeding menu…');
    const menu = await seedMenu();
    console.info('Seeding tables, customers & reservations…');
    const n = await seedReservations();
    console.info(`  ${n} reservations`);
    console.info('Seeding events, promotions, inventory, gallery…');
    await seedEvents();
    await seedPromotions();
    await seedInventory(admin.id);
    await seedGallery();
    await seedMessages();
    if (process.env.SEED_DEMO_SALES !== 'false') {
      console.info('Seeding demo POS sales (source = "demo")…');
      await seedSales(menu);
    }
    await seedActivity(admin.id);
  }

  console.info('\nDone. Sign in at /admin/login with:');
  for (const u of users) console.info(`  ${u.role.padEnd(12)} ${u.email}  /  ${u.password}`);
  console.info('Change these passwords immediately in a real deployment.\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

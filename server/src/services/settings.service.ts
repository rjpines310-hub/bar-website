import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { TIME_RE } from '../lib/time';

const url = z.string().trim().max(500).url().or(z.literal(''));
const imageRef = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || v.startsWith('/uploads/') || /^https?:\/\//.test(v), 'Must be an uploaded image or URL');

export const settingSchemas = {
  general: z.object({
    name: z.string().trim().min(2).max(80),
    tagline: z.string().trim().max(160),
    shortDescription: z.string().trim().max(400),
    legalDrinkingAge: z.coerce.number().int().min(16).max(25),
    currency: z.string().trim().length(3).toUpperCase(),
    locale: z.string().trim().min(2).max(10),
  }),
  hero: z.object({
    eyebrow: z.string().trim().max(80),
    title: z.string().trim().min(2).max(120),
    subtitle: z.string().trim().max(300),
    imageUrl: imageRef,
    videoUrl: url,
  }),
  about: z.object({
    heading: z.string().trim().min(2).max(140),
    body: z.string().trim().max(3000),
    imageUrl: imageRef,
    secondaryImageUrl: imageRef,
    highlights: z.array(z.object({ value: z.string().trim().max(20), label: z.string().trim().max(60) })).max(4),
  }),
  contact: z.object({
    addressLine: z.string().trim().max(160),
    city: z.string().trim().max(120),
    phone: z.string().trim().max(40),
    email: z.string().trim().email().or(z.literal('')),
    mapQuery: z.string().trim().max(200),
    directions: z.string().trim().max(400),
  }),
  hours: z.object({
    days: z
      .array(
        z.object({
          day: z.number().int().min(0).max(6),
          closed: z.boolean(),
          open: z.string().regex(TIME_RE, 'Use HH:MM'),
          close: z.string().regex(TIME_RE, 'Use HH:MM'),
        }),
      )
      .length(7),
    note: z.string().trim().max(200),
  }),
  social: z.object({
    instagram: url,
    facebook: url,
    tiktok: url,
    x: url,
    spotify: url,
  }),
  announcement: z.object({
    enabled: z.boolean(),
    message: z.string().trim().max(200),
    linkLabel: z.string().trim().max(40),
    linkUrl: z.string().trim().max(300),
  }),
  reservations: z.object({
    enabled: z.boolean(),
    durationMinutes: z.coerce.number().int().min(30).max(360),
    slotIntervalMinutes: z.coerce.number().int().refine((v) => [15, 30, 60].includes(v), 'Use 15, 30 or 60'),
    maxPartySize: z.coerce.number().int().min(1).max(50),
    leadTimeMinutes: z.coerce.number().int().min(0).max(2880),
    maxAdvanceDays: z.coerce.number().int().min(1).max(365),
    lastSeatingMinutesBeforeClose: z.coerce.number().int().min(0).max(240),
    autoConfirm: z.boolean(),
    policy: z.string().trim().max(600),
  }),
  seo: z.object({
    title: z.string().trim().max(70),
    description: z.string().trim().max(170),
    ogImage: imageRef,
  }),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type Settings = { [K in SettingKey]: z.infer<(typeof settingSchemas)[K]> };
export const SETTING_KEYS = Object.keys(settingSchemas) as SettingKey[];

const day = (d: number, open: string, close: string, closed = false) => ({ day: d, open, close, closed });

export const DEFAULT_SETTINGS: Settings = {
  general: {
    name: 'The Gilded Hour',
    tagline: 'Where the night pours slowly.',
    shortDescription:
      'A candlelit cocktail lounge in Poblacion, Makati — seasonal signatures, rare spirits and late-night sound.',
    legalDrinkingAge: 18,
    currency: 'PHP',
    locale: 'en-PH',
  },
  hero: {
    eyebrow: 'Poblacion · Makati · Est. 2019',
    title: 'Where the night pours slowly.',
    subtitle:
      'Seasonal cocktails built from Philippine botanicals, a back bar of rare spirits, and a room that glows long after midnight.',
    imageUrl: 'https://images.unsplash.com/photo-1597290282695-edc43d0e7129?w=2000&q=80&auto=format&fit=crop',
    videoUrl: '',
  },
  about: {
    heading: 'A bar built around the slow pour.',
    body:
      'The Gilded Hour began with a simple idea: the best drinks are never rushed. Our bartenders work from a back bar of more than two hundred spirits, house-made cordials and a seasonal larder of calamansi, pandan, batwan and cacao from Philippine farms.\n\nBy day the room is quiet amber and leather. After ten the lights dip, the records come out, and Poblacion finds its way upstairs.',
    imageUrl: 'https://images.unsplash.com/photo-1543007630-9710e4a00a20?w=1400&q=80&auto=format&fit=crop',
    secondaryImageUrl: 'https://images.unsplash.com/photo-1607622750671-6cd9a99eabd1?w=1000&q=80&auto=format&fit=crop',
    highlights: [
      { value: '200+', label: 'Spirits on the back bar' },
      { value: '14', label: 'Seasonal signatures' },
      { value: '2AM', label: 'Last call, Thu–Sat' },
    ],
  },
  contact: {
    addressLine: '5/F, 48 Polaris Street, Poblacion',
    city: 'Makati City, 1210 Metro Manila',
    phone: '+63 917 555 0148',
    email: 'hello@thegildedhour.ph',
    mapQuery: 'Polaris Street, Poblacion, Makati City',
    directions: 'Enter through the brass door beside the flower shop and take the lift to the fifth floor.',
  },
  hours: {
    days: [
      day(0, '17:00', '00:00'),
      day(1, '17:00', '00:00', true),
      day(2, '17:00', '00:00'),
      day(3, '17:00', '00:00'),
      day(4, '17:00', '02:00'),
      day(5, '17:00', '02:00'),
      day(6, '16:00', '02:00'),
    ],
    note: 'Kitchen closes one hour before last call.',
  },
  social: {
    instagram: 'https://instagram.com/',
    facebook: 'https://facebook.com/',
    tiktok: 'https://tiktok.com/',
    x: '',
    spotify: 'https://open.spotify.com/',
  },
  announcement: {
    enabled: true,
    message: 'Golden Hour every Tue–Fri, 5–7PM: signature cocktails at ₱290.',
    linkLabel: 'See promotions',
    linkUrl: '/events#promotions',
  },
  reservations: {
    enabled: true,
    durationMinutes: 120,
    slotIntervalMinutes: 30,
    maxPartySize: 12,
    leadTimeMinutes: 60,
    maxAdvanceDays: 60,
    lastSeatingMinutesBeforeClose: 60,
    autoConfirm: false,
    policy:
      'Tables are held for 15 minutes past the booking time. Smart casual attire. Guests must be of legal drinking age. Parties larger than 12 — please contact us for private hire.',
  },
  seo: {
    title: 'The Gilded Hour — Cocktail Lounge in Poblacion, Makati',
    description:
      'Seasonal craft cocktails, rare spirits, DJ nights and live jazz in Poblacion, Makati. Reserve a table at The Gilded Hour.',
    ogImage: 'https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?w=1200&q=80&auto=format&fit=crop',
  },
};

/** Returns all settings with stored values merged over defaults. */
export async function getAllSettings(): Promise<Settings> {
  const rows = await prisma.websiteSetting.findMany();
  const out = structuredClone(DEFAULT_SETTINGS) as Record<string, unknown>;
  for (const row of rows) {
    if (row.key in settingSchemas) {
      const key = row.key as SettingKey;
      const merged = { ...(DEFAULT_SETTINGS[key] as object), ...(row.value as object) };
      const parsed = settingSchemas[key].safeParse(merged);
      out[key] = parsed.success ? parsed.data : DEFAULT_SETTINGS[key];
    }
  }
  return out as Settings;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<Settings[K]> {
  const row = await prisma.websiteSetting.findUnique({ where: { key } });
  if (!row) return DEFAULT_SETTINGS[key];
  const parsed = settingSchemas[key].safeParse({ ...(DEFAULT_SETTINGS[key] as object), ...(row.value as object) });
  return (parsed.success ? parsed.data : DEFAULT_SETTINGS[key]) as Settings[K];
}

export async function saveSetting<K extends SettingKey>(key: K, value: Settings[K]) {
  await prisma.websiteSetting.upsert({
    where: { key },
    create: { key, value: value as Prisma.InputJsonValue },
    update: { value: value as Prisma.InputJsonValue },
  });
}

import { z } from 'zod';
import { DATE_RE, TIME_RE } from '../lib/time';

const trimmed = (max: number) => z.string().trim().max(max);
const required = (label: string, max = 200) => z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const phone = z
  .string({ required_error: 'Phone is required' })
  .trim()
  .min(7, 'Enter a valid phone number')
  .max(30)
  .regex(/^[+()\d\s-]+$/, 'Enter a valid phone number');
const email = z.string({ required_error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email').max(191);
const imageRef = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith('/uploads/') || /^https?:\/\//.test(v), 'Invalid image URL')
  .optional()
  .nullable()
  .transform((v) => v || null);
const money = z.coerce.number({ invalid_type_error: 'Enter a number' }).min(0, 'Must be 0 or more').max(1_000_000);
const date = z.string().regex(DATE_RE, 'Use YYYY-MM-DD');
const time = z.string().regex(TIME_RE, 'Use HH:MM');

export const seating = z.enum(['NO_PREFERENCE', 'BAR_COUNTER', 'LOUNGE', 'BOOTH', 'TERRACE', 'VIP_ROOM']);
export const reservationStatus = z.enum(['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);

// ───── Auth ─────
export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required').max(200) });
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200)
  .regex(/[A-Za-z]/, 'Include a letter')
  .regex(/\d/, 'Include a number');
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

// ───── Public ─────
export const reservationCreateSchema = z.object({
  name: required('Name', 120),
  email,
  phone,
  date,
  time,
  partySize: z.coerce.number().int().min(1, 'At least 1 guest').max(50),
  seatingPreference: seating.default('NO_PREFERENCE'),
  specialRequests: trimmed(1000).optional(),
  occasion: trimmed(60).optional(),
  marketingOptIn: z.boolean().optional(),
  ageConfirmed: z.literal(true, { errorMap: () => ({ message: 'Please confirm all guests are of legal drinking age' }) }),
});

export const reservationLookupSchema = z.object({ code: required('Reference', 20), email });
export const reservationCancelSchema = reservationLookupSchema.extend({ reason: trimmed(255).optional() });

export const availabilityQuery = z.object({
  date,
  partySize: z.coerce.number().int().min(1).max(50),
  seatingPreference: seating.default('NO_PREFERENCE'),
});

export const contactSchema = z.object({
  name: required('Name', 120),
  email,
  phone: z.string().trim().max(30).optional(),
  subject: required('Subject', 160),
  message: required('Message', 4000).pipe(z.string().min(10, 'Please write at least 10 characters')),
  website: z.string().max(0).optional(), // honeypot — must be empty
});

export const eventInquirySchema = z.object({
  name: required('Name', 120),
  email,
  phone: z.string().trim().max(30).optional(),
  guests: z.coerce.number().int().min(1).max(100),
  message: trimmed(2000).optional(),
});

// ───── Admin: menu ─────
export const categorySchema = z.object({
  name: required('Name', 80),
  description: optionalText(500),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const menuItemSchema = z.object({
  categoryId: z.coerce.number().int().positive('Choose a category'),
  name: required('Name', 120),
  description: required('Description', 2000),
  ingredients: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  price: money,
  abv: z.coerce.number().min(0).max(100).optional().nullable(),
  volumeMl: z.coerce.number().int().min(0).max(5000).optional().nullable(),
  imageUrl: imageRef,
  imagePublicId: z.string().max(300).optional().nullable(),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isBestseller: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});
export const menuItemPatchSchema = z.object({
  isAvailable: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isBestseller: z.boolean().optional(),
});

// ───── Admin: reservations & tables ─────
export const adminReservationCreateSchema = reservationCreateSchema.omit({ ageConfirmed: true }).extend({
  phone,
  tableId: z.coerce.number().int().positive().optional().nullable(),
  status: reservationStatus.optional(),
  source: z.enum(['admin', 'phone', 'walk-in']).default('phone'),
  internalNotes: trimmed(2000).optional(),
});

export const reservationUpdateSchema = z.object({
  status: reservationStatus.optional(),
  tableId: z.coerce.number().int().positive().nullable().optional(),
  internalNotes: optionalText(2000),
  cancelReason: optionalText(255),
  date: date.optional(),
  time: time.optional(),
  partySize: z.coerce.number().int().min(1).max(50).optional(),
  seatingPreference: seating.optional(),
  specialRequests: optionalText(1000),
  guestName: trimmed(120).min(1).optional(),
  phone: phone.optional(),
});

export const tableSchema = z
  .object({
    label: required('Label', 20),
    area: z.enum(['BAR_COUNTER', 'LOUNGE', 'BOOTH', 'TERRACE', 'VIP_ROOM']),
    minCapacity: z.coerce.number().int().min(1).max(50).default(1),
    capacity: z.coerce.number().int().min(1, 'At least 1 seat').max(50),
    isActive: z.boolean().default(true),
    notes: optionalText(255),
  })
  .refine((t) => t.minCapacity <= t.capacity, { message: 'Minimum cannot exceed capacity', path: ['minCapacity'] });

// ───── Admin: events & promotions ─────
export const eventSchema = z
  .object({
    title: required('Title', 140),
    type: z.enum(['DJ_NIGHT', 'LIVE_MUSIC', 'TASTING', 'HAPPY_HOUR', 'THEME_NIGHT', 'PRIVATE', 'SPECIAL']),
    summary: required('Summary', 280),
    description: required('Description', 6000),
    performer: optionalText(120),
    startAt: z.coerce.date({ invalid_type_error: 'Invalid start' }),
    endAt: z.coerce.date({ invalid_type_error: 'Invalid end' }),
    posterUrl: imageRef,
    posterPublicId: z.string().max(300).optional().nullable(),
    coverCharge: money.optional().nullable(),
    capacity: z.coerce.number().int().min(1).max(5000).optional().nullable(),
    isPublished: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
  })
  .refine((e) => e.endAt > e.startAt, { message: 'End must be after start', path: ['endAt'] });

export const inquiryStatusSchema = z.object({ status: z.enum(['NEW', 'CONTACTED', 'CONFIRMED', 'CLOSED']) });

export const promotionSchema = z
  .object({
    title: required('Title', 140),
    description: required('Description', 2000),
    discountType: z.enum(['PERCENTAGE', 'FIXED_AMOUNT', 'BUY_ONE_GET_ONE', 'SPECIAL_PRICE']),
    discountValue: money.optional().nullable(),
    startDate: date,
    endDate: date,
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    startTime: time.optional().nullable().or(z.literal('').transform(() => null)),
    endTime: time.optional().nullable().or(z.literal('').transform(() => null)),
    imageUrl: imageRef,
    imagePublicId: z.string().max(300).optional().nullable(),
    appliesToAll: z.boolean().default(false),
    categoryIds: z.array(z.number().int().positive()).default([]),
    itemIds: z.array(z.number().int().positive()).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((p) => p.endDate >= p.startDate, { message: 'End date must be on or after start date', path: ['endDate'] })
  .refine((p) => p.discountType === 'BUY_ONE_GET_ONE' || (p.discountValue ?? 0) > 0, {
    message: 'Enter a discount value',
    path: ['discountValue'],
  })
  .refine((p) => p.discountType !== 'PERCENTAGE' || (p.discountValue ?? 0) <= 100, {
    message: 'Percentage cannot exceed 100',
    path: ['discountValue'],
  })
  .refine((p) => !!p.startTime === !!p.endTime, { message: 'Set both start and end time, or neither', path: ['endTime'] })
  .refine((p) => p.appliesToAll || p.categoryIds.length > 0 || p.itemIds.length > 0, {
    message: 'Choose categories or items, or apply to the whole menu',
    path: ['categoryIds'],
  });

// ───── Admin: inventory ─────
export const inventoryItemSchema = z.object({
  name: required('Name', 120),
  sku: required('SKU', 40).transform((s) => s.toUpperCase()),
  category: z.enum(['SPIRIT', 'LIQUEUR', 'BEER', 'WINE', 'MIXER', 'SYRUP', 'GARNISH', 'FOOD', 'SUPPLY']),
  unit: required('Unit', 20),
  minLevel: z.coerce.number().min(0).max(1_000_000),
  costPerUnit: money.optional().nullable(),
  supplier: optionalText(120),
  isActive: z.boolean().default(true),
});
export const inventoryCreateSchema = inventoryItemSchema.extend({
  quantity: z.coerce.number().min(0).max(1_000_000).default(0),
});
export const stockAdjustSchema = z.object({
  type: z.enum(['RESTOCK', 'USAGE', 'WASTE', 'ADJUSTMENT', 'RETURN']),
  quantity: z.coerce.number({ invalid_type_error: 'Enter a number' }).min(0, 'Must be 0 or more').max(1_000_000),
  reason: trimmed(255).optional(),
});

// ───── Admin: customers, staff, roles ─────
export const customerUpdateSchema = z.object({
  name: trimmed(120).min(1).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  isVip: z.boolean().optional(),
  notes: optionalText(4000),
  marketingOptIn: z.boolean().optional(),
});

export const userCreateSchema = z.object({
  name: required('Name', 120),
  email,
  password: passwordSchema,
  roleId: z.coerce.number().int().positive('Choose a role'),
  phone: z.string().trim().max(30).optional().nullable(),
  position: optionalText(80),
  isActive: z.boolean().default(true),
});
export const userUpdateSchema = userCreateSchema.partial().extend({ password: passwordSchema.optional().or(z.literal('').transform(() => undefined)) });

export const roleSchema = z.object({
  name: required('Name', 50),
  description: optionalText(255),
  permissions: z.array(z.string()).default([]),
});

// ───── Admin: gallery & messages ─────
export const galleryImageSchema = z.object({
  title: required('Title', 140),
  alt: optionalText(200),
  url: z.string().trim().refine((v) => v.startsWith('/uploads/') || /^https?:\/\//.test(v), 'Upload an image'),
  publicId: z.string().max(300).optional().nullable(),
  category: z.enum(['INTERIOR', 'COCKTAILS', 'FOOD', 'EVENTS']),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isPublished: z.boolean().default(true),
});
export const messageStatusSchema = z.object({ status: z.enum(['NEW', 'READ', 'ARCHIVED']) });

// ───── POS ─────
export const posSaleSchema = z.object({
  externalId: required('externalId', 80),
  paidAt: z.coerce.date(),
  guests: z.coerce.number().int().min(0).max(500).optional(),
  discount: money.default(0),
  items: z
    .array(
      z.object({
        menuItemId: z.coerce.number().int().positive().optional(),
        sku: z.string().optional(),
        name: required('name', 120),
        quantity: z.coerce.number().int().min(1).max(1000),
        unitPrice: money,
      }),
    )
    .min(1),
});

export const rangeQuery = z.object({
  from: date.optional(),
  to: date.optional(),
  format: z.enum(['json', 'csv']).default('json'),
});

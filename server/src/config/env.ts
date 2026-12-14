import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true } as dotenv.DotenvConfigOptions);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  PUBLIC_SITE_URL: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /** Venue UTC offset, e.g. "+08:00" for Manila. Used to convert local booking times to instants. */
  VENUE_UTC_OFFSET: z.string().regex(/^[+-]\d{2}:\d{2}$/).default('+08:00'),

  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default('gilded-hour'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('The Gilded Hour <no-reply@localhost>'),
  NOTIFY_EMAIL: z.string().optional(),

  POS_API_KEY: z.string().optional(),

  /** Public demo: shows one-click sign-in buttons for the accounts below. Never enable for a real venue. */
  DEMO_LOGINS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  DEMO_LOGIN_EMAILS: z.string().default('admin@thegildedhour.ph,manager@thegildedhour.ph,staff@thegildedhour.ph'),
});

// On Vercel, default the public URLs to the deployment's own domain.
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
if (vercelUrl) {
  process.env.CLIENT_URL ??= `https://${vercelUrl}`;
  process.env.PUBLIC_SITE_URL ??= `https://${vercelUrl}`;
}

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration — see server/.env.example');
}

const e = parsed.data;

export const env = {
  ...e,
  isProd: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  cookieSecure: e.COOKIE_SECURE ?? e.NODE_ENV === 'production',
  cloudinaryEnabled: Boolean(e.CLOUDINARY_CLOUD_NAME && e.CLOUDINARY_API_KEY && e.CLOUDINARY_API_SECRET),
  smtpEnabled: Boolean(e.SMTP_HOST),
  uploadDir: path.resolve(__dirname, '../../uploads'),
  /** Serverless hosts (Vercel) have no persistent disk — uploads need Cloudinary there. */
  isServerless: Boolean(process.env.VERCEL),
  demoEmails: e.DEMO_LOGIN_EMAILS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
};

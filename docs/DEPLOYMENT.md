# Deployment Guide

In production a single Node process serves the API under `/api`, uploaded files under `/uploads` (when Cloudinary isn't used) and the built React site with SPA fallback. All you need is one Node host, one PostgreSQL database and HTTPS in front.

## 1. Pre-flight checklist

- [ ] PostgreSQL 13+ provisioned. Its user must be allowed to run `CREATE EXTENSION btree_gist` the first time migrations run. On managed providers (Neon, Supabase, RDS, Cloud SQL) this extension is allow-listed.
- [ ] `server/.env` (or the host's environment variables) set with:
  - `NODE_ENV=production`
  - `DATABASE_URL`
  - a new random `JWT_SECRET` of 32+ characters
  - `CLIENT_URL` and `PUBLIC_SITE_URL` set to your public origin, e.g. `https://thegildedhour.ph`
- [ ] HTTPS terminated in front of the app (reverse proxy or platform). The session cookie is `Secure` in production and won't be sent over plain HTTP.
- [ ] `SMTP_*` and `NOTIFY_EMAIL` configured so guests get confirmations and staff get alerts.
- [ ] Cloudinary configured (recommended), or a persistent volume mounted at `server/uploads`.
- [ ] Seeded demo accounts and sample data removed, or production seeded fresh (see §4).

## 2. Build and run on a VM (Ubuntu + Nginx + systemd)

```bash
# on the server
git clone <repo> /srv/gilded-hour && cd /srv/gilded-hour
npm ci
npm run build                 # server → server/dist, client → client/dist
npm run db:deploy             # apply migrations
npm run db:seed               # roles, permissions, settings (+ sample content if the menu is empty)
npm run create-admin -w server -- --email you@yourbar.ph --name "Owner" --password "<strong password>"
```

`/etc/systemd/system/gilded-hour.service`:

```ini
[Unit]
Description=The Gilded Hour
After=network.target

[Service]
WorkingDirectory=/srv/gilded-hour/server
EnvironmentFile=/srv/gilded-hour/server/.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

Nginx, with TLS from certbot:

```nginx
server {
  server_name thegildedhour.ph;
  client_max_body_size 6m;            # a little above MAX_UPLOAD_MB
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  listen 443 ssl; # managed by certbot
}
```

The app trusts one proxy hop, so rate limits and the activity log see the real client IP. Don't expose port 4000 to the internet directly.

## 3. Platforms (Render, Railway, Fly.io and similar)

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run build` |
| Release / pre-deploy command | `npm run db:deploy` |
| Start command | `npm start` |
| Environment | Everything in §1, plus `PORT` if the platform injects one (the app reads it) |

Platform disks are usually ephemeral, so use Cloudinary for uploads.

### Docker (optional)

```dockerfile
FROM node:22-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app .
EXPOSE 4000
CMD ["sh", "-c", "npm run db:deploy && npm start"]
```

`prisma` is a dev dependency. If you prune dev dependencies, run `db:deploy` from the build stage or a one-off job instead of from `CMD`.

## 4. Going live with your own data

1. Deploy, run `db:deploy`, then `db:seed`. The seed writes the permission catalogue, roles and default settings, plus sample content while the menu is empty.
2. To start with a clean venue, delete the sample content in the admin (menu, events, promotions, gallery, sample guests and bookings). Alternatively, seed a staging database, export only what you want to keep, and import it into production.
3. In **Roles**, either delete or deactivate the seeded Manager and Staff accounts, or reset their passwords.
4. Set your real details in **Site content**: address, phone, hours, socials, SEO and booking rules.
5. Upload real photography. Any Unsplash placeholders still in use should be replaced before launch.

## 5. Security notes

- Passwords are hashed with bcrypt (cost 12).
- Sessions are JWTs in an httpOnly, `SameSite=Strict` cookie, revoked server-side through `token_version`.
- Rate limits apply to login, booking, contact, enquiries and POS ingestion.
- Helmet sets a strict Content-Security-Policy in production (self, Google Fonts, Unsplash, Cloudinary and the Google Maps embed), plus HSTS and frame protections.
  - The CSP includes `upgrade-insecure-requests`, so always serve production over HTTPS.
  - If you load assets from another CDN, add it to the CSP in `server/src/app.ts`.
- Uploads are checked by file signature, not only by extension.
- CSV exports neutralise spreadsheet formula injection.
- The contact form has a honeypot field, and every public form is validated server-side with Zod.

## 6. Operations

**Backups.** Schedule `pg_dump -Fc "$DATABASE_URL" > gilded-$(date +%F).dump` and keep copies off the server. If you use local uploads, back up `server/uploads/` as well.

**Health check.** `GET /api/health` returns `200 { ok: true }`.

**Logs.** The process writes HTTP access logs to stdout. Without SMTP configured, outgoing emails are logged there too.

**Upgrading.**

```bash
git pull && npm ci && npm run build && npm run db:deploy
sudo systemctl restart gilded-hour
```

**Time zone.** Booking maths uses `VENUE_UTC_OFFSET` (+08:00), so it doesn't depend on the server's TZ. The Philippines has no daylight-saving time. For a venue in a DST zone, the fixed offset would need to become a zone-aware implementation.

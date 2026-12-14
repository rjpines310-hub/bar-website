# The Gilded Hour — Bar Website & Management System

A full-stack platform for a premium cocktail bar in Poblacion, Makati. It has two parts that share one API and one PostgreSQL database:

- **Customer website**: home, digital menu, table reservations, events and promotions, gallery, contact, age gate, cookie notice and SEO.
- **Back-of-house dashboard** (`/admin`): reservations and floor plan, menu, events, promotions, inventory, customers, reports with CSV export, staff and role-based permissions, and website content.

| Layer | Stack |
|---|---|
| Frontend | React 18, TypeScript, Vite 6, Tailwind CSS v4, TanStack Query, React Router, Recharts, Lucide |
| Backend | Node.js, TypeScript, Express 5 (MVC), Zod validation, JWT (httpOnly cookie) |
| Database | PostgreSQL (13+; developed on 18), Prisma ORM |
| Media | Cloudinary (optional; falls back to local disk) |
| Email | Any SMTP server through Nodemailer (optional; falls back to console output) |

More docs: [API reference](docs/API.md) · [Database schema](docs/DATABASE.md) · [Deployment guide](docs/DEPLOYMENT.md)

---

## 1. Requirements

- Node.js **20.19+** (developed on Node 24) and npm 10+
- PostgreSQL **13+**, plus a database user that can create databases. Migrations enable the `btree_gist` extension, which ships with PostgreSQL.

## 2. Installation

```bash
git clone <repo> && cd BarWebsite
npm install            # installs both workspaces (server + client)
```

npm 11 asks for approval before running package install scripts. This repo pre-approves the scripts it needs (Prisma and esbuild) in `allowScripts` in the root `package.json`. If npm still warns, run `npm install-scripts approve` and confirm.

## 3. Configure environment

```bash
cp server/.env.example server/.env      # already present if you cloned the generated project
```

You must set at least these in `server/.env`:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | e.g. `postgresql://postgres:YOUR_PASSWORD@localhost:5432/gilded_hour?schema=public`. Prisma creates the database if it doesn't exist. |
| `JWT_SECRET` | 32+ random characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |

Optional settings:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `CLIENT_URL` | `http://localhost:5173` | CORS allow-list (comma-separated) |
| `PUBLIC_SITE_URL` | `CLIENT_URL` | Absolute links in emails and the sitemap |
| `VENUE_UTC_OFFSET` | `+08:00` | Venue time zone (Manila). Booking times are interpreted in this offset. |
| `JWT_EXPIRES_IN` | `8h` | Staff session length |
| `COOKIE_SECURE` | `true` in production | Send the session cookie over HTTPS only |
| `CLOUDINARY_*` | (empty) | Set all three to store uploads on Cloudinary. Otherwise files go to `server/uploads/`. |
| `MAX_UPLOAD_MB` | `5` | Upload size limit |
| `SMTP_*`, `SMTP_FROM` | (empty) | Outgoing mail. Without `SMTP_HOST`, emails are printed to the API console. |
| `NOTIFY_EMAIL` | (empty) | Staff inbox for new-booking and event-enquiry alerts |
| `POS_API_KEY` | (empty) | Enables `POST /api/pos/sales` (see §8) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_DEMO_SALES` | see below | Seed overrides |

The client has its own optional settings in `client/.env` (see `client/.env.example`):

- `API_PROXY_TARGET` is where the Vite dev server proxies `/api`. Default `http://localhost:4000`.
- `VITE_VENUE_TIMEZONE` is the IANA zone used to display times. Default `Asia/Manila`.

## 4. Database: migrate and seed

```bash
npm run db:deploy      # apply migrations (use db:migrate during schema development)
npm run db:seed        # roles, permissions, admin accounts, sample content
```

The seed is deterministic and safe to re-run:

- Roles, permissions, settings and staff accounts are upserted.
- Sample content (menu, tables, customers, reservations, events, promotions, inventory, gallery, demo sales) is inserted only while the menu is empty.
- Set `SEED_DEMO_SALES=false` to skip the demo POS sales.

`npm run db:reset` drops everything, re-migrates and re-seeds. It is for development only.

### Seeded sign-ins (change these immediately)

| Role | Email | Password |
|---|---|---|
| Super Admin | `admin@thegildedhour.ph` | `GildedHour#2026` |
| Manager | `manager@thegildedhour.ph` | `Manager#2026` |
| Staff | `staff@thegildedhour.ph` | `Staff#20261` |

Sample guests use `@example.com` addresses. Before launch, delete the sample data or start from a fresh database seeded only with your own content.

## 5. Run in development

```bash
npm run dev
```

- Website: <http://localhost:5173>
- Admin: <http://localhost:5173/admin>
- API: <http://localhost:4000/api/health>

Vite proxies `/api`, `/uploads`, `/sitemap.xml` and `/robots.txt` to the API, so the browser sees a single origin and the session cookie works without any CORS setup.

If port 4000 or 5173 is already in use, change `PORT` in `server/.env`, then point Vite at it with `API_PROXY_TARGET=http://localhost:<port>` in `client/.env`. If 5173 is busy, Vite picks the next free port by itself.

## 6. Admin setup

Create a Super Admin without the seed (for example in production):

```bash
npm run create-admin -w server -- --email you@yourbar.ph --name "Your Name" --password "A-strong-passw0rd"
```

Re-running it for an existing email promotes that user to Super Admin and resets the password.

**Roles & permissions** (`/admin/roles`):

- **Super Admin** is a locked system role that always holds every permission.
- **Manager** and **Staff** are editable defaults. You can create further roles from any combination of the 18 permissions: `dashboard.view`, `menu.view|manage`, `reservations.view|manage`, `tables.manage`, `events.manage`, `promotions.manage`, `inventory.view|manage`, `customers.view|manage`, `reports.view`, `content.manage`, `messages.manage`, `staff.manage`, `roles.manage`, `activity.view`.
- Permission changes take effect on the next request.
- Resetting a password, deactivating a user or changing their role signs that user out everywhere.
- The last active Super Admin can't be deleted, deactivated or demoted.

**Website content** (`/admin/content`) holds the homepage banner, about section, announcement bar, contact details, business hours, social links, booking rules (duration, slot interval, lead time, auto-confirm, maximum party size) and SEO defaults.

## 7. Testing

The integration tests run the real API against a **disposable** database, never your main one:

```bash
# one-time: create, migrate and seed a throwaway database
DATABASE_URL="postgresql://postgres:PASS@localhost:5432/gilded_hour_test?schema=public" npx -w server prisma migrate reset --force

# run the tests
TEST_DATABASE_URL="postgresql://postgres:PASS@localhost:5432/gilded_hour_test?schema=public" npm test
```

The suite covers:

- availability and booking validation
- concurrency (5 simultaneous requests for the last table → exactly one succeeds)
- the database-level overlap constraint
- guest lookup and cancel
- auth, RBAC (401/403)
- inventory guards
- reports and CSV export

`npm run typecheck` checks both workspaces.

## 8. POS integration

Point your POS's "sale closed" webhook at `POST /api/pos/sales` with the header `x-api-key: <POS_API_KEY>`. The request body is described in [docs/API.md](docs/API.md#pos).

Sales are idempotent by `externalId`: a retried webhook returns `200 {duplicate: true}` and is not counted twice. Line items are matched to menu items by `menuItemId` or by name. Revenue then appears on the dashboard and in **Reports → Sales**.

## 9. How reservations work

- **Slots** come from business hours, the slot interval and the last-seating cutoff. A booking after midnight belongs to the previous night's service, so 1 AM on Saturday counts as Friday night.
- **Tables** are assigned automatically, best fit first: the smallest table that seats the party, in the preferred area if one was chosen. Staff can reassign tables from the reservation drawer or on the floor board.
- **Double-booking prevention** works on two levels:
  1. Booking runs in a serializable transaction that retries on conflicts.
  2. A PostgreSQL exclusion constraint (`btree_gist` on `tsrange(start_at, end_at)`) makes overlapping active bookings on the same table impossible, even if application code is bypassed.
- **Statuses** are Pending → Confirmed → Seated → Completed, with Cancelled and No-show branches. Only valid transitions are accepted. Guests can look up and cancel their own bookings using the reference code and email.

## 10. Production

```bash
npm run build          # compiles server → server/dist and client → client/dist
NODE_ENV=production npm start
```

In production the API also serves the built website, with SPA fallback, a strict CSP and HSTS. The full checklist (HTTPS, reverse proxy, backups, Docker/PaaS notes) is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project structure

```
server/
  prisma/            schema.prisma, migrations/, seed.ts
  src/
    config/          env validation
    constants/       permission catalogue and default roles
    controllers/     request handlers (one per domain)
    middleware/      auth & RBAC, validation, uploads, error handling
    routes/          the API route table
    services/        reservations, inventory, settings, storage, mail, activity log
    validators/      Zod schemas
    lib/             prisma client, time-zone helpers, errors, utils
  tests/             Vitest + Supertest integration tests
client/
  src/
    pages/site/      public website
    pages/admin/     back-of-house dashboard (lazy-loaded)
    components/      ui/ primitives, site/ and admin/ building blocks
    context/         settings, auth, toasts
    lib/             API client, formatting, types, hooks
docs/                API, database and deployment guides
```

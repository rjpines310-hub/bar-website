# Database Schema

The database is PostgreSQL, managed by Prisma. The source of truth is [`server/prisma/schema.prisma`](../server/prisma/schema.prisma), and the SQL history lives in `server/prisma/migrations/`.

Naming and storage conventions:

- Tables use `snake_case` names.
- Money is stored as `Decimal(10,2)`.
- Timestamps are stored in UTC.
- A reservation's `date` and `time` hold the venue-local service date and the booked time as `HH:MM`.

## Entity overview

```
roles ─┬─< role_permissions >── permissions
       └─< users ──< activity_logs

menu_categories ──< menu_items ──< sale_items >── sales
        │                 │
        └─< promotion_categories >── promotions ──< promotion_items >─┘

customers ──< reservations >── tables
events ──< event_inquiries
inventory_items ──< inventory_transactions >── users
website_settings · gallery_images · contact_messages
```

## Tables

| Table | Purpose | Notable columns and constraints |
|---|---|---|
| `roles` | Permission sets | `name` unique; `is_system` locks the Super Admin role |
| `permissions` | Catalogue of 18 permission keys | `key` unique; `group` and `label` for the UI |
| `role_permissions` | Role ↔ permission join | Composite primary key |
| `users` | Staff accounts | `email` unique; bcrypt `password_hash`; `token_version` (incrementing it revokes sessions); `is_active`; `last_login_at` |
| `menu_categories` | Menu sections | `name` and `slug` unique; `sort_order`; `is_active` |
| `menu_items` | Drinks and food | `slug` unique; `price ≥ 0`; `ingredients[]`; `tags[]`; `abv`; `volume_ml`; `is_available`, `is_featured`, `is_bestseller`; `view_count`; image URL and public id |
| `tables` | Physical tables | `label` unique; `area` enum; `min_capacity ≤ capacity` (CHECK); `is_active` |
| `customers` | Guests, keyed by email | `email` unique; `is_vip`; `notes`; `marketing_opt_in` |
| `reservations` | Bookings | `code` unique (`GH-XXXXXX`); `date`; `time`; `start_at` and `end_at` (UTC); `party_size > 0`; `seating_preference`; `status`; `source`; table FK; customer FK; confirmation and cancellation timestamps |
| `events` | DJ nights, live music, tastings and so on | `slug` unique; `type` enum; `start_at < end_at` (CHECK); `cover_charge`; `capacity`; `is_published`; `is_featured` |
| `event_inquiries` | Enquiries about events and private hire | `status`: NEW, CONTACTED, CONFIRMED or CLOSED |
| `promotions` | Happy hours and offers | `discount_type`; `discount_value`; `start_date ≤ end_date` (CHECK); `days_of_week int[]`; optional time window; `applies_to_all` |
| `promotion_categories`, `promotion_items` | What a promotion applies to | Composite primary keys |
| `inventory_items` | Stock levels | `sku` unique; `category`; `unit`; `quantity`; `min_level`; `cost_per_unit`; `supplier` |
| `inventory_transactions` | Every stock movement | `type` (RESTOCK, USAGE, WASTE, ADJUSTMENT, RETURN); `quantity_change`; `quantity_after`; `reason`; `user_id` |
| `sales`, `sale_items` | POS revenue | `external_id` unique (makes ingestion idempotent); `paid_at`; subtotal, discount and total; `source` (`pos`, or `demo` for seeded data) |
| `website_settings` | Editable site content | `key` is the primary key; `value` is jsonb, validated per key by the API |
| `gallery_images` | Gallery photos | `category`; `sort_order`; `is_published` |
| `contact_messages` | Contact form submissions | `status`: NEW, READ or ARCHIVED |
| `activity_logs` | Audit trail | `action`; `entity_type` and `entity_id`; `summary`; `user_id` (null for guest actions); `ip` |

## Integrity guarantees in the database

These rules hold even if application code is bypassed. They are defined in migration `20261108133200_reservation_overlap_guard`:

- **No double-booking:** the exclusion constraint `reservations_no_table_overlap`, using `btree_gist`:
  ```sql
  EXCLUDE USING gist (table_id WITH =, tsrange(start_at, end_at, '[)') WITH &&)
  WHERE (table_id IS NOT NULL AND status IN ('PENDING','CONFIRMED','SEATED'))
  ```
  Cancelled, completed and no-show bookings release the table. The API turns a violation into an HTTP 409.
- **CHECK constraints:**
  - positive party size
  - `end_at > start_at` for reservations and events
  - valid table capacities
  - `end_date ≥ start_date` for promotions
  - non-negative menu prices

## Migrations workflow

| Situation | Command |
|---|---|
| Changing the schema during development | `npm run db:migrate`. Creates a new migration from `schema.prisma` changes and applies it. |
| Production or CI | `npm run db:deploy`. Applies pending migrations only and never prompts. |
| Wiping a local database | `npm run db:reset`. Drops, re-migrates and re-seeds. Development only. |

Hand-written SQL that Prisma can't express, such as exclusion constraints, goes in its own migration created with `npx -w server prisma migrate dev --create-only`.

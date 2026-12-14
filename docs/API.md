# API Reference

The base path is `/api`. Requests and responses are JSON unless noted. Dates are `YYYY-MM-DD` and times are `HH:MM` (24-hour), both in **venue local time** (`VENUE_UTC_OFFSET`). Timestamps are ISO-8601 UTC. Money fields are JSON numbers in the venue currency (PHP).

## Conventions

**Errors** always have this shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please check the highlighted fields.", "fields": { "email": "Enter a valid email" } } }
```

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` / `BAD_REQUEST` | Bad input or an invalid status transition. `fields` maps each field to its message. |
| 401 | `UNAUTHORIZED` | Not signed in, session expired or revoked, or a bad POS key |
| 403 | `FORBIDDEN` | Signed in but missing the required permission |
| 404 | `NOT_FOUND` | No such record or route |
| 409 | `CONFLICT` | Duplicate value, or the table or time is already booked |
| 413 | `FILE_TOO_LARGE` | Upload exceeds `MAX_UPLOAD_MB` |
| 429 | `RATE_LIMITED` | Too many requests (limits per IP, per 15 minutes) |
| 503 | `POS_DISABLED` | `POS_API_KEY` is not configured |

**Pagination.** Paged list endpoints accept `page` (default 1) and `pageSize` (maximum 100) and return:

```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 83, "totalPages": 5 } }
```

**Authentication.**

- `POST /auth/login` sets an httpOnly, `SameSite=Strict` cookie named `gh_session`, scoped to `/api`. Browsers send it automatically.
- The session is revoked server-side when the user's password, role or active status changes.
- Admin routes check permissions per request. An endpoint marked with several permissions accepts **any** of them.

---

## Public

| Method & path | Description |
|---|---|
| `GET /health` | Liveness check: `{ ok, time }` |
| `GET /public/settings` | All website settings (general, hero, about, contact, hours, social, announcement, reservations, seo) |
| `GET /public/menu/categories` | Active categories with `itemCount` |
| `GET /public/menu/items` | Menu items. Query: `q` (searches name, description, ingredients and tags), `category` (slug), `featured=true`, `bestseller=true` |
| `GET /public/menu/items/:slug` | One item plus `related` items |
| `GET /public/events` | Published events. Query: `when=past` (default: upcoming), `limit` (≤ 50) |
| `GET /public/events/:slug` | One event |
| `POST /public/events/:id/inquiries` | Event or private-hire enquiry (10 per 15 min). Body: `{ name, email, phone?, guests, message? }`. Returns 201. |
| `GET /public/promotions` | Active promotions in their date window |
| `GET /public/gallery` | Published images. Query: `category` = `INTERIOR`, `COCKTAILS`, `FOOD` or `EVENTS` |
| `GET /public/reservations/availability` | Query: `date`, `partySize`, `seatingPreference?`. Returns `{ open, slots: [{ time, available }] }` |
| `POST /public/reservations` | Book a table (10 per 15 min). See below. |
| `POST /public/reservations/lookup` | Body: `{ code, email }`. Returns the guest-safe booking view. |
| `POST /public/reservations/cancel` | Body: `{ code, email, reason? }`. Cancels if the booking is still Pending or Confirmed. |
| `POST /public/contact` | Body: `{ name, email, phone?, subject, message, website }`. `website` is a honeypot and must be empty (5 per 15 min). |
| `GET /public/sitemap.xml`, `GET /public/robots.txt` | Also served at `/sitemap.xml` and `/robots.txt` |

### Create a reservation

```http
POST /api/public/reservations
{
  "name": "Ana Cruz", "email": "ana@example.com", "phone": "+63 917 555 0101",
  "date": "2026-11-13", "time": "20:00", "partySize": 4,
  "seatingPreference": "LOUNGE",            // NO_PREFERENCE | BAR_COUNTER | LOUNGE | BOOTH | TERRACE | VIP_ROOM
  "occasion": "Birthday", "specialRequests": "One vegetarian",
  "marketingOptIn": false,
  "ageConfirmed": true                      // required, must be true
}
```

The response is `201` with `{ code, status, date, time, partySize, seatingPreference, guestName, ... }`.

- The status is `PENDING`, or `CONFIRMED` when auto-confirm is on.
- The request is rejected with **409** when no suitable table is free, and with **400** when the time falls outside bookable slots, lead time or the advance window, or the party exceeds the online maximum.
- The guest record is created or updated by email, and confirmation emails are sent.

---

## Auth

| Method & path | Description |
|---|---|
| `POST /auth/login` | `{ email, password }` → `{ user }` and sets the cookie (10 per 15 min) |
| `POST /auth/logout` | Clears the cookie |
| `GET /auth/me` | `{ user: { id, name, email, roleName, permissions[] } }` |
| `POST /auth/change-password` | `{ currentPassword, newPassword }`. The new password needs 10+ characters including a letter and a digit. Other sessions are signed out. |

---

## Admin

All admin routes live under `/api/admin` and require a session. The permission each route needs is in brackets.

### Dashboard & uploads

| | |
|---|---|
| `GET /dashboard` [dashboard.view] | KPIs, tonight's book, covers per day, popular times, outcomes, low stock, sales summary, recent activity |
| `POST /uploads` [menu.manage / events.manage / promotions.manage / content.manage] | `multipart/form-data` with `file` (JPEG, PNG, WebP, GIF or AVIF, checked by magic bytes) and an optional `folder`. Returns `{ url, publicId }`. |

### Reservations & tables

| | |
|---|---|
| `GET /reservations` [reservations.view] | Paged. Query: `q`, `status`, `scope` (`today` / `upcoming` / `past`), `from`, `to`, `tableId`, `sort` (`newest` / `created`). Returns status `counts` as well. |
| `GET /reservations/calendar` [reservations.view] | Query: `from`, `to`, `includeCancelled`. Per-day bookings, covers and pending counts. |
| `GET /reservations/board` [reservations.view] | Query: `date`. Tables with that night's bookings (floor view). |
| `GET /reservations/:id` [reservations.view] | Full booking with customer, table and history |
| `GET /reservations/:id/tables` [reservations.view] | Tables free for this booking's time window |
| `POST /reservations` [reservations.manage] | Staff booking: the public body without `ageConfirmed`, plus `tableId?`, `status?`, `source` (`admin` / `phone` / `walk-in`), `internalNotes?` |
| `PATCH /reservations/:id` [reservations.manage] | Any of `status`, `tableId`, `date`, `time`, `partySize`, `seatingPreference`, `specialRequests`, `internalNotes`, `cancelReason`, `guestName`, `phone`. Invalid status transitions return 400 and table clashes return 409. |
| `DELETE /reservations/:id` [reservations.manage] | Hard delete. Prefer cancelling. |
| `GET /tables` [reservations.view / tables.manage] | All tables |
| `POST /tables`, `PUT /tables/:id`, `DELETE /tables/:id` [tables.manage] | `{ label, area (BAR_COUNTER / LOUNGE / BOOTH / TERRACE / VIP_ROOM), minCapacity, capacity, isActive, notes? }`. A table with bookings can only be deactivated. |

**Status transitions:**

| From | To |
|---|---|
| PENDING | CONFIRMED, SEATED, CANCELLED, NO_SHOW |
| CONFIRMED | PENDING, SEATED, CANCELLED, NO_SHOW |
| SEATED | COMPLETED, CONFIRMED |
| COMPLETED | SEATED (to undo a mistaken completion) |
| CANCELLED | PENDING, CONFIRMED (reopening re-checks that the table is still free) |
| NO_SHOW | CONFIRMED, CANCELLED |

### Menu

| | |
|---|---|
| `GET /menu/categories` [menu.view / menu.manage / promotions.manage] | Categories with item counts |
| `POST /menu/categories`, `PUT /menu/categories/:id` [menu.manage] | `{ name, description?, sortOrder, isActive }` |
| `DELETE /menu/categories/:id` [menu.manage] | Only when the category is empty |
| `GET /menu/items` [menu.view / menu.manage / promotions.manage] | Paged. Query: `q`, `categoryId`, `availability`, `featured`, `sort` |
| `GET /menu/items/:id` [menu.view / menu.manage] | |
| `POST /menu/items`, `PUT /menu/items/:id` [menu.manage] | `{ categoryId, name, description, price, imageUrl?, imagePublicId?, ingredients[], tags[], abv?, volumeMl?, isAvailable, isFeatured, isBestseller, sortOrder }` |
| `PATCH /menu/items/:id` [menu.manage] | Quick toggles: `isAvailable`, `isFeatured`, `isBestseller` |
| `DELETE /menu/items/:id` [menu.manage] | |

### Events & enquiries [events.manage]

`GET /events` (paged; `q`, `when`, `published`) · `GET /events/:id` · `POST /events` · `PUT /events/:id` · `PATCH /events/:id/publish` (`{ isPublished }`) · `DELETE /events/:id`

`GET /events/inquiries` (paged; `status`, `eventId`) · `PATCH /events/inquiries/:id` (`{ status: NEW | CONTACTED | CONFIRMED | CLOSED }`) · `DELETE /events/inquiries/:id`

### Promotions [promotions.manage]

`GET /promotions` · `POST /promotions` · `PUT /promotions/:id` · `PATCH /promotions/:id/active` · `DELETE /promotions/:id`

Body fields:

- `title`, `description`, `discountType` (`PERCENTAGE`, `FIXED_AMOUNT`, `BUY_ONE_GET_ONE`, `SPECIAL_PRICE`) and `discountValue?`
- `startDate`, `endDate?`, `daysOfWeek[]` (0 = Sunday), `startTime?`, `endTime?`
- `appliesToAll`, `categoryIds[]`, `itemIds[]`, `imageUrl?`, `imagePublicId?`, `isActive`

### Inventory

| | |
|---|---|
| `GET /inventory` [inventory.view] | Paged. Query: `q`, `category`, `stock=low|ok`, `includeInactive=true`. Includes `summary.lowStockCount` and `summary.stockValue`. |
| `GET /inventory/low-stock`, `GET /inventory/transactions` (paged; `type`, `itemId`), `GET /inventory/:id` [inventory.view] | |
| `POST /inventory` [inventory.manage] | Item fields plus an opening `quantity` |
| `PUT /inventory/:id` [inventory.manage] | Item fields: `name`, `sku`, `category`, `unit`, `minLevel`, `costPerUnit`, `supplier`, `isActive`. Quantity changes only through adjust. |
| `POST /inventory/:id/adjust` [inventory.manage] | `{ type, quantity, reason? }`. `RESTOCK` and `RETURN` add stock, `USAGE` and `WASTE` subtract it, `ADJUSTMENT` sets an absolute counted value. Stock can't go negative. The row is locked during the update. |
| `DELETE /inventory/:id` [inventory.manage] | |

### Customers

`GET /customers` [customers.view]: paged. Query: `q`, `vip=true`, `sort` (`recent`, `visits`, `newest`, `name`). Each row includes visits, bookings, no-shows, last visit and next visit.

`GET /customers/:id` [customers.view]: profile, reservation history, stats and activity.

`PATCH /customers/:id` [customers.manage]: `{ name?, phone?, isVip?, notes?, marketingOptIn? }`

### Reports [reports.view]

`GET /reports/reservations` · `/reports/menu` · `/reports/inventory` · `/reports/sales`

- Query: `from`, `to` (default: the last 30 days) and `format=json|csv`.
- CSV downloads are UTF-8 with a BOM so they open correctly in Excel, and cells are protected against formula injection.

### Staff & roles

| | |
|---|---|
| `GET /users`, `POST /users`, `PUT /users/:id`, `DELETE /users/:id` [staff.manage] | `{ name, email, phone?, position?, roleId, password (required on create; optional reset), isActive }` |
| `GET /permissions` [roles.manage / staff.manage] | The permission catalogue `{ key, label, group }` |
| `GET /roles` [roles.manage / staff.manage] | Roles with `permissions[]` and `userCount` |
| `POST /roles`, `PUT /roles/:id`, `DELETE /roles/:id` [roles.manage] | `{ name, description?, permissions[] }`. The Super Admin role is locked, and a role still assigned to users can't be deleted. |

### Website content

| | |
|---|---|
| `GET /settings` [content.manage] | All settings |
| `PUT /settings/:key` [content.manage] | Replaces one section, validated per key: `general`, `hero`, `about`, `contact`, `hours`, `social`, `announcement`, `reservations`, `seo` |
| `GET /gallery`, `POST /gallery`, `PUT /gallery/:id`, `DELETE /gallery/:id` [content.manage] | `{ title, alt?, url, publicId?, category, sortOrder, isPublished }` |
| `GET /messages` [messages.manage] | Paged. Query: `status`, `q`. Includes the `unread` count. |
| `PATCH /messages/:id`, `DELETE /messages/:id` [messages.manage] | `{ status: NEW | READ | ARCHIVED }` |
| `GET /activity` [activity.view] | Paged audit log. Query: `entityType`, `userId` |

---

## POS

```http
POST /api/pos/sales
x-api-key: <POS_API_KEY>
Content-Type: application/json

{
  "externalId": "TILL1-000482",          // unique id from your POS
  "paidAt": "2026-11-13T14:25:00Z",
  "guests": 3,
  "discount": 0,
  "items": [
    { "menuItemId": 12, "name": "Calamansi Paloma", "quantity": 2, "unitPrice": 450 },
    { "name": "Gilded Old Fashioned", "quantity": 1, "unitPrice": 520 }
  ]
}
```

- `201 { id, duplicate: false }` means the sale was recorded.
- `200 { id, duplicate: true }` means a sale with this `externalId` already exists, so the webhook can be retried safely.
- Items without `menuItemId` are matched to a menu item by exact name. Unmatched lines are still stored and count toward revenue.
- The rate limit is 600 requests per 15 minutes.

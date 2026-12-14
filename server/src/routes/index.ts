import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { authenticate, requirePermission as can } from '../middleware/auth';
import { validateBody as body } from '../middleware/validate';
import { imageUpload } from '../middleware/upload';
import * as v from '../validators/schemas';
import * as auth from '../controllers/auth.controller';
import * as pub from '../controllers/public.controller';
import * as menu from '../controllers/menu.controller';
import * as resv from '../controllers/reservation.controller';
import * as events from '../controllers/event.controller';
import * as promos from '../controllers/promotion.controller';
import * as inv from '../controllers/inventory.controller';
import * as customers from '../controllers/customer.controller';
import * as staff from '../controllers/staff.controller';
import * as content from '../controllers/content.controller';
import * as dashboard from '../controllers/dashboard.controller';
import * as reports from '../controllers/report.controller';
import * as pos from '../controllers/pos.controller';

const limiter = (max: number, windowMin = 15) =>
  rateLimit({
    windowMs: windowMin * 60_000,
    limit: env.isTest ? 10_000 : max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes and try again.' } },
  });

export const api = Router();

api.get('/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// ───────── Public ─────────
const p = Router();
p.get('/settings', pub.settings);
p.get('/menu/categories', pub.menuCategories);
p.get('/menu/items', pub.menuItems);
p.get('/menu/items/:slug', pub.menuItem);
p.get('/events', pub.events);
p.get('/events/:slug', pub.event);
p.post('/events/:id/inquiries', limiter(10), body(v.eventInquirySchema), pub.eventInquiry);
p.get('/promotions', pub.promotions);
p.get('/gallery', pub.gallery);
p.get('/reservations/availability', pub.tableAvailability);
p.post('/reservations', limiter(10), body(v.reservationCreateSchema), pub.createReservation);
p.post('/reservations/lookup', limiter(30), body(v.reservationLookupSchema), pub.lookupReservation);
p.post('/reservations/cancel', limiter(10), body(v.reservationCancelSchema), pub.cancelReservation);
p.post('/contact', limiter(5), body(v.contactSchema), pub.contact);
p.get('/sitemap.xml', pub.sitemap);
p.get('/robots.txt', pub.robots);
api.use('/public', p);

// ───────── Auth ─────────
api.post('/auth/login', limiter(10), body(v.loginSchema), auth.login);
api.post('/auth/logout', auth.logout);
api.get('/auth/demo-accounts', auth.demoAccounts);
api.post('/auth/demo-login', limiter(30), auth.demoLogin);
api.get('/auth/me', authenticate, auth.me);
api.post('/auth/change-password', authenticate, limiter(10), body(v.changePasswordSchema), auth.changePassword);

// ───────── POS integration ─────────
api.post('/pos/sales', limiter(600), pos.posAuth, body(v.posSaleSchema), pos.ingestSale);

// ───────── Admin (authenticated) ─────────
const a = Router();
a.use(authenticate);

a.get('/dashboard', can('dashboard.view'), dashboard.overview);

a.post('/uploads', can('menu.manage', 'events.manage', 'promotions.manage', 'content.manage'), imageUpload.single('file'), content.upload);

// Menu
a.get('/menu/categories', can('menu.view', 'menu.manage', 'promotions.manage'), menu.listCategories);
a.post('/menu/categories', can('menu.manage'), body(v.categorySchema), menu.createCategory);
a.put('/menu/categories/:id', can('menu.manage'), body(v.categorySchema), menu.updateCategory);
a.delete('/menu/categories/:id', can('menu.manage'), menu.deleteCategory);
a.get('/menu/items', can('menu.view', 'menu.manage', 'promotions.manage'), menu.listItems);
a.get('/menu/items/:id', can('menu.view', 'menu.manage'), menu.getItem);
a.post('/menu/items', can('menu.manage'), body(v.menuItemSchema), menu.createItem);
a.put('/menu/items/:id', can('menu.manage'), body(v.menuItemSchema), menu.updateItem);
a.patch('/menu/items/:id', can('menu.manage'), body(v.menuItemPatchSchema), menu.patchItem);
a.delete('/menu/items/:id', can('menu.manage'), menu.deleteItem);

// Reservations & tables
a.get('/reservations', can('reservations.view'), resv.list);
a.get('/reservations/calendar', can('reservations.view'), resv.calendar);
a.get('/reservations/board', can('reservations.view'), resv.dayBoard);
a.get('/reservations/:id', can('reservations.view'), resv.get);
a.get('/reservations/:id/tables', can('reservations.view'), resv.freeTables);
a.post('/reservations', can('reservations.manage'), body(v.adminReservationCreateSchema), resv.create);
a.patch('/reservations/:id', can('reservations.manage'), body(v.reservationUpdateSchema), resv.update);
a.delete('/reservations/:id', can('reservations.manage'), resv.remove);
a.get('/tables', can('reservations.view', 'tables.manage'), resv.listTables);
a.post('/tables', can('tables.manage'), body(v.tableSchema), resv.createTable);
a.put('/tables/:id', can('tables.manage'), body(v.tableSchema), resv.updateTable);
a.delete('/tables/:id', can('tables.manage'), resv.deleteTable);

// Events
a.get('/events', can('events.manage'), events.list);
a.get('/events/inquiries', can('events.manage'), events.listInquiries);
a.patch('/events/inquiries/:id', can('events.manage'), body(v.inquiryStatusSchema), events.updateInquiry);
a.delete('/events/inquiries/:id', can('events.manage'), events.deleteInquiry);
a.get('/events/:id', can('events.manage'), events.get);
a.post('/events', can('events.manage'), body(v.eventSchema), events.create);
a.put('/events/:id', can('events.manage'), body(v.eventSchema), events.update);
a.patch('/events/:id/publish', can('events.manage'), events.setPublished);
a.delete('/events/:id', can('events.manage'), events.remove);

// Promotions
a.get('/promotions', can('promotions.manage'), promos.list);
a.post('/promotions', can('promotions.manage'), body(v.promotionSchema), promos.create);
a.put('/promotions/:id', can('promotions.manage'), body(v.promotionSchema), promos.update);
a.patch('/promotions/:id/active', can('promotions.manage'), promos.toggle);
a.delete('/promotions/:id', can('promotions.manage'), promos.remove);

// Inventory
a.get('/inventory', can('inventory.view'), inv.list);
a.get('/inventory/low-stock', can('inventory.view'), inv.lowStock);
a.get('/inventory/transactions', can('inventory.view'), inv.transactions);
a.get('/inventory/:id', can('inventory.view'), inv.get);
a.post('/inventory', can('inventory.manage'), body(v.inventoryCreateSchema), inv.create);
a.put('/inventory/:id', can('inventory.manage'), body(v.inventoryItemSchema), inv.update);
a.delete('/inventory/:id', can('inventory.manage'), inv.remove);
a.post('/inventory/:id/adjust', can('inventory.manage'), body(v.stockAdjustSchema), inv.adjust);

// Customers
a.get('/customers', can('customers.view'), customers.list);
a.get('/customers/:id', can('customers.view'), customers.get);
a.patch('/customers/:id', can('customers.manage'), body(v.customerUpdateSchema), customers.update);

// Reports
a.get('/reports/reservations', can('reports.view'), reports.reservationsReport);
a.get('/reports/menu', can('reports.view'), reports.menuReport);
a.get('/reports/inventory', can('reports.view'), reports.inventoryReport);
a.get('/reports/sales', can('reports.view'), reports.salesReport);

// Staff & roles
a.get('/users', can('staff.manage'), staff.listUsers);
a.post('/users', can('staff.manage'), body(v.userCreateSchema), staff.createUser);
a.put('/users/:id', can('staff.manage'), body(v.userUpdateSchema), staff.updateUser);
a.delete('/users/:id', can('staff.manage'), staff.deleteUser);
a.get('/permissions', can('roles.manage', 'staff.manage'), staff.listPermissions);
a.get('/roles', can('roles.manage', 'staff.manage'), staff.listRoles);
a.post('/roles', can('roles.manage'), body(v.roleSchema), staff.createRole);
a.put('/roles/:id', can('roles.manage'), body(v.roleSchema), staff.updateRole);
a.delete('/roles/:id', can('roles.manage'), staff.deleteRole);

// Website content
a.get('/settings', can('content.manage'), content.getSettings);
a.put('/settings/:key', can('content.manage'), content.updateSetting);
a.get('/gallery', can('content.manage'), content.listGallery);
a.post('/gallery', can('content.manage'), body(v.galleryImageSchema), content.createGallery);
a.put('/gallery/:id', can('content.manage'), body(v.galleryImageSchema), content.updateGallery);
a.delete('/gallery/:id', can('content.manage'), content.deleteGallery);
a.get('/messages', can('messages.manage'), content.listMessages);
a.patch('/messages/:id', can('messages.manage'), body(v.messageStatusSchema), content.updateMessage);
a.delete('/messages/:id', can('messages.manage'), content.deleteMessage);
a.get('/activity', can('activity.view'), content.activity);

api.use('/admin', a);

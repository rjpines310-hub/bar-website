export const PERMISSIONS = [
  { key: 'dashboard.view', label: 'View dashboard', group: 'Dashboard' },
  { key: 'menu.view', label: 'View menu', group: 'Menu' },
  { key: 'menu.manage', label: 'Create, edit & delete menu items and categories', group: 'Menu' },
  { key: 'reservations.view', label: 'View reservations', group: 'Reservations' },
  { key: 'reservations.manage', label: 'Create & update reservations', group: 'Reservations' },
  { key: 'tables.manage', label: 'Manage tables & capacity', group: 'Reservations' },
  { key: 'events.manage', label: 'Manage events & inquiries', group: 'Events' },
  { key: 'promotions.manage', label: 'Manage promotions', group: 'Promotions' },
  { key: 'inventory.view', label: 'View inventory', group: 'Inventory' },
  { key: 'inventory.manage', label: 'Edit inventory & record stock movements', group: 'Inventory' },
  { key: 'customers.view', label: 'View customers', group: 'Customers' },
  { key: 'customers.manage', label: 'Edit customers & VIP status', group: 'Customers' },
  { key: 'reports.view', label: 'View & export reports', group: 'Reports' },
  { key: 'content.manage', label: 'Manage website content & gallery', group: 'Website' },
  { key: 'messages.manage', label: 'Read & manage contact messages', group: 'Website' },
  { key: 'staff.manage', label: 'Manage staff accounts', group: 'Administration' },
  { key: 'roles.manage', label: 'Manage roles & permissions', group: 'Administration' },
  { key: 'activity.view', label: 'View activity log', group: 'Administration' },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const SUPER_ADMIN_ROLE = 'Super Admin';

export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  [SUPER_ADMIN_ROLE]: PERMISSIONS.map((p) => p.key),
  Manager: PERMISSIONS.map((p) => p.key).filter((k) => k !== 'roles.manage' && k !== 'staff.manage'),
  Staff: [
    'dashboard.view',
    'menu.view',
    'reservations.view',
    'reservations.manage',
    'inventory.view',
    'inventory.manage',
    'customers.view',
    'messages.manage',
  ],
};

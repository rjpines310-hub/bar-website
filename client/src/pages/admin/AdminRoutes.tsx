import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity, Armchair, ArrowRight, Boxes, BriefcaseBusiness, CalendarDays, ChartColumn, ConciergeBell, ExternalLink, Image as ImageIcon, Inbox, KeyRound,
  Crown, LayoutDashboard, Loader2, LogOut, Martini, Megaphone, Menu as MenuIcon, Percent, Settings, ShieldCheck, UserCog, UserRound, Users, X,
} from 'lucide-react';
import { AuthProvider, useAuth } from '../../context/Auth';
import { useToast } from '../../context/Toast';
import { api, errorMessage } from '../../lib/api';
import { useScrollLock } from '../../lib/hooks';
import { Button, Input, PageLoader } from '../../components/ui';
import { Seo } from '../../components/site/Seo';
import Dashboard from './Dashboard';
import { ReservationsPage, ReservationCalendar, TablesPage } from './Reservations';
import { MenuItemsPage, CategoriesPage } from './Menu';
import { EventsAdmin, InquiriesPage } from './Events';
import PromotionsPage from './Promotions';
import InventoryPage from './Inventory';
import { CustomersPage, CustomerDetail } from './Customers';
import ReportsPage from './Reports';
import { StaffPage, RolesPage } from './Staff';
import { ContentPage, GalleryAdmin, MessagesPage, ActivityPage, AccountPage } from './Content';

interface NavItem { to: string; label: string; icon: React.ComponentType<{ className?: string }>; perms: string[]; end?: boolean }
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perms: ['dashboard.view'], end: true }] },
  {
    group: 'Service',
    items: [
      { to: '/admin/reservations', label: 'Reservations', icon: ConciergeBell, perms: ['reservations.view'], end: true },
      { to: '/admin/reservations/calendar', label: 'Calendar', icon: CalendarDays, perms: ['reservations.view'] },
      { to: '/admin/tables', label: 'Tables', icon: Armchair, perms: ['tables.manage'] },
      { to: '/admin/customers', label: 'Customers', icon: Users, perms: ['customers.view'] },
    ],
  },
  {
    group: 'Offering',
    items: [
      { to: '/admin/menu', label: 'Menu', icon: Martini, perms: ['menu.view', 'menu.manage'] },
      { to: '/admin/events', label: 'Events', icon: Megaphone, perms: ['events.manage'] },
      { to: '/admin/promotions', label: 'Promotions', icon: Percent, perms: ['promotions.manage'] },
      { to: '/admin/inventory', label: 'Inventory', icon: Boxes, perms: ['inventory.view'] },
    ],
  },
  {
    group: 'Insight',
    items: [{ to: '/admin/reports', label: 'Reports', icon: ChartColumn, perms: ['reports.view'] }],
  },
  {
    group: 'Website',
    items: [
      { to: '/admin/messages', label: 'Messages', icon: Inbox, perms: ['messages.manage'] },
      { to: '/admin/content', label: 'Site content', icon: Settings, perms: ['content.manage'] },
      { to: '/admin/gallery', label: 'Gallery', icon: ImageIcon, perms: ['content.manage'] },
    ],
  },
  {
    group: 'Administration',
    items: [
      { to: '/admin/staff', label: 'Staff', icon: UserCog, perms: ['staff.manage'] },
      { to: '/admin/roles', label: 'Roles', icon: ShieldCheck, perms: ['roles.manage'] },
      { to: '/admin/activity', label: 'Activity log', icon: Activity, perms: ['activity.view'] },
    ],
  },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAuth();
  const unread = useQuery({
    queryKey: ['admin', 'messages', 'unread'],
    queryFn: () => api.get<{ unread: number }>('/admin/messages', { pageSize: 1 }),
    enabled: can('messages.manage'),
    refetchInterval: 60_000,
  });
  return (
    <nav className="flex flex-col gap-6 px-3 py-5" aria-label="Admin">
      {NAV.map((g) => {
        const items = g.items.filter((i) => can(...i.perms));
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <p className="mb-2 px-3 text-[0.6rem] font-semibold uppercase tracking-[0.22em] text-dim">{g.group}</p>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.to}>
                  <NavLink
                    to={i.to}
                    end={i.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      clsx('flex items-center gap-3 rounded-[3px] px-3 py-2 text-sm transition', isActive ? 'bg-gold/10 text-gold-light shadow-[inset_2px_0_0_var(--color-gold)]' : 'text-parchment hover:bg-white/[0.04] hover:text-cream')
                    }
                  >
                    <i.icon className="size-4 shrink-0" />
                    <span className="flex-1">{i.label}</span>
                    {i.to === '/admin/messages' && !!unread.data?.unread && <span className="rounded-full bg-gold px-1.5 text-[0.65rem] font-bold text-ink">{unread.data.unread}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function AdminLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useScrollLock(open);
  useEffect(() => setOpen(false), [pathname]);

  const brand = (
    <Link to="/admin" className="flex items-center gap-3 px-6">
      <span className="flex size-8 items-center justify-center border border-gold/50 font-display text-lg text-gold">G</span>
      <span className="leading-tight">
        <span className="block font-display text-lg text-cream">Gilded Hour</span>
        <span className="block text-[0.6rem] uppercase tracking-[0.22em] text-dim">Back of house</span>
      </span>
    </Link>
  );

  return (
    <div className="min-h-screen bg-ink">
      <Seo title="Admin" noindex />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-coal lg:flex">
        <div className="flex h-16 items-center border-b border-line">{brand}</div>
        <div className="flex-1 overflow-y-auto"><Sidebar /></div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 animate-fade-in flex-col border-r border-line bg-coal">
            <div className="flex h-16 items-center justify-between border-b border-line pr-3">{brand}<button onClick={() => setOpen(false)} className="p-2 text-muted" aria-label="Close menu"><X className="size-5" /></button></div>
            <div className="flex-1 overflow-y-auto"><Sidebar onNavigate={() => setOpen(false)} /></div>
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-ink/85 px-4 backdrop-blur sm:px-6">
          <button className="p-1.5 text-parchment lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><MenuIcon className="size-5" /></button>
          <div className="flex-1" />
          <a href="/" target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1.5 text-xs text-muted hover:text-gold sm:flex">View website <ExternalLink className="size-3.5" /></a>
          <div className="mx-2 hidden h-6 w-px bg-line sm:block" />
          <Link to="/admin/account" className="flex items-center gap-3 rounded-[3px] px-2 py-1 hover:bg-white/5">
            <span className="flex size-8 items-center justify-center rounded-full bg-ash text-xs font-semibold text-gold-light">{user?.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-sm text-cream">{user?.name}</span>
              <span className="block text-[0.65rem] uppercase tracking-[0.14em] text-dim">{user?.roleName}</span>
            </span>
          </Link>
          <button
            onClick={async () => {
              await logout();
              navigate('/admin/login');
            }}
            className="inline-flex size-9 items-center justify-center rounded-[3px] text-muted hover:bg-white/5 hover:text-cream"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <div className="min-h-screen bg-ink"><PageLoader label="Checking session" /></div>;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function Guard({ perms, children }: { perms: string[]; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(...perms))
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
        <KeyRound className="size-8 text-bronze" />
        <p className="display mt-4 text-3xl">Restricted area</p>
        <p className="mt-2 text-sm text-muted">Your role doesn't include access to this section. Ask a Super Admin if you need it.</p>
      </div>
    );
  return <>{children}</>;
}

/** Sends users without dashboard access to the first section they can use. */
function Home() {
  const { can } = useAuth();
  if (can('dashboard.view')) return <Dashboard />;
  const first = NAV.flatMap((g) => g.items).find((i) => can(...i.perms));
  return first ? <Navigate to={first.to} replace /> : <AccountPage />;
}

interface DemoAccount { email: string; name: string; position: string | null; role: string; roleDescription: string | null }

const ROLE_ICON: Record<string, typeof Crown> = { 'Super Admin': Crown, Manager: BriefcaseBusiness, Staff: UserRound };

function DemoAccess({ onSignedIn }: { onSignedIn: (name: string) => void }) {
  const { demoLogin } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const q = useQuery({ queryKey: ['auth', 'demo-accounts'], queryFn: () => api.get<{ enabled: boolean; accounts: DemoAccount[] }>('/auth/demo-accounts'), retry: false, staleTime: Infinity });
  if (!q.data?.enabled || q.data.accounts.length === 0) return null;
  return (
    <div className="mt-8">
      <p className="eyebrow flex items-center gap-3"><span className="h-px flex-1 bg-line" />One-click demo access<span className="h-px flex-1 bg-line" /></p>
      <ul className="mt-4 space-y-2">
        {q.data.accounts.map((a) => {
          const Icon = ROLE_ICON[a.role] ?? ShieldCheck;
          return (
            <li key={a.email}>
              <button
                type="button"
                disabled={!!busy}
                onClick={async () => {
                  setBusy(a.email);
                  setError('');
                  try {
                    const u = await demoLogin(a.email);
                    onSignedIn(u.name);
                  } catch (err) {
                    setError(errorMessage(err));
                    setBusy(null);
                  }
                }}
                className="group flex w-full items-center gap-3 rounded-[3px] border border-line bg-ink/50 px-3 py-2.5 text-left transition hover:border-gold/60 hover:bg-gold/[0.06] disabled:opacity-60"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-gold">
                  {busy === a.email ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-cream">{a.role}</span>
                  <span className="block truncate text-xs text-muted">{a.name}{a.position && ` · ${a.position}`}</span>
                </span>
                <ArrowRight className="size-4 text-dim transition group-hover:translate-x-0.5 group-hover:text-gold" />
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
      <p className="mt-3 text-[0.7rem] leading-relaxed text-dim">Each role sees only what its permissions allow. Demo data is shared by every visitor.</p>
    </div>
  );
}

function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dest = (location.state as { from?: string } | null)?.from ?? '/admin';
  if (user) return <Navigate to={dest} replace />;
  return (
    <div className="grain relative flex min-h-screen items-center justify-center bg-ink p-5">
      <Seo title="Staff sign in" noindex />
      <img src="https://images.unsplash.com/photo-1597290282695-edc43d0e7129?w=1800&q=60&auto=format&fit=crop" alt="" className="absolute inset-0 size-full object-cover opacity-15" />
      <div className="relative w-full max-w-sm animate-fade-up border border-line bg-coal/95 p-8 backdrop-blur">
        <p className="eyebrow">The Gilded Hour</p>
        <h1 className="display mt-3 text-4xl">Staff sign in</h1>
        <form
          className="mt-8 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const u = await login(email, password);
              toast(`Welcome back, ${u.name.split(' ')[0]}`);
              navigate(dest, { replace: true });
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus />
          <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <Button type="submit" full loading={busy}>Sign in</Button>
        </form>
        <DemoAccess onSignedIn={(name) => { toast(`Signed in as ${name}`); navigate(dest, { replace: true }); }} />
        <Link to="/" className="mt-6 block text-center text-xs text-dim hover:text-muted">← Back to website</Link>
      </div>
    </div>
  );
}

export default function AdminRoutes() {
  return (
    <AuthProvider>
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<RequireAuth><AdminLayout /></RequireAuth>}>
        <Route index element={<Home />} />
        <Route path="reservations" element={<Guard perms={['reservations.view']}><ReservationsPage /></Guard>} />
        <Route path="reservations/calendar" element={<Guard perms={['reservations.view']}><ReservationCalendar /></Guard>} />
        <Route path="tables" element={<Guard perms={['tables.manage']}><TablesPage /></Guard>} />
        <Route path="customers" element={<Guard perms={['customers.view']}><CustomersPage /></Guard>} />
        <Route path="customers/:id" element={<Guard perms={['customers.view']}><CustomerDetail /></Guard>} />
        <Route path="menu" element={<Guard perms={['menu.view', 'menu.manage']}><MenuItemsPage /></Guard>} />
        <Route path="menu/categories" element={<Guard perms={['menu.view', 'menu.manage']}><CategoriesPage /></Guard>} />
        <Route path="events" element={<Guard perms={['events.manage']}><EventsAdmin /></Guard>} />
        <Route path="events/inquiries" element={<Guard perms={['events.manage']}><InquiriesPage /></Guard>} />
        <Route path="promotions" element={<Guard perms={['promotions.manage']}><PromotionsPage /></Guard>} />
        <Route path="inventory" element={<Guard perms={['inventory.view']}><InventoryPage /></Guard>} />
        <Route path="reports" element={<Guard perms={['reports.view']}><ReportsPage /></Guard>} />
        <Route path="messages" element={<Guard perms={['messages.manage']}><MessagesPage /></Guard>} />
        <Route path="content" element={<Guard perms={['content.manage']}><ContentPage /></Guard>} />
        <Route path="gallery" element={<Guard perms={['content.manage']}><GalleryAdmin /></Guard>} />
        <Route path="staff" element={<Guard perms={['staff.manage']}><StaffPage /></Guard>} />
        <Route path="roles" element={<Guard perms={['roles.manage']}><RolesPage /></Guard>} />
        <Route path="activity" element={<Guard perms={['activity.view']}><ActivityPage /></Guard>} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
    </AuthProvider>
  );
}

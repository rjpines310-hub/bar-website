import { Reveal } from './Motion';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, LogIn, Mail, MapPin, Menu as MenuIcon, Phone, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useSettings } from '../../context/Settings';
import { hoursSummary } from '../../lib/format';
import { useEscape, useScrollLock } from '../../lib/hooks';
import { ButtonLink } from '../ui';
import { SocialIcons } from './SocialIcons';
import { AgeGate, CookieNotice } from './Gates';

const NAV = [
  { to: '/menu', label: 'Menu' },
  { to: '/events', label: 'Events' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/contact', label: 'Visit' },
];

export function Logo({ className }: { className?: string }) {
  const { settings } = useSettings();
  const name = settings?.general.name ?? 'The Gilded Hour';
  const [first, ...rest] = name.split(' ');
  const hasArticle = first.toLowerCase() === 'the' && rest.length > 0;
  return (
    <Link to="/" className={clsx('group flex flex-col leading-none', className)} aria-label={`${name} — home`}>
      {hasArticle && <span className="text-[0.55rem] font-semibold uppercase tracking-[0.5em] text-gold">{first}</span>}
      <span className="font-display text-[1.65rem] tracking-tight text-cream transition group-hover:text-gold-light">{hasArticle ? rest.join(' ') : name}</span>
    </Link>
  );
}

function AnnouncementBar() {
  const { settings } = useSettings();
  const a = settings?.announcement;
  if (!a?.enabled || !a.message) return null;
  const external = /^https?:/.test(a.linkUrl);
  return (
    <div className="relative z-50 border-b border-gold/15 bg-coal px-4 py-2 text-center text-[0.72rem] tracking-wide text-parchment">
      <span>{a.message}</span>
      {a.linkUrl && a.linkLabel && (
        external ? (
          <a href={a.linkUrl} className="ml-2 font-semibold text-gold hover:text-gold-light" target="_blank" rel="noopener noreferrer">{a.linkLabel} →</a>
        ) : (
          <Link to={a.linkUrl} className="ml-2 font-semibold text-gold hover:text-gold-light">{a.linkLabel} →</Link>
        )
      )}
    </div>
  );
}

/** True when the server has one-click demo sign-in enabled (DEMO_LOGINS=true). */
function useDemoEnabled() {
  const q = useQuery({
    queryKey: ['auth', 'demo-accounts'],
    queryFn: () => api.get<{ enabled: boolean }>('/auth/demo-accounts'),
    staleTime: Infinity,
    retry: false,
  });
  return !!q.data?.enabled;
}

function Navbar() {
  const demo = useDemoEnabled();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const overHero = pathname === '/';
  useScrollLock(open);
  useEscape(() => setOpen(false), open);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  const solid = scrolled || !overHero;
  return (
    <header className={clsx('sticky top-0 z-40 transition-all duration-500', solid ? 'glass border-x-0 border-t-0' : 'border-b border-transparent bg-gradient-to-b from-black/60 to-transparent', overHero && !scrolled && '-mb-[76px]')}>
      <nav className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8" aria-label="Main">
        <Logo />
        <div className="hidden items-center gap-9 md:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) => clsx('link-underline pb-0.5 text-[0.72rem] font-semibold uppercase tracking-[0.24em] transition', isActive ? 'text-gold-light' : 'text-parchment hover:text-cream')}
            >
              {n.label}
            </NavLink>
          ))}
          <div className="flex items-center gap-3">
            {demo && (
              <ButtonLink to="/admin/login" size="sm" variant="outline" className="!h-9 !px-4 uppercase !tracking-[0.18em]">
                <LogIn className="size-3.5" /> Demo sign in
              </ButtonLink>
            )}
            <ButtonLink to="/reservations" size="sm" className="!h-9 !px-5 uppercase !tracking-[0.18em]">
              Reserve
            </ButtonLink>
          </div>
        </div>
        <div className="flex items-center gap-2 md:hidden">
          {demo && (
            <Link to="/admin/login" className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-gold/60 px-3 text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-gold-light">
              <LogIn className="size-3.5" /> Demo
            </Link>
          )}
          <button className="inline-flex size-10 items-center justify-center text-cream" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <MenuIcon className="size-6" />
          </button>
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 flex animate-fade-in flex-col bg-ink md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="flex h-[76px] items-center justify-between px-5">
            <Logo />
            <button className="inline-flex size-10 items-center justify-center text-cream" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="size-6" />
            </button>
          </div>
          <div className="flex flex-1 flex-col justify-center gap-2 px-8">
            {[{ to: '/', label: 'Home' }, ...NAV, { to: '/reservations', label: 'Reservations' }].map((n, i) => (
              <NavLink
                key={n.to}
                to={n.to}
                end
                style={{ animationDelay: `${i * 50}ms` }}
                className={({ isActive }) => clsx('display animate-fade-up border-b border-line/60 py-3 text-4xl', isActive ? 'text-gold-light' : 'text-cream')}
              >
                {n.label}
              </NavLink>
            ))}
          </div>
          <div className="space-y-3 px-8 pb-10">
            <ButtonLink to="/reservations" size="lg" className="w-full">Reserve a table</ButtonLink>
            {demo && (
              <ButtonLink to="/admin/login" size="lg" variant="outline" className="w-full">
                <LogIn className="size-4" /> Demo sign in
              </ButtonLink>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { settings } = useSettings();
  if (!settings) return null;
  const { contact, hours, social, general } = settings;
  return (
    <footer className="grain relative border-t border-line bg-coal">
      <div className="mx-auto max-w-7xl px-5 pt-20 pb-10 sm:px-8">
        <div className="grid gap-14 md:grid-cols-12">
          <div className="md:col-span-4">
            <Logo />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted">{general.shortDescription}</p>
            <div className="-ml-2 mt-6">
              <SocialIcons social={social} />
            </div>
          </div>
          <div className="md:col-span-3">
            <p className="eyebrow mb-5">Visit</p>
            <ul className="space-y-3 text-sm text-parchment">
              <li className="flex gap-3"><MapPin className="mt-0.5 size-4 shrink-0 text-bronze" /><span>{contact.addressLine}<br />{contact.city}</span></li>
              <li className="flex gap-3"><Phone className="mt-0.5 size-4 shrink-0 text-bronze" /><a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="hover:text-gold-light">{contact.phone}</a></li>
              <li className="flex gap-3"><Mail className="mt-0.5 size-4 shrink-0 text-bronze" /><a href={`mailto:${contact.email}`} className="break-all hover:text-gold-light">{contact.email}</a></li>
            </ul>
          </div>
          <div className="md:col-span-3">
            <p className="eyebrow mb-5">Hours</p>
            <ul className="space-y-2 text-sm">
              {hoursSummary(hours.days).map((r) => (
                <li key={r.label} className="flex justify-between gap-4 border-b border-line/50 pb-2">
                  <span className="text-muted">{r.label}</span>
                  <span className={r.value === 'Closed' ? 'text-dim' : 'text-parchment'}>{r.value}</span>
                </li>
              ))}
            </ul>
            {hours.note && <p className="mt-3 flex gap-2 text-xs text-dim"><Clock className="size-3.5 shrink-0" />{hours.note}</p>}
          </div>
          <div className="md:col-span-2">
            <p className="eyebrow mb-5">Explore</p>
            <ul className="space-y-2.5 text-sm">
              {[...NAV, { to: '/reservations', label: 'Reservations' }, { to: '/reservations?manage=1', label: 'Manage booking' }].map((n) => (
                <li key={n.to}><Link to={n.to} className="text-parchment hover:text-gold-light">{n.label}</Link></li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-16 flex flex-col items-start justify-between gap-6 border-t border-line pt-8 md:flex-row md:items-center">
          <Link to="/reservations" className="group flex items-center gap-4">
            <span className="display text-3xl italic text-cream transition group-hover:text-gold-light sm:text-4xl">Save your seat at the bar</span>
            <ArrowRight className="size-6 text-gold transition group-hover:translate-x-1" />
          </Link>
          <div className="flex flex-col gap-1 text-xs text-dim md:items-end">
            <p>© {new Date().getFullYear()} {general.name}. All rights reserved.</p>
            <p>
              Strictly {general.legalDrinkingAge}+. Please drink responsibly. ·{' '}
              <Link to="/privacy" className="hover:text-muted">Privacy</Link>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function SiteLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-gold focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>
      <AnnouncementBar />
      <Navbar />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <AgeGate />
      <CookieNotice />
    </div>
  );
}

export function PageHeader({ eyebrow, title, intro, image }: { eyebrow: string; title: string; intro?: string; image?: string }) {
  return (
    <section className="grain relative overflow-hidden border-b border-line">
      {image && (
        <>
          <img src={image} alt="" className="absolute inset-0 size-full animate-slow-zoom object-cover opacity-30" />
          <div className="absolute inset-0 bg-gradient-to-b from-ink/40 via-ink/70 to-ink" />
        </>
      )}
      <div className="relative mx-auto max-w-7xl px-5 pt-20 pb-14 sm:px-8 sm:pt-28 sm:pb-20">
        <p className="eyebrow animate-fade-up">{eyebrow}</p>
        <h1 className="display mt-5 max-w-4xl animate-fade-up text-5xl [animation-delay:80ms] sm:text-7xl">{title}</h1>
        {intro && <p className="mt-6 max-w-2xl animate-fade-up text-base leading-relaxed text-muted [animation-delay:160ms] sm:text-lg">{intro}</p>}
      </div>
    </section>
  );
}

export function SectionHeading({ index, eyebrow, title, action, className }: { index?: string; eyebrow: string; title: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={clsx('mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end', className)}>
      <Reveal>
        <p className="eyebrow flex items-center gap-3">
          {index && <span className="font-display text-base tracking-normal text-bronze">{index}</span>}
          {index && <span className="h-px w-8 bg-bronze/60" />}
          {eyebrow}
        </p>
        <h2 className="display mt-4 max-w-2xl text-4xl sm:text-6xl">{title}</h2>
      </Reveal>
      {action && <Reveal variant="fade" delay={200}>{action}</Reveal>}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowRight, ArrowUpRight, MapPin } from 'lucide-react';
import { api } from '../../lib/api';
import { WEEKDAYS, fmtEventTime, fmtTime, hoursSummary, money, venueDateParts, venueNow } from '../../lib/format';
import type { EventItem, GalleryImage, MenuItem, Promotion, Settings } from '../../lib/types';
import { useSettings } from '../../context/Settings';
import { ButtonLink, PageLoader, Skeleton } from '../../components/ui';
import { SectionHeading } from '../../components/site/SiteLayout';
import { ItemLabels } from '../../components/site/MenuPieces';
import { EventCard, PromotionCard } from '../../components/site/EventPieces';
import { Seo } from '../../components/site/Seo';
import { SocialIcons } from '../../components/site/SocialIcons';
import { CountUp, Embers, Magnetic, Marquee, Reveal, SplitWords, Tilt, useParallax, useSpotlight } from '../../components/site/Motion';

type LiveStatus = { tone: 'open' | 'soon' | 'closed'; label: string };

function computeStatus(days: Settings['hours']['days']): LiveStatus | null {
  const { dow, minutes } = venueNow();
  if (dow < 0) return null;
  const toM = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const day = (d: number) => days.find((x) => x.day === ((d + 7) % 7));
  // Still inside last night's service (closes after midnight)?
  const y = day(dow - 1);
  if (y && !y.closed && toM(y.close) <= toM(y.open) && minutes < toM(y.close)) return { tone: 'open', label: `Open now · until ${fmtTime(y.close)}` };
  const t = day(dow);
  if (t && !t.closed) {
    const open = toM(t.open);
    let close = toM(t.close);
    if (close <= open) close += 1440;
    if (minutes >= open && minutes < close) return { tone: 'open', label: `Open now · until ${fmtTime(t.close)}` };
    if (minutes < open) return { tone: 'soon', label: `Opens tonight at ${fmtTime(t.open)}` };
  }
  for (let i = 1; i <= 7; i++) {
    const n = day(dow + i);
    if (n && !n.closed) return { tone: 'closed', label: `Closed now · opens ${i === 1 ? 'tomorrow' : WEEKDAYS[(dow + i) % 7]} ${fmtTime(n.open)}` };
  }
  return { tone: 'closed', label: 'Closed' };
}

function useLiveStatus() {
  const { settings } = useSettings();
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  return settings ? computeStatus(settings.hours.days) : null;
}

function NextUp() {
  const events = useQuery({ queryKey: ['events', 'upcoming'], queryFn: () => api.get<EventItem[]>('/public/events', { limit: 3 }) });
  const e = events.data?.[0];
  if (!e) return null;
  const d = venueDateParts(e.startAt);
  return (
    <Link
      to={`/events/${e.slug}`}
      className="group glass absolute right-8 bottom-28 hidden w-[19rem] animate-fade-up items-center gap-4 rounded-[4px] p-3 pr-5 [animation-delay:1400ms] transition hover:border-gold/40 lg:flex"
    >
      <div className="relative size-16 shrink-0 overflow-hidden bg-smoke">
        {e.posterUrl && <img src={e.posterUrl} alt="" className="size-full object-cover transition duration-700 group-hover:scale-110" />}
      </div>
      <div className="min-w-0">
        <p className="text-[0.6rem] font-bold uppercase tracking-[0.22em] text-gold">Next up · {d.weekday.slice(0, 3)} {d.day} {d.month}</p>
        <p className="mt-1 truncate font-display text-xl text-cream group-hover:text-gold-light">{e.title}</p>
        <p className="text-xs text-muted">{fmtEventTime(e.startAt)}{e.performer && ` · ${e.performer}`}</p>
      </div>
      <ArrowUpRight className="absolute top-3 right-3 size-3.5 text-dim transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-gold" />
    </Link>
  );
}

function Hero() {
  const { settings } = useSettings();
  const status = useLiveStatus();
  const spot = useSpotlight<HTMLElement>();
  const bg = useParallax<HTMLDivElement>(0.35);
  const fg = useParallax<HTMLDivElement>(0.16, true);
  if (!settings) return <div className="h-svh bg-ink" />;
  const { hero, contact } = settings;
  const titleWords = hero.title.trim().split(/\s+/).length;
  return (
    <section ref={spot} className="grain relative flex min-h-[calc(100svh-2.25rem)] flex-col overflow-hidden">
      <div ref={bg} className="absolute inset-x-0 -top-[6%] h-[112%] will-change-transform">
        {hero.videoUrl ? (
          <video className="size-full object-cover" src={hero.videoUrl} poster={hero.imageUrl} autoPlay muted loop playsInline aria-hidden="true" />
        ) : (
          <img src={hero.imageUrl} alt="" className="size-full animate-slow-zoom object-cover" {...{ fetchpriority: 'high' }} />
        )}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_40%,rgba(11,10,8,.3),rgba(11,10,8,.88)_70%)]" />
      <div className="spotlight" aria-hidden="true" />
      <Embers className="absolute inset-0 size-full" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink to-transparent" />

      <div ref={fg} className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-5 pt-32 pb-24 will-change-transform sm:px-8">
        <p className="eyebrow flex animate-fade-up items-center gap-4">
          <span className="draw-x h-px w-10 bg-gold [animation-delay:200ms]" />
          {hero.eyebrow}
        </p>
        <h1 className="display mt-6 max-w-5xl text-[3.4rem] leading-[0.95] sm:text-8xl lg:text-[7.5rem]">
          <SplitWords text={hero.title} accentLast={Math.min(2, titleWords - 1)} baseDelay={250} accentClassName="text-shimmer" />
        </h1>
        <p className="mt-8 max-w-xl animate-fade-up text-base leading-relaxed text-parchment [animation-delay:800ms] sm:text-lg">{hero.subtitle}</p>
        <div className="mt-10 flex animate-fade-up flex-col gap-3 [animation-delay:950ms] sm:flex-row">
          <Magnetic className="w-full sm:w-auto"><ButtonLink to="/reservations" size="lg" className="w-full sm:w-auto">Reserve a table</ButtonLink></Magnetic>
          <Magnetic className="w-full sm:w-auto"><ButtonLink to="/menu" size="lg" variant="outline" className="w-full sm:w-auto">Explore our menu</ButtonLink></Magnetic>
        </div>
      </div>

      <NextUp />

      <div className="relative border-t border-white/10 bg-ink/40 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-4 text-xs text-parchment sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            {status && (
              <span className="flex items-center gap-2.5">
                <span className={clsx('live-dot', status.tone === 'open' ? 'text-success' : status.tone === 'soon' ? 'text-amber' : 'text-dim')} aria-hidden="true" />
                {status.label}
              </span>
            )}
            <span className="flex items-center gap-2"><MapPin className="size-3.5 text-gold" />{contact.addressLine}</span>
          </div>
          <a href="#discover" className="hidden items-center gap-3 uppercase tracking-[0.25em] text-muted hover:text-gold sm:flex">
            Discover <span className="scroll-cue" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

function About() {
  const { settings } = useSettings();
  if (!settings) return null;
  const { about } = settings;
  return (
    <section id="discover" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-24 sm:px-8 sm:py-36">
      <div className="grid items-center gap-14 lg:grid-cols-12">
        <div className="relative lg:col-span-6">
          <Reveal variant="wipe" className="aspect-[4/5] overflow-hidden bg-smoke sm:mr-16">
            <img src={about.imageUrl} alt="Inside the bar" loading="lazy" className="size-full scale-105 object-cover transition-transform duration-[2s] ease-out hover:scale-100" />
          </Reveal>
          {about.secondaryImageUrl && (
            <Reveal variant="wipe" delay={350} className="absolute -bottom-10 right-0 hidden w-2/5 border-[6px] border-ink sm:block">
              <img src={about.secondaryImageUrl} alt="A bartender finishing a cocktail" loading="lazy" className="aspect-[3/4] w-full object-cover" />
            </Reveal>
          )}
        </div>
        <div className="lg:col-span-5 lg:col-start-8">
          <Reveal>
            <p className="eyebrow flex items-center gap-3"><span className="font-display text-base tracking-normal text-bronze">01</span><span className="h-px w-8 bg-bronze/60" />Our story</p>
            <h2 className="display mt-5 text-4xl sm:text-6xl">{about.heading}</h2>
          </Reveal>
          <Reveal delay={150} className="mt-7 space-y-5 text-[0.95rem] leading-[1.8] text-muted">
            {about.body.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}
          </Reveal>
          {about.highlights.length > 0 && (
            <Reveal as="dl" delay={250} className="mt-10 grid grid-cols-3 gap-6 border-t border-line pt-8">
              {about.highlights.map((h) => (
                <div key={h.label}>
                  <dt className="sr-only">{h.label}</dt>
                  <dd className="font-display text-4xl text-gold-light sm:text-5xl"><CountUp value={h.value} /></dd>
                  <dd className="mt-2 text-[0.68rem] uppercase leading-snug tracking-[0.14em] text-dim">{h.label}</dd>
                </div>
              ))}
            </Reveal>
          )}
        </div>
      </div>
    </section>
  );
}

function Ticker() {
  const best = useQuery({ queryKey: ['menu', 'bestseller'], queryFn: () => api.get<MenuItem[]>('/public/menu/items', { bestseller: true }) });
  const events = useQuery({ queryKey: ['events', 'upcoming'], queryFn: () => api.get<EventItem[]>('/public/events', { limit: 3 }) });
  const items = [...(best.data ?? []).slice(0, 4).map((i) => i.name), ...(events.data ?? []).slice(0, 2).map((e) => e.title)];
  if (items.length < 3) return null;
  return (
    <section aria-label="Bestsellers and upcoming nights" className="bg-ink">
      <Marquee items={items} />
    </section>
  );
}

function Signatures() {
  const navigate = useNavigate();
  const featured = useQuery({ queryKey: ['menu', 'featured'], queryFn: () => api.get<MenuItem[]>('/public/menu/items', { featured: true }) });
  const best = useQuery({ queryKey: ['menu', 'bestseller'], queryFn: () => api.get<MenuItem[]>('/public/menu/items', { bestseller: true }) });
  const items = (featured.data ?? []).filter((i) => i.isAvailable).slice(0, 4);

  return (
    <section className="border-y border-line bg-coal py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading index="02" eyebrow="From the bar" title="Signatures worth the trip" action={<ButtonLink to="/menu" variant="outline">Full menu <ArrowRight className="size-4" /></ButtonLink>} />
        <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {featured.isLoading
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/5]" />)
            : items.map((item, i) => (
                <Reveal key={item.id} delay={i * 110} className={i % 2 === 1 ? 'lg:mt-14' : ''}>
                <button onClick={() => navigate(`/menu/${item.slug}`)} className="group w-full text-left">
                  <Tilt className="aspect-[4/5] overflow-hidden bg-smoke">
                    {item.imageUrl && <img src={item.imageUrl} alt={item.name} loading="lazy" className="size-full object-cover transition duration-700 group-hover:scale-[1.05]" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" />
                    <ItemLabels item={item} className="absolute top-3 left-3" />
                    <span className="absolute bottom-4 left-4 font-display text-2xl text-gold-light">{money(item.price)}</span>
                  </Tilt>
                  <h3 className="display mt-5 text-3xl transition group-hover:text-gold-light">{item.name}</h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{item.description}</p>
                </button>
                </Reveal>
              ))}
        </div>

        {best.data && best.data.length > 0 && (
          <div className="mt-24 grid gap-10 lg:grid-cols-12">
            <Reveal className="lg:col-span-4">
              <p className="eyebrow">Bestsellers</p>
              <h3 className="display mt-4 text-4xl">What Poblacion is ordering</h3>
              <p className="mt-4 text-sm leading-relaxed text-muted">The pours our regulars return for, week after week.</p>
            </Reveal>
            <ol className="grid gap-x-10 sm:grid-cols-2 lg:col-span-8">
              {best.data.slice(0, 8).map((item, i) => (
                <Reveal as="li" key={item.id} delay={i * 60}>
                  <Link to={`/menu/${item.slug}`} className="group relative flex items-baseline gap-4 border-b border-line py-4 after:absolute after:bottom-[-1px] after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-gold after:transition-transform after:duration-500 hover:after:scale-x-100">
                    <span className="font-display text-sm text-bronze">{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex-1 font-display text-xl text-cream transition group-hover:text-gold-light">{item.name}</span>
                    <span className="text-xs uppercase tracking-[0.14em] text-dim">{item.category.name}</span>
                    <span className="font-display text-lg text-gold">{money(item.price)}</span>
                  </Link>
                </Reveal>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}

function EventsAndPromos() {
  const events = useQuery({ queryKey: ['events', 'upcoming'], queryFn: () => api.get<EventItem[]>('/public/events', { limit: 3 }) });
  const promos = useQuery({ queryKey: ['promotions'], queryFn: () => api.get<Promotion[]>('/public/promotions') });
  if (events.isLoading) return <PageLoader />;
  const list = events.data ?? [];
  const promoList = promos.data ?? [];
  if (!list.length && !promoList.length) return null;
  return (
    <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading index="03" eyebrow="What's on" title="Nights to plan around" action={<ButtonLink to="/events" variant="outline">All events <ArrowRight className="size-4" /></ButtonLink>} />
      {list.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          {list.map((e, i) => (
            <Reveal key={e.id} delay={i * 120} className={i === 0 ? 'lg:col-span-2 lg:row-span-2' : ''}>
              <EventCard event={e} large={i === 0} />
            </Reveal>
          ))}
        </div>
      )}
      {promoList.length > 0 && (
        <div className="mt-16">
          <p className="eyebrow mb-6">Offers</p>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {promoList.slice(0, 3).map((p, i) => <Reveal key={p.id} delay={i * 110}><PromotionCard promo={p} /></Reveal>)}
          </div>
        </div>
      )}
    </section>
  );
}

function Atmosphere() {
  const q = useQuery({ queryKey: ['gallery', 'INTERIOR'], queryFn: () => api.get<GalleryImage[]>('/public/gallery', { category: 'interior' }) });
  const imgs = (q.data ?? []).slice(0, 5);
  if (imgs.length < 3) return null;
  return (
    <section className="border-t border-line bg-coal py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading index="04" eyebrow="The room" title="Low light, warm brass, long nights" action={<ButtonLink to="/gallery" variant="outline">View gallery <ArrowRight className="size-4" /></ButtonLink>} />
        <div className="grid auto-rows-[180px] grid-cols-2 gap-3 sm:auto-rows-[220px] md:grid-cols-4">
          {imgs.map((img, i) => (
            <Reveal key={img.id} variant="wipe" delay={i * 120} className={i === 0 ? 'col-span-2 row-span-2' : ''}>
              <Link to="/gallery" className="group relative block size-full overflow-hidden bg-smoke">
                <img src={img.url} alt={img.alt ?? img.title} loading="lazy" className="size-full object-cover transition duration-[1.2s] ease-out group-hover:scale-110" />
                <span className="absolute inset-x-0 bottom-0 translate-y-3 bg-gradient-to-t from-ink/90 to-transparent p-4 font-display text-lg italic text-cream opacity-0 transition duration-500 group-hover:translate-y-0 group-hover:opacity-100">{img.title}</span>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Visit() {
  const { settings } = useSettings();
  if (!settings) return null;
  const { contact, hours, social } = settings;
  return (
    <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="grid gap-12 lg:grid-cols-12">
        <Reveal className="lg:col-span-5">
          <p className="eyebrow flex items-center gap-3"><span className="font-display text-base tracking-normal text-bronze">05</span><span className="h-px w-8 bg-bronze/60" />Find us</p>
          <h2 className="display mt-5 text-4xl sm:text-6xl">Five floors above Polaris Street</h2>
          <p className="mt-6 text-sm leading-relaxed text-muted">{contact.directions}</p>
          <address className="mt-8 not-italic">
            <p className="font-display text-2xl text-cream">{contact.addressLine}</p>
            <p className="text-parchment">{contact.city}</p>
            <a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="mt-4 block text-gold hover:text-gold-light">{contact.phone}</a>
          </address>
          <ul className="mt-8 space-y-2 text-sm">
            {hoursSummary(hours.days).map((r) => (
              <li key={r.label} className="flex justify-between border-b border-line/60 pb-2">
                <span className="text-muted">{r.label}</span>
                <span className={r.value === 'Closed' ? 'text-dim' : 'text-parchment'}>{r.value}</span>
              </li>
            ))}
          </ul>
          <div className="-ml-2 mt-6"><SocialIcons social={social} /></div>
        </Reveal>
        <Reveal variant="fade" delay={200} className="min-h-[380px] overflow-hidden border border-line lg:col-span-7">
          <iframe
            title="Map showing our location"
            src={`https://www.google.com/maps?q=${encodeURIComponent(contact.mapQuery)}&output=embed`}
            className="size-full min-h-[380px] grayscale-[0.85] invert-[0.92] hue-rotate-180 contrast-[0.9]"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </Reveal>
      </div>
    </section>
  );
}

export default function Home() {
  const { settings } = useSettings();
  const jsonLd = settings && {
    '@context': 'https://schema.org',
    '@type': 'BarOrPub',
    name: settings.general.name,
    description: settings.general.shortDescription,
    image: settings.seo.ogImage,
    telephone: settings.contact.phone,
    email: settings.contact.email,
    address: { '@type': 'PostalAddress', streetAddress: settings.contact.addressLine, addressLocality: settings.contact.city, addressCountry: 'PH' },
    servesCuisine: 'Cocktails, bar snacks',
    acceptsReservations: true,
    openingHoursSpecification: settings.hours.days.filter((d) => !d.closed).map((d) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.day],
      opens: d.open,
      closes: d.close,
    })),
  };
  return (
    <>
      <Seo jsonLd={jsonLd ?? undefined} />
      <Hero />
      <About />
      <Ticker />
      <Signatures />
      <EventsAndPromos />
      <Atmosphere />
      <Visit />
    </>
  );
}

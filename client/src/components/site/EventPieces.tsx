import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { EVENT_TYPE_LABEL, fmtEventTime, money, promoSchedule, promoValue, venueDateParts } from '../../lib/format';
import { useEscape, useScrollLock } from '../../lib/hooks';
import type { EventItem, GalleryImage, Promotion } from '../../lib/types';

export function EventCard({ event, large }: { event: EventItem; large?: boolean }) {
  const d = venueDateParts(event.startAt);
  return (
    <Link to={`/events/${event.slug}`} className="group relative flex h-full flex-col overflow-hidden border border-line bg-coal transition hover:border-gold/40">
      <div className={clsx('relative overflow-hidden bg-smoke', large ? 'aspect-[16/10] lg:aspect-auto lg:min-h-[320px] lg:flex-1' : 'aspect-[4/3]')}>
        {event.posterUrl && <img src={event.posterUrl} alt={event.title} loading="lazy" className="size-full object-cover transition duration-700 group-hover:scale-[1.04]" />}
        <div className="absolute inset-0 bg-gradient-to-t from-coal via-coal/10 to-transparent" />
        <div className="absolute top-0 left-0 flex flex-col items-center bg-ink/85 px-3.5 py-2.5 backdrop-blur">
          <span className="font-display text-3xl leading-none text-cream">{d.day}</span>
          <span className="mt-1 text-[0.6rem] font-bold uppercase tracking-[0.2em] text-gold">{d.month}</span>
        </div>
        <span className="absolute top-3 right-3 bg-gold/90 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink">{EVENT_TYPE_LABEL[event.type]}</span>
      </div>
      <div className={clsx('flex flex-col p-5 sm:p-6', !large && 'flex-1')}>
        <p className="text-[0.7rem] uppercase tracking-[0.16em] text-muted">
          {d.weekday} · {fmtEventTime(event.startAt)}
          {event.performer && <> · {event.performer}</>}
        </p>
        <h3 className={clsx('display mt-2 transition group-hover:text-gold-light', large ? 'text-4xl' : 'text-3xl')}>{event.title}</h3>
        <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted">{event.summary}</p>
        <div className="mt-auto flex items-center justify-between pt-5 text-xs">
          <span className="text-parchment">{event.coverCharge ? `${money(event.coverCharge)} entry` : 'Free entry'}</span>
          <span className="font-semibold uppercase tracking-[0.18em] text-gold">Details →</span>
        </div>
      </div>
    </Link>
  );
}

export function PromotionCard({ promo }: { promo: Promotion }) {
  return (
    <article className="group relative flex min-h-64 flex-col justify-end overflow-hidden border border-line bg-coal p-6">
      {promo.imageUrl && <img src={promo.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-35 transition duration-700 group-hover:scale-105 group-hover:opacity-45" />}
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/10" />
      <div className="relative">
        <p className="font-display text-3xl italic text-gold">{promoValue(promo)}</p>
        <h3 className="display mt-1 text-3xl">{promo.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-parchment">{promo.description}</p>
        <p className="mt-4 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-muted">
          {promoSchedule(promo)}
          {!promo.appliesToAll && (promo.categories.length > 0 || promo.items.length > 0) && <> · {[...promo.categories, ...promo.items].map((x) => x.name).join(', ')}</>}
        </p>
      </div>
    </article>
  );
}

export function Lightbox({ images, index, onClose, onIndex }: { images: GalleryImage[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  useScrollLock(true);
  useEscape(onClose);
  const [loaded, setLoaded] = useState(false);
  const img = images[index];
  const prev = () => onIndex((index - 1 + images.length) % images.length);
  const next = () => onIndex((index + 1) % images.length);
  useEffect(() => {
    setLoaded(false);
    const on = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Basic swipe support on touch devices.
  const [touchX, setTouchX] = useState<number | null>(null);

  return (
    <div
      className="fixed inset-0 z-[85] flex animate-fade-in flex-col bg-black/95"
      role="dialog"
      aria-modal="true"
      aria-label={img.title}
      onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 50) (dx > 0 ? prev : next)();
        setTouchX(null);
      }}
    >
      <div className="flex items-center justify-between px-5 py-4 text-sm">
        <span className="text-muted">{index + 1} / {images.length}</span>
        <button onClick={onClose} className="inline-flex size-10 items-center justify-center text-parchment hover:text-cream" aria-label="Close">
          <X className="size-6" />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-4 sm:px-20">
        <img
          key={img.id}
          src={img.url.replace(/w=\d+/, 'w=2000')}
          alt={img.alt ?? img.title}
          onLoad={() => setLoaded(true)}
          className={clsx('max-h-[78vh] max-w-full object-contain transition-opacity duration-500', loaded ? 'opacity-100' : 'opacity-0')}
        />
        {images.length > 1 && (
          <>
            <button onClick={prev} className="absolute left-2 inline-flex size-12 items-center justify-center rounded-full text-parchment hover:bg-white/10 sm:left-6" aria-label="Previous image">
              <ChevronLeft className="size-7" />
            </button>
            <button onClick={next} className="absolute right-2 inline-flex size-12 items-center justify-center rounded-full text-parchment hover:bg-white/10 sm:right-6" aria-label="Next image">
              <ChevronRight className="size-7" />
            </button>
          </>
        )}
      </div>
      <p className="px-5 py-6 text-center font-display text-xl italic text-parchment">{img.title}</p>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Flame, Leaf, Star, X } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { money } from '../../lib/format';
import { useEscape, useScrollLock } from '../../lib/hooks';
import type { MenuItem, MenuItemDetail } from '../../lib/types';
import { ErrorState, IconButton, Spinner } from '../ui';
import { Seo } from './Seo';

export function ItemLabels({ item, className }: { item: Pick<MenuItem, 'isFeatured' | 'isBestseller' | 'isAvailable' | 'abv'>; className?: string }) {
  return (
    <div className={clsx('flex flex-wrap gap-1.5', className)}>
      {item.isBestseller && (
        <span className="inline-flex items-center gap-1 rounded-[2px] bg-gold px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink">
          <Flame className="size-3" /> Bestseller
        </span>
      )}
      {item.isFeatured && (
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-gold/50 bg-ink/70 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-gold-light backdrop-blur">
          <Star className="size-3" /> House pick
        </span>
      )}
      {item.abv === 0 && (
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-success/40 bg-ink/70 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-success backdrop-blur">
          <Leaf className="size-3" /> Zero proof
        </span>
      )}
      {!item.isAvailable && (
        <span className="rounded-[2px] border border-line bg-ink/80 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-muted backdrop-blur">Unavailable</span>
      )}
    </div>
  );
}

export function MenuItemCard({ item, onOpen }: { item: MenuItem; onOpen: () => void }) {
  return (
    <article className={clsx('group relative flex flex-col', !item.isAvailable && 'opacity-60')}>
      <button onClick={onOpen} className="relative aspect-[4/5] overflow-hidden bg-smoke text-left" aria-label={`View ${item.name}`}>
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={item.name} loading="lazy" className={clsx('size-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]', !item.isAvailable && 'grayscale')} />
        ) : (
          <div className="flex size-full items-center justify-center font-display text-5xl text-line">{item.name.charAt(0)}</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent opacity-70 transition group-hover:opacity-90" />
        <ItemLabels item={item} className="absolute top-3 left-3" />
        <span className="absolute right-3 bottom-3 translate-y-2 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-gold-light opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          Details →
        </span>
      </button>
      <div className="flex flex-1 flex-col pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-2xl leading-tight text-cream">
            <button onClick={onOpen} className="text-left transition hover:text-gold-light">{item.name}</button>
          </h3>
          <span className="shrink-0 font-display text-xl text-gold">{money(item.price)}</span>
        </div>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{item.description}</p>
        {item.ingredients.length > 0 && (
          <p className="mt-3 text-[0.7rem] uppercase tracking-[0.12em] text-dim">{item.ingredients.slice(0, 4).join(' · ')}</p>
        )}
      </div>
    </article>
  );
}

/** Compact row style for spirits/beer/wine lists. */
export function MenuItemRow({ item, onOpen }: { item: MenuItem; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className={clsx('group flex w-full items-start gap-4 border-b border-line/70 py-5 text-left transition hover:border-gold/40', !item.isAvailable && 'opacity-55')}>
      <div className="size-16 shrink-0 overflow-hidden bg-smoke">
        {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-110" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <h3 className="font-display text-xl text-cream transition group-hover:text-gold-light">{item.name}</h3>
          <span className="mb-1 hidden flex-1 border-b border-dotted border-line sm:block" />
          <span className="ml-auto shrink-0 font-display text-lg text-gold">{money(item.price)}</span>
        </div>
        <p className="mt-1 line-clamp-1 text-sm text-muted">{item.description}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] uppercase tracking-[0.12em] text-dim">
          {item.abv !== null && item.abv > 0 && <span>{item.abv}% ABV</span>}
          {item.volumeMl && <span>{item.volumeMl}ml</span>}
          <ItemLabels item={{ ...item, isFeatured: false }} />
        </div>
      </div>
    </button>
  );
}

export function MenuItemDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  useScrollLock(true);
  useEscape(onClose);
  const q = useQuery({ queryKey: ['menu-item', slug], queryFn: () => api.get<MenuItemDetail>(`/public/menu/items/${slug}`) });
  const item = q.data;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={item?.name ?? 'Menu item'}>
      <div className="absolute inset-0 animate-fade-in bg-black/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[94vh] w-full max-w-4xl animate-fade-up overflow-y-auto border border-line bg-coal shadow-2xl shadow-black">
        <IconButton label="Close" onClick={onClose} className="absolute top-3 right-3 z-10 bg-ink/60 backdrop-blur">
          <X className="size-4" />
        </IconButton>
        {q.isLoading && <div className="flex h-80 items-center justify-center"><Spinner /></div>}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {item && (
          <div className="grid md:grid-cols-2">
            <Seo
              title={item.name}
              description={item.description}
              image={item.imageUrl}
              jsonLd={{ '@context': 'https://schema.org', '@type': 'MenuItem', name: item.name, description: item.description, image: item.imageUrl, offers: { '@type': 'Offer', price: item.price, availability: item.isAvailable ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } }}
            />
            <div className="relative aspect-square bg-smoke md:aspect-auto md:min-h-[520px]">
              {item.imageUrl && <img src={item.imageUrl.replace(/w=\d+/, 'w=1200')} alt={item.name} className="absolute inset-0 size-full object-cover" />}
              <ItemLabels item={item} className="absolute top-4 left-4" />
            </div>
            <div className="flex flex-col p-7 sm:p-10">
              <p className="eyebrow">{item.category.name}</p>
              <h2 className="display mt-4 text-4xl sm:text-5xl">{item.name}</h2>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="font-display text-3xl text-gold">{money(item.price)}</span>
                {item.abv !== null && item.abv > 0 && <span className="text-xs uppercase tracking-[0.15em] text-muted">{item.abv}% ABV</span>}
                {item.volumeMl && <span className="text-xs uppercase tracking-[0.15em] text-muted">{item.volumeMl}ml</span>}
              </div>
              <div className="hairline my-6" />
              <p className="leading-relaxed text-parchment">{item.description}</p>
              {item.ingredients.length > 0 && (
                <div className="mt-7">
                  <p className="mb-3 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-muted">What's inside</p>
                  <ul className="flex flex-wrap gap-2">
                    {item.ingredients.map((i) => (
                      <li key={i} className="border border-line px-2.5 py-1 text-xs text-parchment">{i}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!item.isAvailable && <p className="mt-6 border-l-2 border-amber pl-3 text-sm text-amber">Currently unavailable — ask your bartender for a similar pour.</p>}
              {item.related.length > 0 && (
                <div className="mt-auto pt-10">
                  <p className="mb-3 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-muted">You might also like</p>
                  <div className="grid grid-cols-3 gap-3">
                    {item.related.map((r) => (
                      <Link key={r.id} to={`/menu/${r.slug}`} replace className="group">
                        <div className="aspect-square overflow-hidden bg-smoke">
                          {r.imageUrl && <img src={r.imageUrl} alt="" loading="lazy" className="size-full object-cover transition group-hover:scale-105" />}
                        </div>
                        <p className="mt-2 line-clamp-1 text-xs text-parchment group-hover:text-gold-light">{r.name}</p>
                        <p className="text-xs text-gold">{money(r.price)}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

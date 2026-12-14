import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Search, X } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useDebounced } from '../../lib/hooks';
import type { Category, MenuItem } from '../../lib/types';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { PageHeader } from '../../components/site/SiteLayout';
import { MenuItemCard, MenuItemDialog, MenuItemRow } from '../../components/site/MenuPieces';
import { Seo } from '../../components/site/Seo';

type Filter = 'all' | 'featured' | 'bestseller' | 'available' | 'zero';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'bestseller', label: 'Bestsellers' },
  { key: 'featured', label: 'House picks' },
  { key: 'available', label: 'Available now' },
  { key: 'zero', label: 'Zero proof' },
];

const cardLayout = (slug?: string) => !!slug && /cocktail|food|snack/.test(slug);

export default function MenuPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [filter, setFilter] = useState<Filter>('all');
  const q = useDebounced(search.trim(), 300);

  const cats = useQuery({ queryKey: ['menu', 'categories'], queryFn: () => api.get<Category[]>('/public/menu/categories') });
  const items = useQuery({
    queryKey: ['menu', 'items', category, q],
    queryFn: () => api.get<MenuItem[]>('/public/menu/items', { category, q }),
    placeholderData: (prev) => prev,
  });

  const filtered = useMemo(() => {
    const list = items.data ?? [];
    switch (filter) {
      case 'featured': return list.filter((i) => i.isFeatured);
      case 'bestseller': return list.filter((i) => i.isBestseller);
      case 'available': return list.filter((i) => i.isAvailable);
      case 'zero': return list.filter((i) => i.abv === 0);
      default: return list;
    }
  }, [items.data, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; slug?: string; items: MenuItem[] }>();
    for (const i of filtered) {
      const g = map.get(i.category.name) ?? { name: i.category.name, slug: i.category.slug, items: [] };
      g.items.push(i);
      map.set(i.category.name, g);
    }
    return [...map.values()];
  }, [filtered]);

  const setCategory = (c: string) => {
    const next = new URLSearchParams(params);
    if (c) next.set('category', c);
    else next.delete('category');
    setParams(next, { replace: true });
  };
  const openItem = (s: string) => navigate({ pathname: `/menu/${s}`, search: params.toString() });
  const closeItem = () => navigate({ pathname: '/menu', search: params.toString() }, { replace: true });
  const catDescription = cats.data?.find((c) => c.slug === category)?.description;

  return (
    <>
      <Seo title="Menu" description="Signature and classic cocktails, rare whiskies, gin, rum, craft beer, wine, zero-proof drinks and late-night bar food." />
      <PageHeader
        eyebrow="The Menu"
        title="Poured with patience"
        intro="Seasonal signatures built from Philippine botanicals, the classics done properly, and a back bar worth exploring."
        image="https://images.unsplash.com/photo-1597290282695-edc43d0e7129?w=2000&q=70&auto=format&fit=crop"
      />

      <div className="glass sticky top-[76px] z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-3 sm:px-8 lg:flex-row lg:items-center">
          <nav className="no-scrollbar -mx-5 flex gap-1 overflow-x-auto px-5 [mask-image:linear-gradient(to_right,black_calc(100%-40px),transparent)] lg:mx-0 lg:flex-1 lg:px-0 lg:pr-8" aria-label="Menu categories">
            {[{ slug: '', name: 'All' }, ...(cats.data ?? [])].map((c) => (
              <button
                key={c.slug}
                onClick={() => setCategory(c.slug)}
                aria-pressed={category === c.slug}
                className={clsx(
                  'shrink-0 whitespace-nowrap px-3 py-2 text-[0.7rem] font-semibold uppercase tracking-[0.16em] transition',
                  category === c.slug ? 'text-gold-light shadow-[inset_0_-1px_0_var(--color-gold)]' : 'text-muted hover:text-cream',
                )}
              >
                {c.name}
              </button>
            ))}
          </nav>
          <div className="relative lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drinks, ingredients…"
              aria-label="Search the menu"
              className="w-full rounded-[3px] border border-line bg-ink/60 py-2 pr-9 pl-9 text-sm text-cream placeholder:text-dim focus:border-gold/60 focus:outline-none"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-dim hover:text-cream" aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                aria-pressed={filter === f.key}
                className={clsx('rounded-full border px-3.5 py-1.5 text-xs transition', filter === f.key ? 'border-gold bg-gold/15 text-gold-light' : 'border-line text-muted hover:border-gold/40 hover:text-cream')}
              >
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-dim" aria-live="polite">
            {items.isFetching ? 'Updating…' : `${filtered.length} item${filtered.length === 1 ? '' : 's'}`}
            {q && <> for “{q}”</>}
          </p>
        </div>

        {catDescription && <p className="-mt-4 mb-10 max-w-2xl font-display text-xl italic text-parchment">{catDescription}</p>}

        {items.isLoading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}
          </div>
        ) : items.isError ? (
          <ErrorState message={errorMessage(items.error)} onRetry={() => items.refetch()} />
        ) : grouped.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nothing matches that"
            description="Try a different ingredient or category — or ask our bartenders, they love a challenge."
            action={<button className="text-sm text-gold hover:text-gold-light" onClick={() => { setSearch(''); setFilter('all'); setCategory(''); }}>Reset filters</button>}
          />
        ) : (
          <div className="space-y-20">
            {grouped.map((g) => (
              <section key={g.name} aria-labelledby={`cat-${g.slug}`}>
                {!category && (
                  <div className="mb-8 flex items-end justify-between gap-4 border-b border-line pb-4">
                    <h2 id={`cat-${g.slug}`} className="display text-4xl sm:text-5xl">{g.name}</h2>
                    <button onClick={() => setCategory(g.slug ?? '')} className="shrink-0 text-xs uppercase tracking-[0.18em] text-gold hover:text-gold-light">View only</button>
                  </div>
                )}
                {cardLayout(g.slug) ? (
                  <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
                    {g.items.map((i) => <MenuItemCard key={i.id} item={i} onOpen={() => openItem(i.slug)} />)}
                  </div>
                ) : (
                  <div className="grid gap-x-12 md:grid-cols-2">
                    {g.items.map((i) => <MenuItemRow key={i.id} item={i} onOpen={() => openItem(i.slug)} />)}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        <p className="mt-20 border-t border-line pt-6 text-xs leading-relaxed text-dim">
          Prices are in Philippine pesos and inclusive of VAT; a 10% service charge applies. Please tell us about any allergies. Availability of rare spirits may vary.
        </p>
      </div>

      {slug && <MenuItemDialog slug={slug} onClose={closeItem} />}
    </>
  );
}

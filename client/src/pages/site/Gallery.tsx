import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Image as ImageIcon } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { GalleryCategory, GalleryImage } from '../../lib/types';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { PageHeader } from '../../components/site/SiteLayout';
import { Lightbox } from '../../components/site/EventPieces';
import { Seo } from '../../components/site/Seo';

const CATS: { key: GalleryCategory | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'INTERIOR', label: 'Interior' },
  { key: 'COCKTAILS', label: 'Cocktails' },
  { key: 'FOOD', label: 'Food' },
  { key: 'EVENTS', label: 'Nightlife' },
];

export default function Gallery() {
  const [cat, setCat] = useState<GalleryCategory | ''>('');
  const [open, setOpen] = useState<number | null>(null);
  const q = useQuery({ queryKey: ['gallery', cat], queryFn: () => api.get<GalleryImage[]>('/public/gallery', { category: cat.toLowerCase() }) });
  const images = q.data ?? [];

  return (
    <>
      <Seo title="Gallery" description="Inside The Gilded Hour: the room, the cocktails, the food and the nights." />
      <PageHeader eyebrow="Gallery" title="A look inside" intro="Brass, leather and low light — and what comes across the bar." />
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-10 flex flex-wrap gap-2" role="group" aria-label="Filter gallery">
          {CATS.map((c) => (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              aria-pressed={cat === c.key}
              className={clsx('rounded-full border px-4 py-1.5 text-xs transition', cat === c.key ? 'border-gold bg-gold/15 text-gold-light' : 'border-line text-muted hover:border-gold/40 hover:text-cream')}
            >
              {c.label}
            </button>
          ))}
        </div>

        {q.isLoading ? (
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className={clsx('mb-4 w-full', i % 2 ? 'h-80' : 'h-60')} />)}</div>
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        ) : images.length === 0 ? (
          <EmptyState icon={ImageIcon} title="No photos here yet" />
        ) : (
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
            {images.map((img, i) => (
              <button key={img.id} onClick={() => setOpen(i)} className="group relative mb-4 block w-full overflow-hidden bg-smoke break-inside-avoid" aria-label={`Open ${img.title}`}>
                <img src={img.url.replace(/w=\d+/, 'w=900')} alt={img.alt ?? img.title} loading="lazy" className={clsx('w-full object-cover transition duration-700 group-hover:scale-[1.03]', i % 3 === 1 ? 'aspect-[3/4]' : 'aspect-[4/3]')} />
                <span className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent opacity-0 transition group-hover:opacity-100" />
                <span className="absolute bottom-0 left-0 p-4 text-left font-display text-lg italic text-cream opacity-0 transition group-hover:opacity-100">{img.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {open !== null && images[open] && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

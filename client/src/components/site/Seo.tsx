import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { useSettings } from '../../context/Settings';

interface Props {
  title?: string;
  description?: string;
  image?: string | null;
  type?: 'website' | 'article' | 'event';
  jsonLd?: Record<string, unknown>;
  noindex?: boolean;
}

export function Seo({ title, description, image, type = 'website', jsonLd, noindex }: Props) {
  const { settings } = useSettings();
  const { pathname } = useLocation();
  const site = settings?.general.name ?? 'The Gilded Hour';
  const fullTitle = title ? `${title} · ${site}` : settings?.seo.title ?? site;
  const desc = description ?? settings?.seo.description ?? '';
  const img = image ?? settings?.seo.ogImage;
  const url = typeof window !== 'undefined' ? window.location.origin + pathname : pathname;
  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      <link rel="canonical" href={url} />
      <meta property="og:site_name" content={site} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:type" content={type === 'event' ? 'website' : type} />
      <meta property="og:url" content={url} />
      {img && <meta property="og:image" content={img} />}
      <meta name="twitter:card" content="summary_large_image" />
      {noindex && <meta name="robots" content="noindex,nofollow" />}
      {jsonLd && <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>}
    </Helmet>
  );
}

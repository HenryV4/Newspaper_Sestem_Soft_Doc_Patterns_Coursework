import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Ad, AdFormat, AdPlacement } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { assetUrl, cx } from '../utils';

/** Sidebar slots take square banners; the top banner and in-article slots take rectangular ones. */
const FORMAT_OF: Record<AdPlacement, AdFormat> = { SIDEBAR: 'square', TOP_BANNER: 'rectangular', IN_ARTICLE: 'rectangular' };

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Renders active banners of the slot's format; ad-free subscribers never see (or fetch) them. */
export function AdSlot({ placement, categoryId, limit = 1, className }: { placement: AdPlacement; categoryId?: number; limit?: number; className?: string }) {
  const { isAdFree, version, loading } = useAuth();
  const [ads, setAds] = useState<Ad[]>([]);
  const format = FORMAT_OF[placement];

  useEffect(() => {
    if (loading) return;
    if (isAdFree) {
      setAds([]);
      return;
    }
    let cancelled = false;
    api
      .ads(format, categoryId)
      // Several campaigns share a slot: rotate them at random on every page view.
      .then((list) => !cancelled && setAds(shuffle(list).slice(0, limit)))
      .catch(() => !cancelled && setAds([]));
    return () => {
      cancelled = true;
    };
  }, [format, categoryId, isAdFree, version, loading, limit]);

  if (isAdFree || !ads.length) return null;

  return (
    <div className={cx('space-y-3', className)} aria-label="Advertisement" data-ad-format={format}>
      {ads.map((ad) => (
        <a
          key={ad.id}
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={() => void api.adClick(ad.id).catch(() => undefined)}
          className="group block overflow-hidden rounded-lg border border-stone-200 bg-white"
        >
          <div className="flex items-center justify-between bg-stone-100 px-2 py-0.5 text-[10px] uppercase tracking-wider text-stone-500">
            <span>Advertisement</span>
            <span>{ad.advertiserName}</span>
          </div>
          <img
            src={assetUrl(ad.imageUrl)}
            alt={ad.title}
            className={cx(
              'w-full bg-stone-100',
              // Square slots are 1:1; rectangular ones (top banner, in-article) are a standard 3:1 (e.g. 900×300).
              format === 'square' ? 'aspect-square object-cover' : 'aspect-[3/1] object-cover',
            )}
            loading="lazy"
          />
          <p className="px-3 py-2 text-xs font-medium text-stone-700 group-hover:text-brand-700">{ad.title}</p>
        </a>
      ))}
    </div>
  );
}

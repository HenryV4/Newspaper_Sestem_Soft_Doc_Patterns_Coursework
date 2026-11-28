import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Lock, Sparkles, TrendingUp, X } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { Article, CategoryNode, Strategy } from '../api/types';
import { AdSlot } from '../components/AdSlot';
import { ArticleCard } from '../components/ArticleCard';
import { CategoryTree } from '../components/CategoryTree';
import { EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { cx, flattenTree } from '../utils';

const PAGE_SIZE = 12;

const STRATEGIES: { id: Strategy; label: string; icon: typeof Clock; hint: string }[] = [
  { id: 'latest', label: 'Latest', icon: Clock, hint: 'Newest stories first' },
  { id: 'popular', label: 'Popular', icon: TrendingUp, hint: 'Ranked by views, likes and comments' },
  { id: 'personalized', label: 'For You', icon: Sparkles, hint: 'Based on your favourite categories and reactions' },
];

export function HomePage() {
  const { user, version, openAuth } = useAuth();
  const [params, setParams] = useSearchParams();
  const strategy = (params.get('strategy') as Strategy | null) ?? 'latest';
  const categoryId = params.get('categoryId') ? Number(params.get('categoryId')) : undefined;
  const tag = params.get('tag') ?? undefined;
  const search = params.get('search') ?? undefined;

  const [tree, setTree] = useState<CategoryNode[]>([]);
  const [tags, setTags] = useState<{ id: number; name: string }[]>([]);
  const [items, setItems] = useState<Article[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.categoryTree().then(setTree).catch(() => undefined);
    api.tags().then(setTags).catch(() => undefined);
  }, []);

  const load = useCallback(
    async (pageNo: number, append: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const r = await api.feed({ strategy, categoryId, tag, search, page: pageNo, pageSize: PAGE_SIZE });
        setItems((prev) => (append ? [...prev, ...r.items] : r.items));
        setTotal(r.total);
        setPage(pageNo);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [strategy, categoryId, tag, search],
  );

  // Reload from page 1 whenever the filters or the identity (subscription!) change.
  useEffect(() => {
    void load(1, false);
  }, [load, version]);

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v === undefined ? next.delete(k) : next.set(k, v));
    setParams(next);
  };

  const pickStrategy = (s: Strategy) => {
    if (s === 'personalized' && !user) {
      openAuth('login');
      return;
    }
    update({ strategy: s === 'latest' ? undefined : s });
  };

  const categoryName = categoryId !== undefined ? flattenTree(tree).find((x) => x.node.id === categoryId)?.node.name : undefined;
  const filters = [
    categoryName && { label: categoryName, clear: () => update({ categoryId: undefined }) },
    tag && { label: `#${tag}`, clear: () => update({ tag: undefined }) },
    search && { label: `“${search}”`, clear: () => update({ search: undefined }) },
  ].filter(Boolean) as { label: string; clear: () => void }[];

  return (
    <div className="space-y-6">
      <AdSlot placement="TOP_BANNER" categoryId={categoryId} />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_300px]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <CategoryTree tree={tree} selected={categoryId} onSelect={(id) => update({ categoryId: String(id) })} onClear={() => update({ categoryId: undefined })} />
          {tags.length > 0 && (
            <div className="card p-3">
              <h2 className="mb-2 px-1 font-serif text-base font-bold">Topics</h2>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <button key={t.id} onClick={() => update({ tag: tag === t.name ? undefined : t.name })} className={cx('rounded-full border px-2.5 py-1 text-xs', tag === t.name ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300 bg-white hover:bg-stone-100')}>
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        <section aria-label="News feed" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Feed algorithm">
            {STRATEGIES.map(({ id, label, icon: Icon, hint }) => (
              <button
                key={id}
                role="tab"
                aria-selected={strategy === id}
                title={hint}
                onClick={() => pickStrategy(id)}
                className={cx('flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition', strategy === id ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100')}
              >
                <Icon size={14} /> {label}
                {id === 'personalized' && !user && <Lock size={11} />}
              </button>
            ))}
            <span className="ml-auto text-xs text-stone-500">{total} stories</span>
          </div>

          {filters.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {filters.map((f) => (
                <button key={f.label} onClick={f.clear} className="flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100">
                  {f.label} <X size={12} />
                </button>
              ))}
            </div>
          )}

          <ErrorNote message={error} />
          {!error && loading && !items.length && <Spinner />}
          {!loading && !error && !items.length && <EmptyState title="No stories found" hint="Try another section, topic or search term." />}

          <div className="grid gap-4 md:grid-cols-2">
            {items.map((a, i) => (
              <ArticleCard key={a.id} article={a} featured={i === 0 && page === 1 && strategy === 'latest' && !filters.length} />
            ))}
          </div>

          {items.length < total && (
            <div className="mt-6 text-center">
              <button className="btn btn-outline" disabled={loading} onClick={() => void load(page + 1, true)}>
                {loading ? 'Loading…' : 'Load more stories'}
              </button>
            </div>
          )}
        </section>

        <aside className="hidden space-y-4 xl:sticky xl:top-24 xl:block xl:self-start">
          <AdSlot placement="SIDEBAR" categoryId={categoryId} limit={2} />
        </aside>
      </div>
    </div>
  );
}

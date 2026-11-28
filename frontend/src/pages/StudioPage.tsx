import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ExternalLink, FilePlus2, Newspaper, Pencil, Plus, Send, Trash2, Upload, Wallet, X, Zap } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { Article, ArticleInput, ArticleStatus, CategoryNode, Earnings, MediaType } from '../api/types';
import { ArticleBadges } from '../components/ArticleCard';
import { CardFormModal } from '../components/CardForm';
import { Badge, EmptyState, ErrorNote, Field, Modal, Spinner, StatusBadge, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { assetUrl, cx, flattenTree, formatDate, money } from '../utils';

type View = 'articles' | 'editor';
type Preset = ArticleInput['preset'];

const emptyInput = (categoryId: number): ArticleInput => ({
  title: '',
  summary: '',
  content: '',
  preset: 'STANDARD',
  isPremium: false,
  isBreaking: false,
  categoryId,
  secondaryCategoryIds: [],
  tags: [],
  media: [],
  status: 'DRAFT',
});

const PRESETS: { id: Preset; label: string; hint: string }[] = [
  { id: 'STANDARD', label: 'Standard', hint: 'Custom configuration' },
  { id: 'BREAKING', label: 'Breaking News', hint: 'ArticleDirector.constructBreakingNews' },
  { id: 'PREMIUM', label: 'Premium Exclusive', hint: 'ArticleDirector.constructPremiumArticle' },
];

function Editor({ editing, tree, knownTags, canPremium, onDone }: { editing: Article | null; tree: CategoryNode[]; knownTags: string[]; canPremium: boolean; onDone: () => void }) {
  const toast = useToast();
  const flat = flattenTree(tree);
  const [form, setForm] = useState<ArticleInput>(() =>
    editing
      ? {
          title: editing.title,
          summary: editing.summary,
          content: editing.content,
          preset: editing.isBreaking ? 'BREAKING' : editing.isPremium ? 'PREMIUM' : 'STANDARD',
          isPremium: editing.isPremium,
          isBreaking: editing.isBreaking,
          categoryId: editing.categoryId,
          secondaryCategoryIds: editing.categoryIds.filter((c) => c !== editing.categoryId),
          tags: editing.tags,
          media: editing.media.map((m) => ({ url: m.url, type: m.type, caption: m.caption ?? '' })),
          status: editing.status,
        }
      : emptyInput(flat[0]?.node.id ?? 0),
  );
  const [tagText, setTagText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ArticleInput>(k: K, v: ArticleInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const applyPreset = (p: Preset) =>
    setForm((f) => ({ ...f, preset: p, isBreaking: p === 'BREAKING' ? true : p === 'PREMIUM' ? false : f.isBreaking, isPremium: p === 'PREMIUM' ? true : p === 'BREAKING' ? false : f.isPremium }));

  const addTags = (raw: string) => {
    const incoming = raw.split(',').map((t) => t.trim()).filter(Boolean);
    if (incoming.length) set('tags', [...new Set([...form.tags, ...incoming])]);
    setTagText('');
  };
  const onTagKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTags(tagText);
    }
  };

  const save = async (status: ArticleStatus) => {
    setError(null);
    setBusy(true);
    try {
      const payload: ArticleInput = { ...form, status, media: form.media.filter((m) => m.url.trim()) };
      if (editing) await api.updateArticle(editing.id, payload);
      else await api.createArticle(payload);
      toast.success(status === 'PUBLISHED' ? 'Article published — followers were notified' : status === 'ARCHIVED' ? 'Article archived' : 'Draft saved');
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const [uploading, setUploading] = useState(false);
  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    const added: ArticleInput['media'] = [];
    for (const file of Array.from(files)) {
      try {
        const { url, type } = await api.uploadMedia(file);
        added.push({ url, type, caption: '' });
      } catch (e) {
        setError(`${file.name}: ${errorMessage(e)}`);
      }
    }
    if (added.length) setForm((f) => ({ ...f, media: [...f.media, ...added] }));
    setUploading(false);
  };

  const updateMedia = (i: number, patch: Partial<ArticleInput['media'][number]>) =>
    set('media', form.media.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));

  return (
    <form className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" onSubmit={(e) => { e.preventDefault(); void save('PUBLISHED'); }}>
      <div className="card space-y-4 p-5">
        <div>
          <p className="label">Article preset (Builder + Director)</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button type="button" key={p.id} title={p.id === 'PREMIUM' && !canPremium ? 'Requires an active Premium subscription' : p.hint} disabled={p.id === 'PREMIUM' && !canPremium} onClick={() => applyPreset(p.id)} className={cx('btn border', form.preset === p.id ? (p.id === 'BREAKING' ? 'border-brand-600 bg-brand-600 text-white' : p.id === 'PREMIUM' ? 'border-amber-500 bg-amber-500 text-white' : 'border-stone-900 bg-stone-900 text-white') : 'btn-outline')}>
                {p.id === 'BREAKING' && <Zap size={14} />} {p.label}
              </button>
            ))}
          </div>
          {!canPremium && <p className="mt-1.5 text-xs text-stone-500">Premium articles require an active Premium subscription. <Link to="/profile?tab=billing" className="font-semibold text-brand-600 hover:underline">View subscription plans</Link></p>}
        </div>
        <Field label="Title"><input className={cx('input font-serif text-lg', form.isBreaking && 'border-brand-500')} value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={255} required /></Field>
        <Field label="Summary (shown on cards; auto-generated when empty)"><textarea className="input min-h-16" value={form.summary} onChange={(e) => set('summary', e.target.value)} maxLength={2000} /></Field>
        <Field label="Content"><textarea className="input min-h-72 font-serif" value={form.content} onChange={(e) => set('content', e.target.value)} required /></Field>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <p className="label !mb-0">Media attachments</p>
            <div className="flex gap-2">
              <label className={cx('btn btn-outline cursor-pointer !py-1', uploading && 'pointer-events-none opacity-60')}>
                <Upload size={14} /> {uploading ? 'Uploading…' : 'Upload files'}
                <input type="file" multiple hidden accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm" onChange={(e) => { void uploadFiles(e.target.files); e.target.value = ''; }} aria-label="Upload photos or videos" />
              </label>
              <button type="button" className="btn btn-outline !py-1" onClick={() => set('media', [...form.media, { url: '', type: 'IMAGE', caption: '' }])}><Plus size={14} /> Add by URL</button>
            </div>
          </div>
          <div className="space-y-2">
            {form.media.map((m, i) => {
              const uploaded = m.url.startsWith('/uploads/');
              return (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 p-2">
                  {uploaded && m.type === 'IMAGE' && <img src={assetUrl(m.url)} alt="" className="h-12 w-16 rounded object-cover" />}
                  {uploaded && m.type === 'VIDEO' && <video src={assetUrl(m.url)} muted preload="metadata" className="h-12 w-16 rounded bg-black object-cover" />}
                  <select className="input !w-28" value={m.type} onChange={(e) => updateMedia(i, { type: e.target.value as MediaType })} aria-label="Media type" disabled={uploaded}>
                    <option value="IMAGE">Image</option>
                    <option value="VIDEO">Video</option>
                  </select>
                  {uploaded ? (
                    <span className="min-w-32 flex-1 truncate text-xs text-stone-500" title={m.url}>Uploaded file</span>
                  ) : (
                    <input className="input min-w-48 flex-1" placeholder="https://… (.jpg, .mp4, YouTube or Vimeo link)" value={m.url} onChange={(e) => updateMedia(i, { url: e.target.value })} aria-label="Media URL" />
                  )}
                  <input className="input min-w-40 flex-1" placeholder="Caption" value={m.caption} onChange={(e) => updateMedia(i, { caption: e.target.value })} aria-label="Caption" />
                  <button type="button" className="p-1 text-stone-400 hover:text-red-600" onClick={() => set('media', form.media.filter((_, idx) => idx !== i))} aria-label="Remove media"><X size={16} /></button>
                </div>
              );
            })}
            {!form.media.length && <p className="text-xs text-stone-500">No media attached. Upload photos (PNG, JPEG, GIF, WebP · max 10 MB) or videos (MP4, WebM · max 100 MB), or add one by URL.</p>}
          </div>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="card space-y-3 p-4">
          <Field label="Primary category">
            <select className="input" value={form.categoryId} onChange={(e) => set('categoryId', Number(e.target.value))}>
              {flat.map(({ node, depth }) => <option key={node.id} value={node.id}>{'— '.repeat(depth)}{node.name}</option>)}
            </select>
          </Field>
          <div>
            <p className="label">Secondary categories</p>
            <div className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-stone-200 p-2">
              {flat.filter(({ node }) => node.id !== form.categoryId).map(({ node, depth }) => (
                <label key={node.id} className="flex items-center gap-2 text-sm" style={{ paddingLeft: depth * 14 }}>
                  <input type="checkbox" checked={form.secondaryCategoryIds.includes(node.id)} onChange={(e) => set('secondaryCategoryIds', e.target.checked ? [...form.secondaryCategoryIds, node.id] : form.secondaryCategoryIds.filter((c) => c !== node.id))} />
                  {node.name}
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="label">Tags</p>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {form.tags.map((t) => (
                <span key={t} className="flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs">{t}<button type="button" onClick={() => set('tags', form.tags.filter((x) => x !== t))} aria-label={`Remove ${t}`}><X size={11} /></button></span>
              ))}
            </div>
            <input className="input" list="known-tags" placeholder="Type a tag and press Enter" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={onTagKey} onBlur={() => addTags(tagText)} />
            <datalist id="known-tags">{knownTags.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>

        <div className="card space-y-1 p-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isBreaking} disabled={form.preset !== 'STANDARD'} onChange={(e) => set('isBreaking', e.target.checked)} /> Breaking news</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isPremium} disabled={form.preset !== 'STANDARD' || !canPremium} onChange={(e) => set('isPremium', e.target.checked)} /> Premium (subscribers only){!canPremium && <span className="text-xs text-stone-400">— requires a Premium subscription</span>}</label>
          {form.preset !== 'STANDARD' && <p className="text-xs text-stone-500">Flags are set by the “{PRESETS.find((p) => p.id === form.preset)?.label}” preset. Switch to Standard to customise.</p>}
        </div>

        <ErrorNote message={error} />
        <div className="flex flex-col gap-2">
          <button className="btn btn-primary" disabled={busy}><Send size={14} /> {editing?.status === 'PUBLISHED' ? 'Save & keep published' : 'Publish now'}</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void save('DRAFT')}>Save as draft</button>
          <button type="button" className="btn btn-outline" onClick={onDone}>Cancel</button>
        </div>
      </aside>
    </form>
  );
}

function EarningsModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [e, setE] = useState<Earnings | null>(null);
  const [amount, setAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.earnings().then((r) => { setE(r); setAmount(r.available.toFixed(2)); }).catch((x) => setError(errorMessage(x)));
  }, []);

  const value = Number(amount);
  const valid = !!e && value >= e.minPayout && value <= e.available;

  return (
    <Modal title="Earnings & payout" onClose={onClose}>
      <ErrorNote message={error} />
      {!e ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Gross earned</p><p className="font-serif text-xl font-bold">{money(e.grossEarnings)}</p></div>
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Paid out</p><p className="font-serif text-xl font-bold">{money(e.paidOut)}</p></div>
            <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Available</p><p className="font-serif text-xl font-bold text-emerald-800">{money(e.available)}</p></div>
          </div>
          <p className="text-xs text-stone-500">{e.totalViews.toLocaleString()} views · {e.totalLikes.toLocaleString()} likes. Rates: {money(e.rates.perView)}/view, {money(e.rates.perPremiumView)}/premium view, {money(e.rates.perLike)}/like.</p>
          <Field label={`Payout amount (min ${money(e.minPayout)})`}>
            <input className="input" type="number" min={e.minPayout} max={e.available} step="0.01" value={amount} onChange={(ev) => setAmount(ev.target.value)} />
          </Field>
          <button className="btn btn-primary w-full" disabled={!valid} onClick={() => setPaying(true)}><Wallet size={14} /> Request payout</button>
        </div>
      )}
      {paying && e && (
        <CardFormModal
          title="Payout destination"
          summary={`${money(value)} will be sent to this card.`}
          submitLabel={`Send ${money(value)}`}
          onClose={() => setPaying(false)}
          onSubmit={async (card) => {
            const r = await api.payout(value, card);
            setE(r.earnings);
            setAmount(r.earnings.available.toFixed(2));
            setPaying(false);
            toast.success(`Payout sent (${r.transactionId})`);
          }}
        />
      )}
    </Modal>
  );
}

export function StudioPage() {
  const toast = useToast();
  const { user, subscription, refresh } = useAuth();
  // Business rule: premium articles need an ACTIVE subscription with premium access.
  const canPremium = user?.role === 'JOURNALIST' && !!subscription?.canAccessPremium;
  const [view, setView] = useState<View>('articles');
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [filter, setFilter] = useState<'ALL' | ArticleStatus>('ALL');
  const [tree, setTree] = useState<CategoryNode[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [editing, setEditing] = useState<Article | null>(null);
  const [earnings, setEarnings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setArticles(await api.myArticles());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void refresh(); // pick up a premium upgrade granted since login
    void load();
    api.categoryTree().then(setTree).catch(() => undefined);
    api.tags().then((t) => setTags(t.map((x) => x.name))).catch(() => undefined);
  }, [load, refresh]);

  const setStatus = async (a: Article, status: ArticleStatus) => {
    try {
      await api.updateArticle(a.id, {
        title: a.title, summary: a.summary, content: a.content,
        preset: a.isBreaking ? 'BREAKING' : a.isPremium ? 'PREMIUM' : 'STANDARD',
        isPremium: a.isPremium, isBreaking: a.isBreaking, categoryId: a.categoryId,
        secondaryCategoryIds: a.categoryIds.filter((c) => c !== a.categoryId), tags: a.tags,
        media: a.media.map((m) => ({ url: m.url, type: m.type, caption: m.caption ?? '' })), status,
      });
      toast.success(status === 'PUBLISHED' ? 'Published — followers notified' : `Moved to ${status.toLowerCase()}`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async (a: Article) => {
    if (!confirm(`Delete “${a.title}” permanently?`)) return;
    try {
      await api.deleteArticle(a.id);
      toast.success('Article deleted');
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const openEditor = (a: Article | null) => {
    setEditing(a);
    setView('editor');
  };

  if (error) return <ErrorNote message={error} />;
  if (!articles) return <Spinner />;

  const counts = (s: ArticleStatus) => articles.filter((a) => a.status === s).length;
  const shown = filter === 'ALL' ? articles : articles.filter((a) => a.status === filter);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="font-serif text-3xl font-black">Journalist Studio</h1>
        {canPremium ? <Badge tone="amber">Premium journalist</Badge> : <Badge>Regular journalist</Badge>}
        <div className="ml-auto flex gap-2">
          <button className="btn btn-outline" onClick={() => setEarnings(true)}><Wallet size={15} /> Earnings &amp; payout</button>
          <button className="btn btn-primary" onClick={() => openEditor(null)}><FilePlus2 size={15} /> New article</button>
        </div>
      </div>
      <Tabs<View> value={view} onChange={(v) => (v === 'articles' ? setView(v) : openEditor(editing))} tabs={[{ id: 'articles', label: 'My articles', icon: <Newspaper size={15} />, count: articles.length }, { id: 'editor', label: editing ? 'Edit article' : 'Write', icon: <Pencil size={15} /> }]} />

      {view === 'editor' ? (
        <Editor key={`${editing?.id ?? 'new'}-${canPremium}`} editing={editing} tree={tree} knownTags={tags} canPremium={canPremium} onDone={() => { setView('articles'); setEditing(null); void load(); }} />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {(['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'] as const).map((s) => (
              <button key={s} onClick={() => setFilter(s)} className={cx('rounded-full border px-3 py-1 text-xs font-semibold', filter === s ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white hover:bg-stone-100')}>
                {s === 'ALL' ? `All (${articles.length})` : `${s} (${counts(s)})`}
              </button>
            ))}
          </div>
          {!shown.length ? (
            <EmptyState title="No articles here yet" action={<button className="btn btn-primary" onClick={() => openEditor(null)}>Write your first article</button>} />
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                  <tr><th className="p-3">Title</th><th>Status</th><th className="text-right">Views</th><th className="text-right">Likes</th><th className="text-right">Dislikes</th><th className="text-right">Comments</th><th className="pl-4">Date</th><th className="pr-3 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {shown.map((a) => (
                    <tr key={a.id} className="hover:bg-stone-50">
                      <td className="max-w-xs p-3"><div className="mb-0.5 flex gap-1"><ArticleBadges article={a} /></div><span className="font-semibold">{a.title}</span></td>
                      <td><StatusBadge status={a.status} /></td>
                      <td className="text-right tabular-nums">{a.viewsCount.toLocaleString()}</td>
                      <td className="text-right tabular-nums">{a.likesCount}</td>
                      <td className="text-right tabular-nums">{a.dislikesCount}</td>
                      <td className="text-right tabular-nums">{a.commentsCount}</td>
                      <td className="whitespace-nowrap pl-4 text-xs text-stone-500">{formatDate(a.publishedAt ?? a.createdAt)}</td>
                      <td className="pr-3"><div className="flex justify-end gap-1">
                        <Link to={`/article/${a.id}`} className="btn btn-outline !px-2" title="Open" aria-label="Open"><ExternalLink size={14} /></Link>
                        <button className="btn btn-outline !px-2" title="Edit" aria-label="Edit" onClick={() => openEditor(a)}><Pencil size={14} /></button>
                        {a.status === 'DRAFT' && <button className="btn btn-outline !px-2" title="Publish" aria-label="Publish" onClick={() => void setStatus(a, 'PUBLISHED')}><Send size={14} /></button>}
                        {a.status === 'PUBLISHED' && <button className="btn btn-outline !px-2" title="Archive" aria-label="Archive" onClick={() => void setStatus(a, 'ARCHIVED')}><Archive size={14} /></button>}
                        <button className="btn btn-danger !px-2" title="Delete" aria-label="Delete" onClick={() => void remove(a)}><Trash2 size={14} /></button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {earnings && <EarningsModal onClose={() => setEarnings(false)} />}
    </div>
  );
}

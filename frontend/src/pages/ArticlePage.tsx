import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, Crown, Eye, Flag, Lock, ThumbsDown, ThumbsUp, Trash2, UserCheck, UserPlus } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { ArticleDetail } from '../api/types';
import { AdSlot } from '../components/AdSlot';
import { ArticleBadges } from '../components/ArticleCard';
import { Avatar, EmptyState, Modal, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { assetUrl, cx, embedUrl, formatDate, timeAgo } from '../utils';

function Paywall() {
  const { user, openAuth } = useAuth();
  return (
    <div className="relative -mt-24 rounded-xl border border-amber-200 bg-gradient-to-b from-white/0 via-white to-white pt-24">
      <div className="card mx-auto max-w-lg border-amber-300 bg-amber-50 p-6 text-center shadow-lg">
        <Crown className="mx-auto mb-2 text-amber-600" size={28} />
        <h2 className="font-serif text-xl font-bold">This is a Premium story</h2>
        <p className="mt-1 text-sm text-stone-700">
          {user ? 'Upgrade your plan to read the full article, plus enjoy an ad-free experience.' : 'Sign in or create an account, then subscribe to unlock the full article.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {user ? (
            <Link to="/profile?tab=billing" className="btn btn-primary">View subscription plans</Link>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => openAuth('login')}>Sign in</button>
              <button className="btn btn-outline" onClick={() => openAuth('register')}>Create account</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ArticlePage() {
  const { id } = useParams();
  const { user, version, openAuth, hasRole } = useAuth();
  const toast = useToast();
  const [detail, setDetail] = useState<ArticleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      setDetail(await api.article(Number(id)));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  // Reload on identity change so a purchase / logout immediately lifts or restores the paywall.
  useEffect(() => {
    setDetail(null);
    void load();
  }, [load, version]);

  if (error) return <EmptyState title="Article unavailable" hint={error} action={<Link to="/" className="btn btn-outline">Back to the feed</Link>} />;
  if (!detail) return <Spinner />;

  const { article: a, comments } = detail;
  const inter = a.interaction;
  const isSelf = user?.id === a.author.id;

  const requireUser = (fn: () => Promise<void>) => async () => {
    if (!user) return openAuth('login');
    try {
      await fn();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const react = (type: 'LIKE' | 'DISLIKE' | 'BOOKMARK') =>
    requireUser(async () => {
      const r = await api.interact(a.id, type);
      setDetail((d) => d && { ...d, article: { ...d.article, likesCount: r.likesCount, dislikesCount: r.dislikesCount, interaction: { isLiked: r.isLiked, isDisliked: r.isDisliked, isBookmarked: r.isBookmarked } } });
      if (type === 'BOOKMARK') toast.success(r.isBookmarked ? 'Saved to your reading list' : 'Removed from your reading list');
    });

  const follow = requireUser(async () => {
    const r = await api.toggleFollow(a.author.id);
    setDetail((d) => d && { ...d, isFollowingAuthor: r.isFollowing, followersCount: r.subscribersCount });
    toast.success(r.isFollowing ? `You now follow ${a.author.fullName}` : 'Unfollowed');
  });

  const submitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return openAuth('login');
    try {
      const c = await api.addComment(a.id, text);
      setDetail((d) => d && { ...d, comments: [c, ...d.comments], article: { ...d.article, commentsCount: d.article.commentsCount + 1 } });
      setText('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const removeComment = async (cid: number) => {
    try {
      await api.deleteComment(cid);
      setDetail((d) => d && { ...d, comments: d.comments.filter((c) => c.id !== cid), article: { ...d.article, commentsCount: Math.max(0, d.article.commentsCount - 1) } });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const submitReport = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.report(a.id, reason);
      toast.success(r.message);
      setReporting(false);
      setReason('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const images = a.media.filter((m) => m.type === 'IMAGE');
  const videos = a.media.filter((m) => m.type === 'VIDEO');
  const paragraphs = a.content.split(/\n{1,}/).filter(Boolean);
  const btn = (active: boolean) => cx('btn border', active ? 'border-brand-600 bg-brand-50 text-brand-700' : 'btn-outline');

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <article className="min-w-0">
        <nav className="mb-3 text-xs text-stone-500" aria-label="Breadcrumb">
          <Link to="/" className="hover:underline">Home</Link> /{' '}
          <Link to={`/?categoryId=${a.categoryId}`} className="font-semibold text-brand-600 hover:underline">{a.categoryName}</Link>
        </nav>
        <div className="mb-2 flex flex-wrap items-center gap-2"><ArticleBadges article={a} />
          {a.status !== 'PUBLISHED' && <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold uppercase">{a.status}</span>}
        </div>
        <h1 className="font-serif text-3xl font-black leading-tight md:text-4xl">{a.title}</h1>
        <p className="mt-3 text-lg text-stone-600">{a.summary}</p>

        <div className="my-5 flex flex-wrap items-center gap-3 border-y border-stone-200 py-3">
          <Link to={`/author/${a.author.id}`} className="flex items-center gap-2">
            <Avatar name={a.author.fullName} url={a.author.avatarUrl} size={40} />
            <span className="leading-tight">
              <span className="block text-sm font-semibold hover:underline">{a.author.fullName}</span>
              <span className="text-xs text-stone-500">{formatDate(a.publishedAt ?? a.createdAt, true)} · {timeAgo(a.publishedAt ?? a.createdAt)}</span>
            </span>
          </Link>
          {!isSelf && (
            <button className={cx('btn', detail.isFollowingAuthor ? 'btn-outline' : 'btn-primary')} onClick={follow}>
              {detail.isFollowingAuthor ? <><UserCheck size={14} /> Following</> : <><UserPlus size={14} /> Follow</>}
            </button>
          )}
          <span className="text-xs text-stone-500">{detail.followersCount} followers</span>
          <span className="ml-auto flex items-center gap-1 text-xs text-stone-500"><Eye size={14} /> {a.viewsCount.toLocaleString()} views</span>
        </div>

        {images[0] && (
          <figure className="mb-6">
            <img src={assetUrl(images[0].url)}alt={images[0].caption ?? a.title} className="max-h-[480px] w-full rounded-xl object-cover" />
            {images[0].caption && <figcaption className="mt-1.5 text-xs text-stone-500">{images[0].caption}</figcaption>}
          </figure>
        )}

        <div className={cx('article-body font-serif text-lg text-stone-800', a.isPaywalled && 'select-none')}>
          {paragraphs.map((p, i) => (
            <p key={i} className={cx(a.isPaywalled && i === paragraphs.length - 1 && 'opacity-60')}>{p}</p>
          ))}
        </div>

        {a.isPaywalled ? (
          <Paywall />
        ) : (
          <>
            <AdSlot placement="IN_ARTICLE" categoryId={a.categoryId} className="my-6" />
            {images.slice(1).length > 0 && (
              <div className="my-6 grid gap-3 sm:grid-cols-2">
                {images.slice(1).map((m) => (
                  <figure key={m.id}>
                    <img src={assetUrl(m.url)} alt={m.caption ?? ''} loading="lazy" className="h-56 w-full rounded-lg object-cover" />
                    {m.caption && <figcaption className="mt-1 text-xs text-stone-500">{m.caption}</figcaption>}
                  </figure>
                ))}
              </div>
            )}
            {videos.map((m) => (
              <figure key={m.id} className="my-6">
                {embedUrl(m.url) ? (
                  <iframe
                    src={embedUrl(m.url)!}
                    title={m.caption ?? a.title}
                    className="aspect-video w-full rounded-xl bg-black"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                ) : (
                  <video controls preload="metadata" className="w-full rounded-xl bg-black" src={assetUrl(m.url)}>
                    Your browser does not support HTML5 video.
                  </video>
                )}
                {m.caption && <figcaption className="mt-1 text-xs text-stone-500">{m.caption}</figcaption>}
              </figure>
            ))}
          </>
        )}

        {a.tags.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2">
            {a.tags.map((t) => <Link key={t} to={`/?tag=${encodeURIComponent(t)}`} className="rounded-full bg-stone-100 px-3 py-1 text-xs hover:bg-stone-200">#{t}</Link>)}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-3" role="toolbar" aria-label="Article actions">
          <button className={btn(!!inter?.isLiked)} onClick={react('LIKE')}><ThumbsUp size={15} /> {a.likesCount}</button>
          <button className={btn(!!inter?.isDisliked)} onClick={react('DISLIKE')}><ThumbsDown size={15} /> {a.dislikesCount}</button>
          <button className={btn(!!inter?.isBookmarked)} onClick={react('BOOKMARK')}><Bookmark size={15} fill={inter?.isBookmarked ? 'currentColor' : 'none'} /> {inter?.isBookmarked ? 'Saved' : 'Save'}</button>
          <button className="btn btn-outline ml-auto" onClick={() => (user ? setReporting(true) : openAuth('login'))}><Flag size={15} /> Report</button>
        </div>

        <section className="mt-10" aria-label="Comments">
          <h2 className="mb-4 font-serif text-2xl font-bold">Comments ({comments.length})</h2>
          {user ? (
            <form onSubmit={submitComment} className="mb-6 flex gap-3">
              <Avatar name={user.fullName} url={user.avatarUrl} size={36} />
              <div className="flex-1">
                <textarea className="input min-h-20" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Join the discussion…" required />
                <button className="btn btn-primary mt-2" disabled={!text.trim()}>Post comment</button>
              </div>
            </form>
          ) : (
            <p className="mb-6 flex items-center gap-2 rounded-lg bg-stone-100 px-4 py-3 text-sm text-stone-600">
              <Lock size={14} /> <button className="font-semibold text-brand-600 hover:underline" onClick={() => openAuth('login')}>Sign in</button> to leave a comment.
            </p>
          )}
          {!comments.length && <p className="text-sm text-stone-500">No comments yet. Be the first to share your thoughts.</p>}
          <ul className="space-y-4">
            {comments.map((c) => (
              <li key={c.id} className="flex gap-3">
                <Avatar name={c.user.fullName} url={c.user.avatarUrl} size={36} />
                <div className="min-w-0 flex-1 rounded-lg bg-white p-3 ring-1 ring-stone-200">
                  <div className="flex items-center gap-2 text-xs text-stone-500">
                    <span className="font-semibold text-stone-800">{c.user.fullName}</span> {timeAgo(c.createdAt)}
                    {(user?.id === c.user.id || hasRole('ADMIN')) && (
                      <button className="ml-auto text-stone-400 hover:text-red-600" onClick={() => void removeComment(c.id)} aria-label="Delete comment"><Trash2 size={14} /></button>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-line break-words text-sm">{c.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </article>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <AdSlot placement="SIDEBAR" categoryId={a.categoryId} />
      </aside>

      {reporting && (
        <Modal title="Report this article" onClose={() => setReporting(false)}>
          <form onSubmit={submitReport} className="space-y-3">
            <p className="text-sm text-stone-600">Tell the moderators what is wrong with “{a.title}”.</p>
            <textarea className="input min-h-24" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} required placeholder="e.g. Contains unverified claims" autoFocus />
            <button className="btn btn-primary w-full" disabled={reason.trim().length < 3}>Submit report</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

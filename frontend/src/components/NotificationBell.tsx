import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, CheckCheck, ChevronDown, Crown, GraduationCap, Mail, Newspaper, PenLine, Settings, Sparkles, Users, Zap } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { NotificationItem, NotificationKind, NotificationStory } from '../api/types';
import { useToast } from '../context/Toast';
import { assetUrl, cx, parseDate, timeAgo } from '../utils';

/** Icon + colour per notification kind. */
const KINDS: Record<NotificationKind, { icon: ReactNode; tone: string; label: string }> = {
  ARTICLE: { icon: <Newspaper size={16} />, tone: 'bg-sky-100 text-sky-700', label: 'New article' },
  BREAKING: { icon: <Zap size={16} />, tone: 'bg-red-100 text-red-700', label: 'Breaking' },
  DIGEST: { icon: <Sparkles size={16} />, tone: 'bg-amber-100 text-amber-700', label: 'Daily digest' },
  TEAM_INVITE: { icon: <Mail size={16} />, tone: 'bg-violet-100 text-violet-700', label: 'Team invitation' },
  TEAM: { icon: <Users size={16} />, tone: 'bg-violet-100 text-violet-700', label: 'Team' },
  STUDENT: { icon: <GraduationCap size={16} />, tone: 'bg-emerald-100 text-emerald-700', label: 'Student' },
  SUBSCRIPTION: { icon: <Crown size={16} />, tone: 'bg-amber-100 text-amber-700', label: 'Subscription' },
  JOURNALIST: { icon: <PenLine size={16} />, tone: 'bg-stone-200 text-stone-700', label: 'Journalist' },
  GENERAL: { icon: <Bell size={16} />, tone: 'bg-stone-100 text-stone-600', label: 'Notification' },
};

type Filter = 'all' | 'unread';

/** "Today" / "Yesterday" / "Earlier" bucket of a notification. */
function dayGroup(createdAt: string): string {
  const d = parseDate(createdAt);
  if (!d) return 'Earlier';
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const days = Math.round((start.getTime() - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier';
}

function Thumb({ story, size = 'h-11 w-14' }: { story: NotificationStory; size?: string }) {
  return story.thumbnail ? (
    <img src={assetUrl(story.thumbnail)} alt="" loading="lazy" className={cx(size, 'shrink-0 rounded-md bg-stone-100 object-cover')} />
  ) : (
    <span className={cx(size, 'flex shrink-0 items-center justify-center rounded-md bg-stone-100 text-stone-400')}><Newspaper size={16} /></span>
  );
}

export function NotificationBell() {
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);
  const [ringing, setRinging] = useState(false);
  /** Digests the reader has explicitly collapsed / expanded (unread digests start expanded). */
  const [toggled, setToggled] = useState<Set<number>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const prevUnread = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.notifications();
      setItems(r.items);
      setUnread(r.unreadCount);
    } catch {
      /* ignored: the bell is non-critical */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  // The bell shakes when something new arrives.
  useEffect(() => {
    if (prevUnread.current !== null && unread > prevUnread.current) {
      setRinging(true);
      const t = window.setTimeout(() => setRinging(false), 1200);
      prevUnread.current = unread;
      return () => window.clearTimeout(t);
    }
    prevUnread.current = unread;
  }, [unread]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markRead = async (n: NotificationItem) => {
    if (n.isRead) return;
    setItems((list) => list.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    setUnread((u) => Math.max(0, u - 1));
    try { await api.markRead(n.id); } catch { await load(); }
  };

  /** Marks the notification read and opens the page it is about. */
  const go = (n: NotificationItem, link: string | undefined) => {
    void markRead(n);
    if (!link) return;
    setOpen(false);
    navigate(link);
  };

  const markAll = async () => {
    setItems((list) => list.map((x) => ({ ...x, isRead: true })));
    setUnread(0);
    try { await api.markAllRead(); } catch { await load(); }
  };

  const digest = async () => {
    setBusy(true);
    try {
      const r = await api.digest();
      toast.success(r.delivered ? `Daily digest delivered (${r.articles.length} stories)` : 'No stories available for a digest right now');
      setFilter('all');
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const groups = useMemo(() => {
    const shown = filter === 'unread' ? items.filter((n) => !n.isRead) : items;
    const out: { label: string; rows: NotificationItem[] }[] = [];
    for (const n of shown) {
      const label = dayGroup(n.createdAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(n);
      else out.push({ label, rows: [n] });
    }
    return out;
  }, [items, filter]);

  const isExpanded = (n: NotificationItem): boolean => (toggled.has(n.id) ? n.isRead : !n.isRead);
  const toggle = (n: NotificationItem) =>
    setToggled((s) => {
      const next = new Set(s);
      if (next.has(n.id)) next.delete(n.id); else next.add(n.id);
      return next;
    });

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => { setOpen(!open); if (!open) void load(); }}
        className="relative rounded-full p-2 text-stone-700 hover:bg-stone-100"
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        aria-expanded={open}
      >
        <Bell size={20} className={cx(ringing && 'bell-ring')} />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[26rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl">
          <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-2.5">
            <h3 className="font-serif text-lg font-bold">Notifications</h3>
            {unread > 0 && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">{unread} new</span>}
            <button onClick={() => void markAll()} disabled={!unread} className="ml-auto flex items-center gap-1 text-xs font-semibold text-brand-600 disabled:text-stone-400">
              <CheckCheck size={14} /> Mark all read
            </button>
          </div>

          <div className="flex gap-1 border-b border-stone-100 px-3 pt-2" role="tablist">
            {(['all', 'unread'] as const).map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cx('rounded-t-md border-b-2 px-3 py-1.5 text-xs font-semibold', filter === f ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800')}
              >
                {f === 'all' ? 'All' : `Unread${unread ? ` (${unread})` : ''}`}
              </button>
            ))}
          </div>

          <div className="max-h-[28rem] overflow-y-auto">
            {!groups.length && (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-stone-500">
                <BellOff size={28} className="text-stone-300" />
                {filter === 'unread' ? 'You are all caught up.' : 'No notifications yet. Follow authors to get alerts.'}
              </div>
            )}
            {groups.map((g) => (
              <section key={g.label}>
                <h4 className="sticky top-0 z-10 bg-stone-50/95 px-4 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400 backdrop-blur">{g.label}</h4>
                {g.rows.map((n) => {
                  const k = KINDS[n.kind] ?? KINDS.GENERAL;
                  const stories = n.data?.stories ?? [];
                  const link = n.data?.link;

                  // Daily digest: a card listing every story, each one opens its article.
                  if (n.kind === 'DIGEST' && stories.length) {
                    const expanded = isExpanded(n);
                    return (
                      <div key={n.id} className={cx('border-b border-stone-100 px-4 py-3', !n.isRead && 'bg-brand-50/50')}>
                        <button onClick={() => toggle(n)} className="flex w-full items-center gap-3 text-left" aria-expanded={expanded}>
                          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', k.tone)}>{k.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className={cx('block text-sm', !n.isRead && 'font-semibold')}>{n.title}</span>
                            <span className="block text-xs text-stone-500">{stories.length} stories picked for you · {timeAgo(n.createdAt)}</span>
                          </span>
                          {!n.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                          <ChevronDown size={16} className={cx('shrink-0 text-stone-400 transition-transform', expanded && 'rotate-180')} />
                        </button>
                        {expanded && (
                          <ol className="mt-2 space-y-1">
                            {stories.map((s, i) => (
                              <li key={s.id}>
                                <button onClick={() => go(n, `/article/${s.id}`)} className="group flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-white hover:shadow-sm">
                                  <span className="w-4 shrink-0 text-center text-xs font-bold text-stone-400">{i + 1}</span>
                                  <Thumb story={s} />
                                  <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-stone-800 group-hover:text-brand-700">{s.title}</span>
                                </button>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    );
                  }

                  // Everything else: one clickable row that opens the article / page it is about.
                  const story = stories[0];
                  return (
                    <button
                      key={n.id}
                      onClick={() => go(n, link)}
                      className={cx('flex w-full items-start gap-3 border-b border-stone-100 px-4 py-3 text-left hover:bg-stone-50', !n.isRead && 'bg-brand-50/50')}
                    >
                      <span className={cx('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full', k.tone)}>{k.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className={cx('block text-sm', !n.isRead && 'font-semibold')}>{n.title}</span>
                        <span className="line-clamp-2 block whitespace-pre-line text-xs text-stone-600">{story ? story.title : n.message}</span>
                        <span className="mt-0.5 flex items-center gap-2 text-[11px] text-stone-400">
                          {timeAgo(n.createdAt)}
                          {link && <span className="font-semibold text-brand-600">{story ? 'Open article →' : 'Open →'}</span>}
                        </span>
                      </span>
                      {story && <Thumb story={story} />}
                      {!n.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                    </button>
                  );
                })}
              </section>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-stone-200 bg-stone-50 p-2">
            <button onClick={() => void digest()} disabled={busy} className="btn btn-outline flex-1">
              <Newspaper size={14} /> {busy ? 'Preparing…' : 'Run Daily Digest'}
            </button>
            <button onClick={() => { setOpen(false); navigate('/profile?tab=profile'); }} className="btn btn-outline !px-2.5" title="Notification settings" aria-label="Notification settings">
              <Settings size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

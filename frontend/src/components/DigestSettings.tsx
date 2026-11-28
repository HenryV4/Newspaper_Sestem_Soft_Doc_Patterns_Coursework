import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, Check, Hand, Loader2, LogIn, Send } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { DigestMode, Profile } from '../api/types';
import { useToast } from '../context/Toast';
import { cx, timeAgo } from '../utils';
import { TimePicker } from './TimePicker';

const MODES: { id: DigestMode; title: string; hint: string; icon: typeof Hand }[] = [
  { id: 'SCHEDULED', title: 'Every day at a set time', hint: 'Sent by e-mail (and push) automatically at the time you choose', icon: CalendarClock },
  { id: 'ON_LOGIN', title: 'Every time I sign in', hint: 'A fresh digest in the notification bell after each login (no e-mail)', icon: LogIn },
  { id: 'MANUAL', title: 'Only when I ask', hint: 'Nothing automatic. Use the button below or “Run Daily Digest” in the bell: it is sent by e-mail', icon: Hand },
];

/**
 * Daily-digest delivery settings: pick a mode (cards), set the time with a friendly picker,
 * and send a digest right away at any moment. Changes save by themselves.
 */
export function DigestSettings({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const toast = useToast();
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [time, setTime] = useState({ h: profile.digestHour, m: profile.digestMinute });
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [sending, setSending] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const savedTimer = useRef<number | undefined>(undefined);

  // Follow the profile when it changes elsewhere (e.g. after a reload).
  useEffect(() => {
    setTime({ h: profile.digestHour, m: profile.digestMinute });
  }, [profile.digestHour, profile.digestMinute]);

  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(savedTimer.current); }, []);

  const save = useCallback(
    async (patch: { digestMode?: DigestMode; digestHour?: number; digestMinute?: number }) => {
      setState('saving');
      try {
        onChange(await api.updateProfile({ timezone: browserTz, ...patch }));
        setState('saved');
        window.clearTimeout(savedTimer.current);
        savedTimer.current = window.setTimeout(() => setState('idle'), 2200);
      } catch (e) {
        setState('idle');
        toast.error(errorMessage(e));
      }
    },
    [browserTz, onChange, toast],
  );

  /** Time edits save a moment after the last click, so spinning the digits does not flood the server. */
  const pickTime = (h: number, m: number) => {
    setTime({ h, m });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save({ digestMode: 'SCHEDULED', digestHour: h, digestMinute: m }), 700);
  };

  const sendNow = async () => {
    setSending(true);
    try {
      const r = await api.digest();
      toast.success(r.delivered ? `Digest sent (${r.articles.length} stories): check the notification bell` : 'No stories available for a digest right now');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-3 space-y-2" role="radiogroup" aria-label="When should the digest arrive?">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">When should it arrive?</p>
        <span className="flex h-4 items-center gap-1 text-xs text-emerald-700" aria-live="polite">
          {state === 'saving' && <><Loader2 size={12} className="animate-spin text-stone-400" /> <span className="text-stone-500">Saving…</span></>}
          {state === 'saved' && <><Check size={12} /> Saved</>}
        </span>
      </div>

      {MODES.map(({ id, title, hint, icon: Icon }) => {
        const active = profile.digestMode === id;
        return (
          <div key={id} className={cx('overflow-hidden rounded-xl border transition', active ? 'border-brand-500 bg-brand-50/40 shadow-sm' : 'border-stone-200 bg-white hover:border-stone-300')}>
            <button type="button" role="radio" aria-checked={active} onClick={() => !active && void save({ digestMode: id })} className="flex w-full items-center gap-3 p-3 text-left">
              <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition', active ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-500')}><Icon size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className={cx('block text-sm', active ? 'font-bold text-stone-900' : 'font-semibold text-stone-700')}>{title}</span>
                <span className="block text-xs text-stone-500">{hint}</span>
              </span>
              <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300')}>{active && <Check size={12} strokeWidth={3} />}</span>
            </button>
            {id === 'SCHEDULED' && active && (
              <div className="border-t border-brand-100 bg-white/70 px-3 pb-3 pt-2">
                <TimePicker hour={time.h} minute={time.m} onChange={pickTime} />
                <p className="mt-2 text-center text-xs text-stone-500">
                  Time zone: <b className="text-stone-700">{profile.timezone}</b> <span className="text-stone-400">(from your browser)</span>
                </p>
              </div>
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-xs text-stone-500">{profile.lastDigestAt ? <>Last automatic digest: {timeAgo(profile.lastDigestAt)}</> : 'No automatic digest sent yet'}</p>
        <button type="button" className="btn btn-outline !py-1.5" onClick={() => void sendNow()} disabled={sending}>
          <Send size={14} /> {sending ? 'Sending…' : 'Send me a digest now'}
        </button>
      </div>
    </div>
  );
}

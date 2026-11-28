import { useEffect, useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, Moon, Sun, Sunrise, Sunset, Timer, type LucideIcon } from 'lucide-react';
import { cx } from '../utils';

const pad = (n: number): string => String(n).padStart(2, '0');
const wrap = (n: number, size: number): number => ((n % size) + size) % size;

/** One two-digit column: ▲ / big editable digits / ▼. Arrow keys, clicks and typing all work. */
function Spinner({ value, size, label, disabled, onChange }: { value: number; size: number; label: string; disabled?: boolean; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string) => {
    const n = Number(raw);
    if (raw !== '' && Number.isInteger(n)) onChange(Math.min(size - 1, Math.max(0, n)));
    setDraft(null);
  };
  const step = (d: number) => onChange(wrap(value + d, size));
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter') commit(draft ?? pad(value));
  };
  const arrow = 'flex h-7 w-full items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-800 active:scale-95 disabled:pointer-events-none disabled:opacity-40';
  return (
    <div className="flex w-[4.5rem] flex-col items-center">
      <button type="button" className={arrow} onClick={() => step(1)} disabled={disabled} aria-label={`Increase ${label}`}><ChevronUp size={18} /></button>
      <input
        className="h-14 w-full rounded-xl border border-stone-200 bg-stone-50 text-center font-serif text-4xl font-black tabular-nums text-stone-900 outline-none transition focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50"
        inputMode="numeric"
        maxLength={2}
        value={draft ?? pad(value)}
        disabled={disabled}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 2))}
        onBlur={() => draft !== null && commit(draft)}
        onKeyDown={onKey}
      />
      <button type="button" className={arrow} onClick={() => step(-1)} disabled={disabled} aria-label={`Decrease ${label}`}><ChevronDown size={18} /></button>
    </div>
  );
}

const PRESETS: { label: string; h: number; m: number; icon: LucideIcon }[] = [
  { label: 'Morning', h: 7, m: 0, icon: Sunrise },
  { label: 'Noon', h: 12, m: 0, icon: Sun },
  { label: 'Evening', h: 18, m: 0, icon: Sunset },
  { label: 'Night', h: 22, m: 0, icon: Moon },
];

/**
 * Friendly time-of-day picker: big hour / minute spinners, minute shortcuts, quick presets
 * and an "In 2 min" button that is handy for demonstrations.
 */
export function TimePicker({ hour, minute, disabled, onChange }: { hour: number; minute: number; disabled?: boolean; onChange: (hour: number, minute: number) => void }) {
  // A tick every few seconds keeps the "In 2 min" preview current.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(t);
  }, []);
  const soon = new Date(now.getTime() + 2 * 60_000);
  const chip = (active: boolean) =>
    cx(
      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition disabled:pointer-events-none disabled:opacity-40',
      active ? 'border-brand-600 bg-brand-600 text-white shadow-sm' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400 hover:bg-stone-50',
    );

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-center gap-1">
        <Spinner value={hour} size={24} label="Hour" disabled={disabled} onChange={(h) => onChange(h, minute)} />
        <span className="mt-[2.1rem] select-none font-serif text-4xl font-black text-stone-300" aria-hidden>:</span>
        <Spinner value={minute} size={60} label="Minute" disabled={disabled} onChange={(m) => onChange(hour, m)} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label="Minute shortcuts">
        {[0, 15, 30, 45].map((m) => (
          <button key={m} type="button" disabled={disabled} className={chip(minute === m)} onClick={() => onChange(hour, m)}>:{pad(m)}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label="Quick times">
        {PRESETS.map(({ label, h, m, icon: Icon }) => (
          <button key={label} type="button" disabled={disabled} className={chip(hour === h && minute === m)} onClick={() => onChange(h, m)}>
            <Icon size={13} /> {label} <span className="font-normal opacity-80">{pad(h)}:{pad(m)}</span>
          </button>
        ))}
        <button type="button" disabled={disabled} className={chip(false)} onClick={() => onChange(soon.getHours(), soon.getMinutes())} title="Set the time to two minutes from now">
          <Timer size={13} /> In 2 min <span className="font-normal opacity-80">{pad(soon.getHours())}:{pad(soon.getMinutes())}</span>
        </button>
      </div>
    </div>
  );
}

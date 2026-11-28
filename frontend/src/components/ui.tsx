import { useEffect, type ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';
import { cx, initials } from '../utils';

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-stone-500" role="status">
      <Loader2 className="animate-spin" size={18} /> <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card px-6 py-10 text-center">
      <p className="font-serif text-lg font-semibold">{title}</p>
      {hint && <p className="mt-1 text-sm text-stone-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
      {message}
    </p>
  );
}

const BADGE: Record<string, string> = {
  red: 'bg-red-600 text-white',
  amber: 'bg-amber-100 text-amber-900 border border-amber-300',
  stone: 'bg-stone-100 text-stone-700 border border-stone-200',
  green: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  blue: 'bg-sky-100 text-sky-800 border border-sky-200',
  purple: 'bg-violet-100 text-violet-800 border border-violet-200',
};

export function Badge({ tone = 'stone', children, className }: { tone?: keyof typeof BADGE; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide', BADGE[tone], className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    ACTIVE: 'green', SUCCESS: 'green', PUBLISHED: 'green', RESOLVED: 'green',
    EXPIRED: 'amber', PENDING: 'amber', DRAFT: 'amber',
    CANCELLED: 'stone', ARCHIVED: 'stone', DISMISSED: 'stone', NONE: 'stone',
    FAILED: 'red',
  };
  return <Badge tone={tone[status] ?? 'stone'}>{status}</Badge>;
}

export function Avatar({ name, url, size = 32 }: { name: string; url?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  return url ? (
    <img src={url} alt={name} style={style} className="shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
  ) : (
    <span style={style} className="inline-flex shrink-0 items-center justify-center rounded-full bg-stone-800 font-semibold text-white">
      {initials(name) || '?'}
    </span>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-16" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx('w-full rounded-xl bg-white shadow-2xl', wide ? 'max-w-2xl' : 'max-w-md')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3">
          <h2 className="font-serif text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-stone-500 hover:bg-stone-100">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; icon?: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-stone-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold',
            value === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800',
          )}
        >
          {t.icon}
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-stone-100 px-1.5 text-xs text-stone-600">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={cx('flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm', disabled && 'opacity-50')}>
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-stone-300')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

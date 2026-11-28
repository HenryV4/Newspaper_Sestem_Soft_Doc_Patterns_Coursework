import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { useToast } from '../context/Toast';
import { cx } from '../utils';
import { ErrorNote } from './ui';

/** 0-4: length, letter case, digits and symbols each add a point (a hint, not a rule: the server only needs 8 characters). */
function strength(p: string): number {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}
const LEVELS = [
  { label: 'Too short', bar: 'bg-red-500', text: 'text-red-600' },
  { label: 'Weak', bar: 'bg-red-500', text: 'text-red-600' },
  { label: 'Okay', bar: 'bg-amber-500', text: 'text-amber-600' },
  { label: 'Good', bar: 'bg-lime-500', text: 'text-lime-700' },
  { label: 'Strong', bar: 'bg-emerald-500', text: 'text-emerald-700' },
];

export function PasswordForm() {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const level = next.length < 8 ? (next ? 0 : -1) : strength(next);
  const mismatch = again.length > 0 && again !== next;
  const ready = current.length > 0 && next.length >= 8 && next === again && next !== current;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== again) return setError('The new passwords do not match');
    setBusy(true);
    try {
      await api.changePassword(current, next);
      toast.success('Password changed. Use the new one next time you sign in');
      setCurrent('');
      setNext('');
      setAgain('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="card space-y-3 p-5" aria-label="Change password">
      <div className="flex items-center gap-2">
        <KeyRound size={18} className="text-stone-500" />
        <h2 className="font-serif text-lg font-bold">Change password</h2>
        <button type="button" onClick={() => setShow(!show)} className="ml-auto flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-800" aria-pressed={show}>
          {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? 'Hide' : 'Show'}
        </button>
      </div>

      <label className="block">
        <span className="label">Current password</span>
        <input className="input" type={show ? 'text' : 'password'} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </label>

      <label className="block">
        <span className="label">New password <span className="font-normal text-stone-400">(at least 8 characters)</span></span>
        <input className="input" type={show ? 'text' : 'password'} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
        {level >= 0 && (
          <span className="mt-1.5 flex items-center gap-2" aria-live="polite">
            <span className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= level ? LEVELS[level]!.bar : 'bg-stone-200')} />)}
            </span>
            <span className={cx('w-16 text-right text-xs font-semibold', LEVELS[level]!.text)}>{LEVELS[level]!.label}</span>
          </span>
        )}
      </label>

      <label className="block">
        <span className="label">Repeat new password</span>
        <input className={cx('input', mismatch && 'border-red-400')} type={show ? 'text' : 'password'} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
        {mismatch && <span className="mt-1 block text-xs text-red-600">The passwords do not match yet.</span>}
      </label>

      <ErrorNote message={error} />
      <button className="btn btn-primary" disabled={busy || !ready}>
        <ShieldCheck size={15} /> {busy ? 'Changing…' : 'Change password'}
      </button>
    </form>
  );
}

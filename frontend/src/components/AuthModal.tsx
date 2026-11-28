import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import type { DemoAccount } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { cx } from '../utils';
import { Badge, ErrorNote, Field, Modal } from './ui';

const tierText = (a: DemoAccount): string =>
  a.subscriptionState === 'NONE' ? 'Free tier (no subscription)' : `${a.planName} · ${a.subscriptionState}`;

const labelTone = (a: DemoAccount) =>
  a.isBanned ? 'red' : a.role === 'ADMIN' ? 'red' : a.role === 'JOURNALIST' ? 'blue' : a.canAccessPremium ? 'amber' : 'stone';

export function AuthModal() {
  const { authModal, closeAuth, openAuth, login, register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [presets, setPresets] = useState<DemoAccount[]>([]);
  const passwordRef = useRef<HTMLInputElement>(null);

  const open = authModal === 'login';
  useEffect(() => {
    if (!open) return;
    // Presets come from the API so they always match the credentials and tiers stored in the database.
    api.demoAccounts().then(setPresets).catch(() => setPresets([]));
  }, [open]);

  if (!authModal) return null;
  const isLogin = authModal === 'login';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isLogin) await login(email, password);
      else await register(email, password, fullName);
      setPassword('');
      closeAuth();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={isLogin ? 'Sign in' : 'Create your account'} onClose={closeAuth} wide={isLogin && presets.length > 0}>
      <form onSubmit={submit} className="space-y-3">
        {!isLogin && (
          <Field label="Full name">
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoFocus />
          </Field>
        )}
        <Field label="Email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={isLogin} autoComplete="email" />
        </Field>
        <Field label={isLogin ? 'Password' : 'Password (min. 8 characters)'}>
          <input ref={passwordRef} className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={isLogin ? 1 : 8} autoComplete={isLogin ? 'current-password' : 'new-password'} />
        </Field>
        <ErrorNote message={error} />
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Please wait…' : isLogin ? 'Sign in' : 'Sign up'}
        </button>
      </form>

      <div className="mt-3 flex items-center justify-between text-sm text-stone-600">
        <span>
          {isLogin ? 'New here?' : 'Already registered?'}{' '}
          <button className="font-semibold text-brand-600 hover:underline" onClick={() => { setError(null); openAuth(isLogin ? 'register' : 'login'); }}>
            {isLogin ? 'Create an account' : 'Sign in'}
          </button>
        </span>
        <button className="btn btn-outline !py-1" onClick={closeAuth}>Continue as Guest</button>
      </div>

      {isLogin && presets.length > 0 && (
        <div className="mt-4 rounded-lg bg-stone-50 p-3">
          <p className="mb-2 text-xs font-semibold text-stone-500">Test accounts — click to fill (password for all: {presets.find((p) => p.password)?.password ?? '—'})</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {presets.map((p) => (
              <button
                key={p.email}
                type="button"
                onClick={() => {
                  setEmail(p.email);
                  setPassword(p.password);
                  setError(null);
                  // Own account: the password is not in the list, so jump to the password field.
                  if (!p.password) window.setTimeout(() => passwordRef.current?.focus(), 0);
                }}
                className={cx('rounded-lg border bg-white px-3 py-2 text-left text-xs hover:border-brand-500 hover:bg-brand-50', email === p.email ? 'border-brand-600 ring-1 ring-brand-600' : 'border-stone-200')}
              >
                <span className="mb-0.5 flex items-center justify-between gap-2">
                  <b className="truncate text-sm text-stone-900">{p.fullName}</b>
                  <Badge tone={labelTone(p)}>{p.label}</Badge>
                </span>
                <span className="block text-stone-600">{p.role} · {tierText(p)}</span>
                {p.isOwn && <span className="block text-[11px] font-semibold text-brand-700">Your own account: click, then type your password</span>}
                <span className="block truncate font-mono text-[11px] text-stone-400">{p.email}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

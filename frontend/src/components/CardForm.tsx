import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { errorMessage } from '../api/client';
import type { CardInput } from '../api/types';
import { ErrorNote, Field, Modal } from './ui';

interface Props {
  title: string;
  summary: string;
  submitLabel: string;
  onSubmit: (card: CardInput) => Promise<void>;
  onClose: () => void;
}

/** Credit-card checkout used for subscriptions and journalist payouts (simulated gateway). */
export function CardFormModal({ title, summary, submitLabel, onSubmit, onClose }: Props) {
  const [holder, setHolder] = useState('');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const m = /^(\d{1,2})\s*\/\s*(\d{2,4})$/.exec(expiry.trim());
    if (!m) {
      setError('Enter the expiry date as MM/YY');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        cardHolder: holder,
        cardNumber: number,
        expiryMonth: Number(m[1]),
        expiryYear: Number(m[2]) < 100 ? 2000 + Number(m[2]) : Number(m[2]),
        cvv,
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const formatNumber = (v: string) => v.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim();

  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-700">{summary}</p>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Card holder">
          <input className="input" value={holder} onChange={(e) => setHolder(e.target.value)} required autoComplete="cc-name" autoFocus />
        </Field>
        <Field label="Card number">
          <input className="input font-mono" inputMode="numeric" value={number} onChange={(e) => setNumber(formatNumber(e.target.value))} placeholder="4242 4242 4242 4242" required autoComplete="cc-number" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Expiry (MM/YY)">
            <input className="input font-mono" value={expiry} onChange={(e) => setExpiry(e.target.value.slice(0, 7))} placeholder="12/30" required autoComplete="cc-exp" />
          </Field>
          <Field label="CVV">
            <input className="input font-mono" inputMode="numeric" value={cvv} onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="123" required autoComplete="cc-csc" />
          </Field>
        </div>
        <ErrorNote message={error} />
        <button className="btn btn-primary w-full" disabled={busy}>
          <Lock size={14} /> {busy ? 'Processing…' : submitLabel}
        </button>
        <p className="text-center text-xs text-stone-500">
          Simulated gateway — use <span className="font-mono">4242 4242 4242 4242</span> to succeed or <span className="font-mono">4000 0000 0000 0002</span> to be declined.
        </p>
      </form>
    </Modal>
  );
}

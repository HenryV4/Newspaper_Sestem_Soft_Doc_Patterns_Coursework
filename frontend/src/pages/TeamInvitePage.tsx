import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Mail, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { InvitationView } from '../api/types';
import { EmptyState, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { cx, formatDate } from '../utils';

/** Opened from the "Accept / Decline" links in the invitation e-mail (only for the invited address). */
export function TeamInvitePage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const preferred = params.get('action');
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout, setSubscription } = useAuth();
  const [inv, setInv] = useState<InvitationView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInv(null);
    setError(null);
    api.invitation(token).then(setInv).catch((e) => setError(errorMessage(e)));
  }, [token, user?.id]);

  const answer = async (accept: boolean) => {
    if (!inv) return;
    if (accept && inv.replacesPlan && !confirm(`Joining this team replaces your current plan (${inv.replacesPlan}). Continue?`)) return;
    setBusy(true);
    try {
      if (accept) {
        setSubscription(await api.acceptInvitation(token));
        toast.success(`You joined ${inv.ownerName}'s team`);
        navigate('/profile?tab=billing');
      } else {
        await api.declineInvitation(token);
        toast.success('Invitation declined');
        navigate('/');
      }
    } catch (e) {
      toast.error(errorMessage(e));
      api.invitation(token).then(setInv).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-lg">
        <EmptyState
          title="This invitation cannot be opened"
          hint={error}
          action={
            <div className="flex justify-center gap-2">
              <button className="btn btn-outline" onClick={logout}>Sign in with another account</button>
              <Link to="/" className="btn btn-outline">Back to the news</Link>
            </div>
          }
        />
      </div>
    );
  }
  if (!inv) return <Spinner />;

  const open = inv.status === 'PENDING';
  return (
    <div className="mx-auto max-w-lg">
      <div className="card space-y-4 p-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-100 text-sky-700"><Users size={28} /></span>
        <h1 className="font-serif text-2xl font-black">{inv.ownerName} invited you to join their team</h1>
        <p className="text-stone-600">
          <b>{inv.planName}</b>: full premium articles and ad-free reading for as long as the team subscription is active.
          <br />The invitation was sent to <b>{inv.inviteeEmail}</b>.
        </p>
        {inv.replacesPlan && <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">Joining replaces your current <b>{inv.replacesPlan}</b> plan.</p>}
        {open ? (
          <>
            <p className="text-xs text-stone-500">Valid until {formatDate(inv.expiresAt)}</p>
            <div className="flex justify-center gap-3">
              <button className={cx('btn', preferred === 'decline' ? 'btn-outline' : 'btn-primary')} disabled={busy} onClick={() => void answer(true)}><Mail size={14} /> Accept invitation</button>
              <button className={cx('btn', preferred === 'decline' ? 'btn-danger' : 'btn-outline')} disabled={busy} onClick={() => void answer(false)}>Decline</button>
            </div>
          </>
        ) : (
          <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
            {inv.status === 'EXPIRED' ? 'This invitation has expired. Ask the team owner to send a new one.' : `This invitation was already ${inv.status.toLowerCase()}.`}
          </p>
        )}
      </div>
    </div>
  );
}

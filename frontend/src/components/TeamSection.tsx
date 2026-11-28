import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Mail, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { InvitationView, TeamOverview } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { formatDate } from '../utils';
import { Badge, ErrorNote, Field, Modal } from './ui';

/**
 * Corporate Team panel of the Billing tab:
 *  - invitations addressed to the reader (accept / decline),
 *  - the reader's membership in someone else's team,
 *  - for the team OWNER only: members, open invitations and the "Add team member" button.
 */
export function TeamSection({ onSubscriptionChanged }: { onSubscriptionChanged?: () => void }) {
  const toast = useToast();
  const { setSubscription } = useAuth();
  const [team, setTeam] = useState<TeamOverview | null>(null);
  const [invites, setInvites] = useState<InvitationView[]>([]);
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, i] = await Promise.all([api.team(), api.myInvitations()]);
      setTeam(t);
      setInvites(i);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const sendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.inviteMember(email);
      toast.success(`Invitation sent to ${email.trim().toLowerCase()}`);
      setEmail('');
      setAdding(false);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const answer = async (inv: InvitationView, accept: boolean) => {
    if (accept && inv.replacesPlan && !confirm(`Joining this team replaces your current plan (${inv.replacesPlan}). Continue?`)) return;
    setBusy(true);
    try {
      if (accept) {
        setSubscription(await api.acceptInvitation(inv.token));
        toast.success(`You joined ${inv.ownerName}'s team`);
        onSubscriptionChanged?.();
      } else {
        await api.declineInvitation(inv.token);
        toast.success('Invitation declined');
      }
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!team) return null;
  const owner = team.owner;
  if (!owner && !team.membership && !invites.length) return null;
  const used = owner ? owner.members.length + owner.invitations.length : 0;
  const full = !!owner && used >= owner.seatLimit;

  return (
    <div className="space-y-4">
      {invites.map((inv) => (
        <section key={inv.token} className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-300 bg-sky-50 p-4" aria-label="Team invitation">
          <span className="rounded-full bg-sky-600 p-2 text-white"><Mail size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg font-bold text-sky-900">{inv.ownerName} invited you to their team</p>
            <p className="text-sm text-sky-800">
              {inv.planName}: full premium access and ad-free reading while the team subscription lasts. Valid until {formatDate(inv.expiresAt)}.
              {inv.replacesPlan && <> Joining replaces your current <b>{inv.replacesPlan}</b> plan.</>}
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy} onClick={() => void answer(inv, true)}>Accept</button>
            <button className="btn btn-outline" disabled={busy} onClick={() => void answer(inv, false)}>Decline</button>
          </div>
        </section>
      ))}

      {team.membership && (
        <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Team membership">
          <Users className="text-sky-600" size={26} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">You are a member of {team.membership.ownerName}&apos;s team</p>
            <p className="text-sm text-stone-600">{team.membership.planName} access until {formatDate(team.membership.endDate)}. It ends earlier if the owner&apos;s subscription ends or they remove you.</p>
          </div>
        </section>
      )}

      {owner && (
        <section className="card p-5" aria-label="Your team">
          <div className="flex flex-wrap items-center gap-3">
            <Users className="text-brand-600" size={26} />
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-xl font-bold">Your team</h2>
              <p className="text-sm text-stone-600">
                {owner.members.length} member{owner.members.length === 1 ? '' : 's'}
                {owner.invitations.length > 0 && <>, {owner.invitations.length} invitation{owner.invitations.length === 1 ? '' : 's'} pending</>}
                {' · '}<b>{used}</b> of {owner.seatLimit} places used · {owner.planName} until {formatDate(owner.endDate)}
              </p>
            </div>
            {full && <Badge tone="amber">Team is full</Badge>}
            <button className="btn btn-primary" onClick={() => { setAdding(true); setError(null); }}>
              <UserPlus size={14} /> Add team member
            </button>
          </div>

          {(owner.members.length > 0 || owner.invitations.length > 0) && (
            <ul className="mt-4 divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
              {owner.members.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1"><p className="font-semibold">{m.fullName}</p><p className="text-xs text-stone-500">{m.email} · joined {formatDate(m.joinedAt)}</p></div>
                  <Badge tone="green">Member</Badge>
                  <button className="btn btn-outline !py-1" disabled={busy} onClick={() => confirm(`Remove ${m.fullName} from your team? Their team access ends immediately.`) && void run(() => api.removeMember(m.userId), `${m.fullName} was removed`)}><UserMinus size={14} /> Remove</button>
                </li>
              ))}
              {owner.invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1"><p className="font-semibold">{i.email}</p><p className="text-xs text-stone-500">Invited {formatDate(i.createdAt)} · open until {formatDate(i.expiresAt)}</p></div>
                  <Badge tone="amber">Invitation pending</Badge>
                  <button className="p-1 text-stone-400 hover:text-red-600" disabled={busy} aria-label={`Cancel invitation for ${i.email}`} onClick={() => void run(() => api.cancelInvitation(i.id), 'Invitation cancelled')}><X size={16} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {adding && (
        <Modal title="Add team member" onClose={() => setAdding(false)}>
          <form className="space-y-3" onSubmit={(e) => void sendInvite(e)}>
            <p className="text-sm text-stone-600">We e-mail an invitation with <b>Accept</b> and <b>Decline</b> links. The person signs in (or registers) with that address to answer. Join requests are limited to {owner?.seatLimit} places.</p>
            <Field label="E-mail address"><input className="input" type="email" required autoFocus maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@company.com" /></Field>
            <ErrorNote message={error} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setAdding(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={busy || !email.trim()}><Mail size={14} /> Send invitation</button>
            </div>
          </form>
        </Modal>
      )}
      {!owner && !team.membership && invites.length > 0 && (
        <p className="text-xs text-stone-500">Want a team of your own? Choose the <Link to="/profile?tab=billing" className="font-semibold text-brand-600 hover:underline">Corporate Team</Link> plan below.</p>
      )}
    </div>
  );
}

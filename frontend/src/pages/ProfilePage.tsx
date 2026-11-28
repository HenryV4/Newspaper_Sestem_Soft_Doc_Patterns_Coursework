import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeCheck, Bookmark, Check, Clock, CreditCard, Crown, GraduationCap, History, Percent, ThumbsUp, Upload, User as UserIcon } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { CategoryNode, Library, Plan, Profile, SubscriptionOffers } from '../api/types';
import { ArticleCard } from '../components/ArticleCard';
import { CardFormModal } from '../components/CardForm';
import { DigestSettings } from '../components/DigestSettings';
import { PasswordForm } from '../components/PasswordForm';
import { TeamSection } from '../components/TeamSection';
import { Avatar, Badge, EmptyState, ErrorNote, Field, Spinner, StatusBadge, Tabs, Toggle } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { cx, flattenTree, formatDate, money } from '../utils';

type Tab = 'bookmarks' | 'liked' | 'history' | 'profile' | 'billing';

function ArticleList({ items, empty }: { items: Library['bookmarks']; empty: string }) {
  if (!items.length) return <EmptyState title={empty} hint="Browse the feed and your reactions will show up here." />;
  return <div className="grid gap-4 md:grid-cols-2">{items.map((a) => <ArticleCard key={a.id} article={a} />)}</div>;
}

function ProfileTab({ profile, tree, onChange }: { profile: Profile; tree: CategoryNode[]; onChange: (p: Profile) => void }) {
  const { refresh } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(profile.user.fullName);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile.user.avatarUrl ?? '');
  const [cats, setCats] = useState<number[]>(profile.preferredCategoryIds);
  const [error, setError] = useState<string | null>(null);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onChange(await api.updateProfile({ fullName, bio: bio || null, avatarUrl: avatarUrl || null }));
      await refresh();
      toast.success('Profile saved');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  // The digest hour is read in the reader's own time zone, so keep it in sync with the browser.
  useEffect(() => {
    if (profile.timezone !== browserTz) void api.updateProfile({ timezone: browserTz }).then(onChange).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.timezone, browserTz]);

  const toggleChannel = async (key: 'isEmailSubscribed' | 'isPushEnabled' | 'isDailyDigestEnabled', v: boolean) => {
    try {
      onChange(await api.updateProfile({ [key]: v }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const savePrefs = async () => {
    try {
      onChange(await api.updatePreferences(cats));
      toast.success('Favourite categories saved — your “For You” feed is updated');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const requestVerification = async () => {
    try {
      const r = await api.requestJournalist();
      toast.success(r.message);
      onChange({ ...profile, journalistRequestPending: true });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={saveProfile} className="card space-y-3 p-5">
        <h2 className="font-serif text-lg font-bold">Personal details</h2>
        <div className="flex items-center gap-3">
          <Avatar name={fullName || 'U'} url={avatarUrl || null} size={56} />
          <div className="text-sm text-stone-500">{profile.user.email}</div>
        </div>
        <Field label="Full name"><input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></Field>
        <Field label="Bio"><textarea className="input min-h-20" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={1000} /></Field>
        <Field label="Avatar URL"><input className="input" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" /></Field>
        <ErrorNote message={error} />
        <button className="btn btn-primary">Save profile</button>
      </form>

      <div className="space-y-6">
        <div className="card p-5">
          <h2 className="mb-1 font-serif text-lg font-bold">Notifications</h2>
          <div className="divide-y divide-stone-100">
            <Toggle label="Email notifications" checked={profile.isEmailSubscribed} onChange={(v) => void toggleChannel('isEmailSubscribed', v)} />
            <Toggle label="Push notifications" checked={profile.isPushEnabled} onChange={(v) => void toggleChannel('isPushEnabled', v)} />
            <Toggle label="Daily digest" checked={profile.isDailyDigestEnabled} onChange={(v) => void toggleChannel('isDailyDigestEnabled', v)} />
          </div>
          {profile.isDailyDigestEnabled && <DigestSettings profile={profile} onChange={onChange} />}
        </div>

        <PasswordForm />

        <div className="card p-5">
          <h2 className="mb-1 font-serif text-lg font-bold">Favourite categories</h2>
          <p className="mb-3 text-xs text-stone-500">These drive your personalised “For You” feed.</p>
          <div className="max-h-64 space-y-0.5 overflow-y-auto rounded-lg border border-stone-200 p-2">
            {flattenTree(tree).map(({ node, depth }) => (
              <label key={node.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-stone-50" style={{ paddingLeft: 8 + depth * 18 }}>
                <input type="checkbox" checked={cats.includes(node.id)} onChange={(e) => setCats(e.target.checked ? [...cats, node.id] : cats.filter((c) => c !== node.id))} />
                {node.name}
              </label>
            ))}
          </div>
          <button className="btn btn-primary mt-3" onClick={() => void savePrefs()}>Save categories</button>
        </div>

        {profile.user.role === 'READER' && (
          <div className="card p-5">
            <h2 className="mb-1 flex items-center gap-2 font-serif text-lg font-bold"><BadgeCheck size={18} /> Become a journalist</h2>
            <p className="mb-3 text-sm text-stone-600">Apply for verification and an administrator will review your request.</p>
            {profile.journalistRequestPending ? <Badge tone="amber">Verification pending</Badge> : <button className="btn btn-outline" onClick={() => void requestVerification()}>Apply for Journalist Verification</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function BillingTab({ profile }: { profile: Profile }) {
  const { subscription, setSubscription } = useAuth();
  const toast = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [buying, setBuying] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [offers, setOffers] = useState<SubscriptionOffers | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadOffers = useCallback(() => {
    api.offers().then(setOffers).catch((e) => toast.error(errorMessage(e)));
  }, [toast]);

  useEffect(() => {
    api.plans().then(setPlans).catch((e) => toast.error(errorMessage(e)));
    loadOffers();
  }, [toast, loadOffers]);

  const discount = offers?.expiredDiscount ?? null;
  const student = offers?.student ?? null;
  /** Price after the win-back discount (the server applies the same rule at checkout). */
  const priceOf = (p: Plan): number => (discount && p.price > 0 ? Math.round(p.price * (100 - discount.percent)) / 100 : p.price);

  const uploadStudentDoc = async (file: File | undefined) => {
    if (!file) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return toast.error('Please choose a PDF, JPEG or PNG file');
    if (file.size > 5 * 1024 * 1024) return toast.error('The document is larger than 5 MB');
    setUploading(true);
    try {
      await api.uploadStudentDocument(file);
      toast.success('Document sent — an administrator will review it');
      loadOffers();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const sub = subscription ?? profile.subscription;
  const currentPlanId = sub.state === 'ACTIVE' ? sub.planId : null;

  const choose = async (plan: Plan) => {
    if (plan.price > 0) return setBuying(plan);
    try {
      setSubscription(await api.checkout(plan.id));
      loadOffers();
      toast.success(`${plan.name} activated`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const act = async (fn: () => Promise<typeof sub>, ok: string) => {
    setBusy(true);
    try {
      setSubscription(await fn());
      loadOffers();
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-center gap-4 p-5" aria-label="Current subscription">
        <Crown className="text-amber-500" size={32} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Current plan</p>
          <p className="flex flex-wrap items-center gap-2 font-serif text-2xl font-bold">{sub.planName} <StatusBadge status={sub.state} /></p>
          <p className="text-sm text-stone-600">
            {sub.startDate ? <>Valid {formatDate(sub.startDate)} → <b>{formatDate(sub.endDate)}</b></> : 'No paid subscription yet.'}
          </p>
          <p className="mt-1 flex gap-2 text-xs">
            <Badge tone={sub.canAccessPremium ? 'green' : 'stone'}>{sub.canAccessPremium ? 'Premium access' : 'No premium access'}</Badge>
            <Badge tone={sub.canDisableAds ? 'green' : 'stone'}>{sub.canDisableAds ? 'Ad-free' : 'Ads shown'}</Badge>
          </p>
        </div>
        {sub.state === 'ACTIVE' && (
          <div className="flex gap-2">
            <button className="btn btn-danger" disabled={busy} onClick={() => confirm('Cancel your subscription? Access ends immediately.') && void act(api.cancelSubscription, 'Subscription cancelled (CancelledState)')}>Cancel subscription</button>
            <button className="btn btn-outline" disabled={busy} onClick={() => void act(api.simulateExpire, 'Subscription expired (ExpiredState)')}><Clock size={14} /> Simulate expiration</button>
          </div>
        )}
      </section>

      <TeamSection onSubscriptionChanged={loadOffers} />

      {discount && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4" aria-label="Welcome back offer">
          <span className="rounded-full bg-emerald-600 p-2 text-white"><Percent size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg font-bold text-emerald-900">Welcome back! {discount.percent}% off any paid plan</p>
            <p className="text-sm text-emerald-800">Your subscription has expired. Renew until <b>{formatDate(discount.validUntil)}</b> and the discount is applied automatically at checkout.</p>
          </div>
        </section>
      )}

      <section aria-label="Plans">
        <h2 className="mb-3 font-serif text-xl font-bold">Choose a plan</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => {
            const current = currentPlanId === p.id;
            return (
              <div key={p.id} className={cx('card flex flex-col p-5', current && 'ring-2 ring-brand-600')}>
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-lg font-bold">{p.name}</h3>
                  <Badge tone={p.planType === 'FREE' ? 'stone' : 'amber'}>{p.planType}</Badge>
                </div>
                <p className="mt-2 font-serif text-3xl font-black">
                  {p.price === 0 ? 'Free' : money(priceOf(p))}
                  {priceOf(p) < p.price && <span className="ml-2 align-middle text-base font-semibold text-stone-400 line-through">{money(p.price)}</span>}
                  <span className="text-sm font-normal text-stone-500">{p.price > 0 && ` / ${p.durationDays >= 365 ? 'year' : `${p.durationDays} days`}`}</span>
                </p>
                <ul className="my-4 flex-1 space-y-1.5 text-sm">
                  <li className="flex gap-2"><Check size={15} className="mt-0.5 text-emerald-600" /> Unlimited public articles</li>
                  <li className={cx('flex gap-2', !p.canAccessPremium && 'text-stone-400 line-through')}><Check size={15} className="mt-0.5 text-emerald-600" /> Full premium articles</li>
                  <li className={cx('flex gap-2', !p.canDisableAds && 'text-stone-400 line-through')}><Check size={15} className="mt-0.5 text-emerald-600" /> Ad-free reading</li>
                  {p.maxSeats > 1 && <li className="flex gap-2"><Check size={15} className="mt-0.5 text-emerald-600" /> Up to {p.maxSeats} team seats</li>}
                </ul>
                {p.planType === 'STUDENT' && student && student.status !== 'APPROVED' ? (
                  <div className="space-y-2 rounded-lg bg-stone-50 p-3 text-sm" aria-label="Student verification">
                    <p className="flex items-center gap-1.5 font-semibold"><GraduationCap size={15} /> Student verification required</p>
                    {student.status === 'PENDING' ? (
                      <>
                        <p className="text-stone-600">Your document{student.documentName ? ` “${student.documentName}”` : ''} is waiting for review. We will notify you as soon as an administrator decides.</p>
                        <button className="btn btn-outline w-full" disabled><Clock size={14} /> Waiting for review</button>
                      </>
                    ) : (
                      <>
                        {student.status === 'REJECTED' && (
                          <p className="rounded border border-red-200 bg-red-50 p-2 text-red-800">Your last document was declined{student.rejectReason ? `: ${student.rejectReason}` : '.'} Please upload a new one.</p>
                        )}
                        <p className="text-stone-600">Upload a photo or PDF of your student ID (PNG, JPEG or PDF, max 5 MB). An administrator verifies it before you can subscribe.</p>
                        <label className={cx('btn btn-primary w-full cursor-pointer', uploading && 'pointer-events-none opacity-60')}>
                          <Upload size={14} /> {uploading ? 'Uploading…' : 'Upload student document'}
                          <input type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={(e) => { void uploadStudentDoc(e.target.files?.[0]); e.target.value = ''; }} aria-label="Student document" />
                        </label>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    {p.planType === 'STUDENT' && student?.status === 'APPROVED' && (
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><BadgeCheck size={14} /> Verified student{student.validUntil ? ` · valid until ${formatDate(student.validUntil)}` : ''}</p>
                    )}
                    <button className={cx('btn', current ? 'btn-outline' : 'btn-primary')} disabled={current} onClick={() => void choose(p)}>
                      <CreditCard size={14} /> {current ? 'Current plan' : p.price === 0 ? 'Switch to Free' : 'Subscribe'}
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {buying && (
        <CardFormModal
          title={`Subscribe to ${buying.name}`}
          summary={`You will be charged ${money(priceOf(buying))}${priceOf(buying) < buying.price ? ` (${discount?.percent}% welcome-back discount, regular price ${money(buying.price)})` : ''} for ${buying.durationDays} days of access.`}
          submitLabel={`Pay ${money(priceOf(buying))}`}
          onClose={() => setBuying(null)}
          onSubmit={async (card) => {
            setSubscription(await api.checkout(buying.id, card));
            toast.success(`Payment successful — ${buying.name} is active`);
            setBuying(null);
            loadOffers();
          }}
        />
      )}
    </div>
  );
}

export function ProfilePage() {
  const { user, version } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab | null) ?? 'bookmarks';
  const [profile, setProfile] = useState<Profile | null>(null);
  const [library, setLibrary] = useState<Library | null>(null);
  const [tree, setTree] = useState<CategoryNode[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [p, l, t] = await Promise.all([api.profile(), api.library(), api.categoryTree()]);
      setProfile(p);
      setLibrary(l);
      setTree(t);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  if (error) return <ErrorNote message={error} />;
  if (!profile || !library || !user) return <Spinner />;

  return (
    <div>
      <header className="mb-6 flex items-center gap-4">
        <Avatar name={profile.user.fullName} url={profile.user.avatarUrl} size={64} />
        <div>
          <h1 className="font-serif text-3xl font-black">{profile.user.fullName}</h1>
          <p className="flex items-center gap-2 text-sm text-stone-500">{profile.user.email} <Badge tone="green">{profile.user.role}</Badge> <Badge tone="amber">{profile.subscription.planType}</Badge></p>
        </div>
      </header>
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          { id: 'bookmarks', label: 'Saved', icon: <Bookmark size={15} />, count: library.bookmarks.length },
          { id: 'liked', label: 'Liked', icon: <ThumbsUp size={15} />, count: library.liked.length },
          { id: 'history', label: 'History', icon: <History size={15} />, count: library.history.length },
          { id: 'profile', label: 'Profile & Interests', icon: <UserIcon size={15} /> },
          { id: 'billing', label: 'Subscription & Billing', icon: <CreditCard size={15} /> },
        ]}
      />
      {tab === 'bookmarks' && <ArticleList items={library.bookmarks} empty="No saved articles yet" />}
      {tab === 'liked' && <ArticleList items={library.liked} empty="You have not liked any article yet" />}
      {tab === 'history' && <ArticleList items={library.history} empty="Your reading history is empty" />}
      {tab === 'profile' && <ProfileTab profile={profile} tree={tree} onChange={setProfile} />}
      {tab === 'billing' && <BillingTab profile={profile} />}
    </div>
  );
}

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Ban, BarChart3, GraduationCap, ImagePlus, Megaphone, CheckCircle2, Eye, FileText, Flag, Layers, Plus, Receipt, ShieldCheck, Trash2, Users, Wallet } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { Ad, AdFormat, AdminComment, AdminStudentVerification, AdminReport, AdminUser, CategoryNode, PlatformStatistics, Plan, PlanType, Role, Transaction } from '../api/types';
import { Badge, ErrorNote, Field, Spinner, StatusBadge, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { assetUrl, cx, compact, flattenTree, formatDate, money } from '../utils';

type Tab = 'analytics' | 'users' | 'students' | 'moderation' | 'catalog' | 'ads' | 'transactions';

function Kpi({ icon, label, value, tone = 'text-stone-900' }: { icon: ReactNode; label: string; value: string; tone?: string }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className="rounded-lg bg-stone-100 p-2.5 text-stone-600">{icon}</span>
      <div><p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p><p className={cx('font-serif text-2xl font-black', tone)}>{value}</p></div>
    </div>
  );
}

function BarChart({ data, format }: { data: [string, number][]; format: (n: number) => string }) {
  if (!data.length) return <p className="py-8 text-center text-sm text-stone-500">No data in this period.</p>;
  const max = Math.max(...data.map(([, v]) => v), 1);
  return (
    <div className="flex h-44 items-end gap-1.5" role="img" aria-label="Bar chart">
      {data.map(([k, v]) => (
        <div key={k} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${k}: ${format(v)}`}>
          <span className="mb-0.5 hidden text-center text-[10px] font-semibold text-stone-700 group-hover:block">{format(v)}</span>
          <div className="w-full rounded-t bg-brand-500/90 transition-colors group-hover:bg-brand-700" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} />
          <span className="mt-1 truncate text-center text-[9px] text-stone-500">{k.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

function LineChart({ data }: { data: [string, number][] }) {
  if (data.length < 2) return <p className="py-8 text-center text-sm text-stone-500">Not enough data.</p>;
  const W = 600, H = 170, P = 24;
  const max = Math.max(...data.map(([, v]) => v));
  const min = Math.min(...data.map(([, v]) => v));
  const x = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - min) / Math.max(1, max - min)) * (H - 2 * P);
  const pts = data.map(([, v], i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label="Users growth chart">
      <polyline points={pts} fill="none" stroke="#b91c1c" strokeWidth="2.5" strokeLinejoin="round" />
      {data.map(([k, v], i) => (
        <g key={k}><circle cx={x(i)} cy={y(v)} r="4" fill="#b91c1c"><title>{`${k}: ${v} users`}</title></circle></g>
      ))}
      <text x={P} y={H - 4} fontSize="10" fill="#78716c">{data[0]![0]}</text>
      <text x={W - P} y={H - 4} fontSize="10" fill="#78716c" textAnchor="end">{data[data.length - 1]![0]}</text>
      <text x={P} y={12} fontSize="10" fill="#78716c">{max}</text>
    </svg>
  );
}

function AnalyticsTab() {
  const [s, setS] = useState<PlatformStatistics | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.statistics().then(setS).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <ErrorNote message={error} />;
  if (!s) return <Spinner />;
  const revenue = Object.entries(s.dailyRevenueChart);
  const growth = Object.entries(s.usersGrowthChart);
  const maxViews = Math.max(...s.topCategories.map((c) => c.views), 1);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi icon={<Wallet size={20} />} label="Total revenue" value={money(s.totalRevenue)} tone="text-emerald-700" />
        <Kpi icon={<ShieldCheck size={20} />} label="Active paid subscriptions" value={String(s.activeSubscriptions)} />
        <Kpi icon={<Users size={20} />} label="Registered users" value={String(s.totalUsers)} />
        <Kpi icon={<FileText size={20} />} label="Published articles" value={String(s.totalPublishedArticles)} />
        <Kpi icon={<Eye size={20} />} label="Total views" value={compact(s.totalViews)} />
        <Kpi icon={<Flag size={20} />} label="Pending reports" value={String(s.pendingReports)} tone={s.pendingReports ? 'text-brand-600' : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5"><h2 className="mb-3 font-serif text-lg font-bold">Daily revenue</h2><BarChart data={revenue} format={money} /></section>
        <section className="card p-5"><h2 className="mb-3 font-serif text-lg font-bold">Users growth (cumulative)</h2><LineChart data={growth} /></section>
      </div>
      <section className="card p-5">
        <h2 className="mb-3 font-serif text-lg font-bold">Top categories by views</h2>
        <ul className="space-y-2">
          {s.topCategories.map((c) => (
            <li key={c.id} className="flex items-center gap-3 text-sm">
              <span className="w-44 shrink-0 truncate font-medium">{c.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(c.views / maxViews) * 100}%` }} /></div>
              <span className="w-28 shrink-0 text-right text-xs text-stone-500">{c.views.toLocaleString()} views · {c.articleCount} art.</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function UsersTab() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [banned, setBanned] = useState<'' | 'true' | 'false'>('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');

  const load = useCallback(async () => {
    try {
      setUsers(await api.adminUsers({ q: q || undefined, role: role || undefined, banned: banned === '' ? undefined : banned === 'true', sortBy, order }));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }, [q, role, banned, sortBy, order, toast]);

  useEffect(() => { api.adminPlans().then((p) => setPlans(p.filter((x) => x.isActive))).catch(() => undefined); }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const decide = async (u: AdminUser, approve: boolean) => {
    try {
      await (approve ? api.approveJournalist(u.id) : api.rejectJournalist(u.id));
      toast.success(approve ? `${u.fullName} is now a journalist` : `Request from ${u.fullName} declined`);
      await load();
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const changeRole = async (u: AdminUser, r: Role) => {
    try { await api.setRole(u.id, r); toast.success(`${u.fullName} is now ${r}`); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  /** '' = cancel the active subscription, otherwise the id of the plan to assign (no payment is taken). */
  const changePlan = async (u: AdminUser, value: string) => {
    const planId = value === '' ? null : Number(value);
    const label = planId === null ? 'cancel the subscription' : `set the plan to "${plans.find((p) => p.id === planId)?.name}"`;
    if (!confirm(`${u.fullName}: ${label}?\n\nNo payment is taken or refunded. The user is notified.`)) return;
    try {
      await api.setUserSubscription(u.id, planId);
      toast.success(planId === null ? `${u.fullName}'s subscription cancelled` : `${u.fullName} is now on ${plans.find((p) => p.id === planId)?.name}`);
      await load();
    } catch (e) { toast.error(errorMessage(e)); }
  };
  const ban = async (u: AdminUser) => {
    try { await api.setBan(u.id, !u.isBanned); toast.success(u.isBanned ? `${u.fullName} unbanned` : `${u.fullName} banned`); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const pending = (users ?? []).filter((u) => u.journalistRequestPending);

  return (
    <div>
      {pending.length > 0 && (
        <section className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Journalist verification requests">
          <h2 className="mb-2 font-serif text-lg font-bold">Journalist verification requests ({pending.length})</h2>
          <ul className="space-y-2">
            {pending.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-white p-3 text-sm">
                <span className="min-w-0 flex-1"><b>{u.fullName}</b> <span className="text-xs text-stone-500">{u.email} · joined {formatDate(u.createdAt)}</span></span>
                <button className="btn btn-primary !py-1" onClick={() => void decide(u, true)}><CheckCircle2 size={14} /> Approve</button>
                <button className="btn btn-danger !py-1" onClick={() => void decide(u, false)}>Decline</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-64" placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        <select className="input !w-40" value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="Filter by role"><option value="">All roles</option><option>READER</option><option>JOURNALIST</option><option>ADMIN</option></select>
        <select className="input !w-40" value={banned} onChange={(e) => setBanned(e.target.value as '' | 'true' | 'false')} aria-label="Filter by status"><option value="">Any status</option><option value="false">Active</option><option value="true">Banned</option></select>
        <select className="input !w-40" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort by"><option value="createdAt">Sort: joined</option><option value="email">Sort: email</option><option value="fullName">Sort: name</option><option value="role">Sort: role</option></select>
        <button className="btn btn-outline" onClick={() => setOrder(order === 'asc' ? 'desc' : 'asc')}>{order === 'asc' ? '↑ Asc' : '↓ Desc'}</button>
      </div>
      {!users ? <Spinner /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500"><tr><th className="p-3">User</th><th>Role</th><th>Subscription</th><th>Status</th><th>Joined</th><th className="pr-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((u) => {
                const self = u.id === me?.id;
                return (
                  <tr key={u.id} className={cx(u.isBanned && 'bg-red-50/50')}>
                    <td className="p-3"><p className="font-semibold">{u.fullName} {self && <Badge>you</Badge>}</p><p className="text-xs text-stone-500">{u.email}</p></td>
                    <td>
                      <select className="input !w-32 !py-1" value={u.role} disabled={self} onChange={(e) => void changeRole(u, e.target.value as Role)} aria-label={`Role of ${u.fullName}`}><option>READER</option><option>JOURNALIST</option><option>ADMIN</option></select>
                      {u.journalistRequestPending && <Badge tone="amber" className="ml-2">Requested journalist</Badge>}
                      {u.isPremiumJournalist && <Badge tone="amber" className="ml-2">Premium author</Badge>}
                    </td>
                    <td>
                      <select
                        className="input !w-44 !py-1"
                        value={u.subscription.state === 'ACTIVE' && u.subscription.planId !== null ? String(u.subscription.planId) : ''}
                        onChange={(e) => void changePlan(u, e.target.value)}
                        aria-label={`Subscription of ${u.fullName}`}
                      >
                        <option value="">{u.subscription.state === 'ACTIVE' ? '✕ Cancel subscription' : 'No active plan'}</option>
                        {plans.map((p) => <option key={p.id} value={p.id}>{p.name}{p.price > 0 ? ` · ${money(p.price)}` : ''}</option>)}
                      </select>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {u.subscription.state === 'NONE' ? 'Never subscribed' : <><StatusBadge status={u.subscription.state} /> {u.subscription.state !== 'ACTIVE' && <span>{u.subscription.planName} · </span>}until {formatDate(u.subscription.endDate)}</>}
                      </p>
                    </td>
                    <td>{u.isBanned ? <Badge tone="red">Banned</Badge> : <Badge tone="green">Active</Badge>}</td>
                    <td className="text-xs text-stone-500">{formatDate(u.createdAt)}</td>
                    <td className="pr-3"><div className="flex justify-end gap-1">
                      {u.journalistRequestPending && <button className="btn btn-primary !py-1" onClick={() => void decide(u, true)}><CheckCircle2 size={14} /> Approve</button>}
                      <button className={cx('btn !py-1', u.isBanned ? 'btn-outline' : 'btn-danger')} disabled={self} onClick={() => void ban(u)}><Ban size={14} /> {u.isBanned ? 'Unban' : 'Ban'}</button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!users.length && <p className="p-6 text-center text-sm text-stone-500">No users match the filters.</p>}
        </div>
      )}
    </div>
  );
}

function ModerationTab() {
  const toast = useToast();
  const [status, setStatus] = useState<'PENDING' | 'RESOLVED' | 'DISMISSED'>('PENDING');
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [comments, setComments] = useState<AdminComment[]>([]);

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([api.reports(status), api.adminComments()]);
      setReports(r);
      setComments(c);
    } catch (e) { toast.error(errorMessage(e)); }
  }, [status, toast]);
  useEffect(() => { void load(); }, [load]);

  const resolve = async (r: AdminReport, s: 'RESOLVED' | 'DISMISSED', action?: 'ARCHIVE' | 'DELETE') => {
    if (action === 'DELETE' && !confirm('Permanently delete the reported article?')) return;
    try { await api.resolveReport(r.id, s, action); toast.success(s === 'DISMISSED' ? 'Report dismissed' : action ? `Resolved — article ${action === 'DELETE' ? 'deleted' : 'archived'}` : 'Report resolved'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const removeComment = async (id: number) => {
    try { await api.deleteComment(id); toast.success('Comment deleted'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="font-serif text-xl font-bold">Reported articles</h2>
          <select className="input !w-36" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Report status"><option>PENDING</option><option>RESOLVED</option><option>DISMISSED</option></select>
        </div>
        {!reports ? <Spinner /> : !reports.length ? <p className="card p-6 text-center text-sm text-stone-500">Nothing in the {status.toLowerCase()} queue.</p> : (
          <ul className="space-y-3">
            {reports.map((r) => (
              <li key={r.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2"><StatusBadge status={r.status} /><span className="text-xs text-stone-500">{formatDate(r.createdAt, true)} · by {r.reporter.fullName}</span></div>
                {r.article ? (
                  <>
                    <Link to={`/article/${r.article.id}`} className="mt-1 block font-serif text-lg font-bold hover:text-brand-700">{r.article.title}</Link>
                    <p className="text-xs text-stone-500">By {r.article.authorName} · <StatusBadge status={r.article.status} /></p>
                    <p className="mt-1 line-clamp-2 text-sm text-stone-600">{r.article.summary}</p>
                  </>
                ) : <p className="mt-1 text-sm italic text-stone-500">Article no longer exists.</p>}
                <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm"><b>Reason:</b> {r.reason}</p>
                {r.status === 'PENDING' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn btn-outline" onClick={() => void resolve(r, 'DISMISSED')}>Dismiss (false report)</button>
                    <button className="btn btn-outline" onClick={() => void resolve(r, 'RESOLVED')}>Resolve</button>
                    {r.article && <button className="btn btn-danger" onClick={() => void resolve(r, 'RESOLVED', 'ARCHIVE')}>Archive article</button>}
                    {r.article && <button className="btn btn-danger" onClick={() => void resolve(r, 'RESOLVED', 'DELETE')}><Trash2 size={14} /> Delete article</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-3 font-serif text-xl font-bold">Recent comments</h2>
        <ul className="space-y-2">
          {comments.map((c) => (
            <li key={c.id} className="card flex gap-2 p-3 text-sm">
              <div className="min-w-0 flex-1"><p className="text-xs text-stone-500"><b className="text-stone-800">{c.userName}</b> on <Link className="hover:underline" to={`/article/${c.articleId}`}>{c.articleTitle}</Link></p><p className="mt-0.5 break-words">{c.text}</p></div>
              <button className="self-start text-stone-400 hover:text-red-600" onClick={() => void removeComment(c.id)} aria-label="Delete comment"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function CatalogTab() {
  const toast = useToast();
  const [tree, setTree] = useState<CategoryNode[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [catName, setCatName] = useState('');
  const [catParent, setCatParent] = useState('');
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [plan, setPlan] = useState({ name: '', planType: 'PREMIUM' as PlanType, price: '9.99', durationDays: '30', canAccessPremium: true, canDisableAds: true });

  const load = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([api.categoryTree(), api.adminPlans()]);
      setTree(t); setPlans(p);
    } catch (e) { toast.error(errorMessage(e)); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const flat = flattenTree(tree);
  const addCategory = (e: FormEvent) => { e.preventDefault(); void run(() => api.createCategory(catName, catParent ? Number(catParent) : null), 'Category created').then(() => setCatName('')); };

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-serif text-xl font-bold"><Layers size={18} /> Categories (Composite hierarchy)</h2>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ul className="card divide-y divide-stone-100">
            {flat.map(({ node, depth }) => (
              <li key={node.id} className="flex items-center gap-2 px-3 py-2 text-sm" style={{ paddingLeft: 12 + depth * 22 }}>
                {renaming?.id === node.id ? (
                  <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api.updateCategory(node.id, { name: renaming.name }), 'Category renamed').then(() => setRenaming(null)); }}>
                    <input className="input !py-1" value={renaming.name} onChange={(e) => setRenaming({ id: node.id, name: e.target.value })} autoFocus /><button className="btn btn-primary !py-1">Save</button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 font-medium">{node.name} <span className="text-xs font-normal text-stone-400">({node.articleCount} articles · id {node.id})</span></span>
                    <button className="text-xs font-semibold text-stone-500 hover:text-brand-600" onClick={() => setRenaming({ id: node.id, name: node.name })}>Rename</button>
                    <button className="text-stone-400 hover:text-red-600" aria-label={`Delete ${node.name}`} onClick={() => confirm(`Delete category “${node.name}”? Sub-categories move to the top level.`) && void run(() => api.deleteCategory(node.id), 'Category deleted')}><Trash2 size={15} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <form onSubmit={addCategory} className="card space-y-3 self-start p-4">
            <h3 className="font-semibold">New category</h3>
            <Field label="Name"><input className="input" value={catName} onChange={(e) => setCatName(e.target.value)} required /></Field>
            <Field label="Parent category"><select className="input" value={catParent} onChange={(e) => setCatParent(e.target.value)}><option value="">— top level —</option>{flat.map(({ node, depth }) => <option key={node.id} value={node.id}>{'— '.repeat(depth)}{node.name}</option>)}</select></Field>
            <button className="btn btn-primary w-full"><Plus size={14} /> Create</button>
          </form>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-serif text-xl font-bold">Subscription plans</h2>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm"><thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Plan</th><th>Type</th><th>Price</th><th>Days</th><th>Premium</th><th>No ads</th><th className="pr-3 text-right">Active</th></tr></thead>
            <tbody className="divide-y divide-stone-100">{plans.map((p) => (
              <tr key={p.id} className={cx(!p.isActive && 'opacity-60')}><td className="p-3 font-semibold">{p.name}</td><td><Badge tone="amber">{p.planType}</Badge></td><td>{money(p.price)}</td><td>{p.durationDays}</td><td>{p.canAccessPremium ? 'Yes' : '—'}</td><td>{p.canDisableAds ? 'Yes' : '—'}</td>
                <td className="pr-3 text-right"><button className={cx('btn !py-1', p.isActive ? 'btn-outline' : 'btn-primary')} onClick={() => void run(() => api.updatePlan(p.id, { isActive: !p.isActive }), p.isActive ? 'Plan deactivated' : 'Plan activated')}>{p.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>
            ))}</tbody></table>
        </div>
        <form className="card mt-3 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void run(() => api.createPlan({ name: plan.name, planType: plan.planType, price: Number(plan.price), durationDays: Number(plan.durationDays), maxSeats: 1, canAccessPremium: plan.canAccessPremium, canDisableAds: plan.canDisableAds, isActive: true }), 'Plan created'); }}>
          <Field label="Name"><input className="input" value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} required /></Field>
          <Field label="Type"><select className="input" value={plan.planType} onChange={(e) => setPlan({ ...plan, planType: e.target.value as PlanType })}>{['FREE', 'NO_ADS', 'PREMIUM', 'STUDENT', 'CORPORATE'].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Price ($)"><input className="input" type="number" min="0" step="0.01" value={plan.price} onChange={(e) => setPlan({ ...plan, price: e.target.value })} required /></Field>
          <Field label="Days"><input className="input" type="number" min="1" value={plan.durationDays} onChange={(e) => setPlan({ ...plan, durationDays: e.target.value })} required /></Field>
          <div className="flex flex-col justify-end gap-1 text-sm"><label className="flex gap-2"><input type="checkbox" checked={plan.canAccessPremium} onChange={(e) => setPlan({ ...plan, canAccessPremium: e.target.checked })} />Premium</label><label className="flex gap-2"><input type="checkbox" checked={plan.canDisableAds} onChange={(e) => setPlan({ ...plan, canDisableAds: e.target.checked })} />No ads</label></div>
          <div className="flex items-end"><button className="btn btn-primary w-full"><Plus size={14} /> Add plan</button></div>
        </form>
      </section>

    </div>
  );
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const FORMATS: { id: AdFormat; label: string; hint: string; box: string }[] = [
  { id: 'square', label: 'Square', hint: 'Sidebar slots · e.g. 300×300', box: 'h-10 w-10' },
  { id: 'rectangular', label: 'Rectangular', hint: 'Top banner & in-article slots · e.g. 900×300 (3:1)', box: 'h-[18px] w-14' },
];

function AdsTab() {
  const toast = useToast();
  const [ads, setAds] = useState<Ad[] | null>(null);
  const [format, setFormat] = useState<AdFormat>('square');
  const [image, setImage] = useState<{ dataUrl: string; name: string; w: number; h: number } | null>(null);
  const [targetUrl, setTargetUrl] = useState('');
  const [description, setDescription] = useState('');
  const [endDate, setEndDate] = useState(new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setAds(await api.adminAds()); } catch (e) { toast.error(errorMessage(e)); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const pickFile = (file: File | undefined) => {
    setError(null);
    if (!file) return setImage(null);
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { setImage(null); return setError('Please choose a PNG, JPEG, GIF or WebP image.'); }
    if (file.size > MAX_IMAGE_BYTES) { setImage(null); return setError('The image is larger than 2 MB.'); }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const probe = new Image();
      probe.onload = () => setImage({ dataUrl, name: file.name, w: probe.naturalWidth, h: probe.naturalHeight });
      probe.onerror = () => setError('This file could not be read as an image.');
      probe.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const ratio = image ? image.w / image.h : 1;
  const shapeWarning = image && (format === 'square' ? ratio < 0.8 || ratio > 1.25 : ratio < 2 || ratio > 4)
    ? `This image is ${image.w}×${image.h}, which is not a typical ${format} banner and may look off in the slots.`
    : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!image) return setError('Upload a banner image first.');
    setError(null);
    setBusy(true);
    try {
      await api.createAd({ format, description, targetUrl, imageData: image.dataUrl, endDate });
      toast.success('Ad created — it is live in the matching slots now');
      setImage(null); setTargetUrl(''); setDescription('');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: Ad) => {
    if (!confirm(`Delete this ad?\n\n${a.title}\n\nIt will be removed from the site immediately.`)) return;
    try { await api.deleteAd(a.id); toast.success('Ad deleted'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const toggle = async (a: Ad) => {
    try { await api.updateAd(a.id, { isActive: !a.isActive }); toast.success(a.isActive ? 'Ad paused' : 'Ad activated'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
      <form onSubmit={submit} className="card space-y-4 self-start p-5">
        <h2 className="flex items-center gap-2 font-serif text-xl font-bold"><ImagePlus size={20} /> Create ad</h2>

        <fieldset>
          <legend className="label">Format</legend>
          <div className="grid grid-cols-2 gap-2">
            {FORMATS.map((f) => (
              <label key={f.id} className={cx('flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border p-3 text-center', format === f.id ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-stone-300 hover:bg-stone-50')}>
                <input type="radio" name="ad-format" className="sr-only" checked={format === f.id} onChange={() => setFormat(f.id)} />
                <span className={cx('rounded-sm bg-stone-400', f.box)} aria-hidden />
                <span className="text-sm font-semibold">{f.label}</span>
                <span className="text-[11px] leading-tight text-stone-500">{f.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Banner image (PNG, JPEG, GIF or WebP, max 2 MB)">
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="input file:mr-3 file:rounded file:border-0 file:bg-stone-100 file:px-3 file:py-1 file:text-sm file:font-semibold" onChange={(e) => pickFile(e.target.files?.[0])} aria-label="Banner image" />
        </Field>
        {image ? (
          <figure className="rounded-lg border border-stone-200 bg-stone-50 p-2" aria-label="Live preview">
            <img src={image.dataUrl} alt="Preview" className={cx('mx-auto bg-white object-contain', format === 'square' ? 'aspect-square w-40 object-cover' : 'h-24 w-full')} />
            <figcaption className="mt-1 truncate text-center text-[11px] text-stone-500">{image.name} · {image.w}×{image.h}px</figcaption>
          </figure>
        ) : (
          <p className="rounded-lg border border-dashed border-stone-300 px-3 py-6 text-center text-xs text-stone-500">The preview appears here after you pick an image.</p>
        )}
        {shapeWarning && <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">{shapeWarning}</p>}

        <Field label="Link (opens in a new tab)"><input className="input" type="url" placeholder="https://example.com/offer" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} required /></Field>
        <Field label="Description (title and image alt text)"><input className="input" maxLength={200} placeholder="Short text shown under the banner" value={description} onChange={(e) => setDescription(e.target.value)} required /></Field>
        <Field label="Runs until"><input className="input" type="date" value={endDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setEndDate(e.target.value)} required /></Field>

        <ErrorNote message={error} />
        <button className="btn btn-primary w-full" disabled={busy || !image}><Plus size={14} /> {busy ? 'Uploading…' : 'Create ad'}</button>
      </form>

      <section aria-label="All ads">
        <h2 className="mb-3 font-serif text-xl font-bold">All ads {ads && <span className="text-sm font-normal text-stone-500">({ads.length})</span>}</h2>
        {!ads ? <Spinner /> : !ads.length ? <p className="card p-8 text-center text-sm text-stone-500">No ads yet. Create the first one with the form.</p> : (
          <ul className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {ads.map((a) => (
              <li key={a.id} className={cx('card flex flex-col overflow-hidden', !a.isActive && 'opacity-70')}>
                <img src={assetUrl(a.imageUrl)} alt={a.title} loading="lazy" className={cx('w-full bg-stone-100', a.format === 'square' ? 'aspect-square object-cover' : 'h-28 object-contain')} />
                <div className="flex flex-1 flex-col gap-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={a.format === 'square' ? 'purple' : 'blue'}>{a.format}</Badge>
                    <Badge tone={a.isActive ? 'green' : 'stone'}>{a.isActive ? 'Active' : 'Paused'}</Badge>
                    <span className="ml-auto text-[11px] text-stone-400">until {formatDate(a.endDate)}</span>
                  </div>
                  <p className="font-semibold leading-snug">{a.title}</p>
                  <a href={a.targetUrl} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-brand-600 hover:underline" title={a.targetUrl}>{a.targetUrl}</a>
                  <p className="text-xs text-stone-500">{a.impressionsCount.toLocaleString()} impressions · {a.clicksCount.toLocaleString()} clicks</p>
                  <div className="mt-auto flex gap-2 pt-1">
                    <button className="btn btn-outline !py-1 flex-1" onClick={() => void toggle(a)}>{a.isActive ? 'Pause' : 'Activate'}</button>
                    <button className="btn btn-danger !py-1 flex-1" onClick={() => void remove(a)}><Trash2 size={14} /> Delete</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StudentsTab() {
  const toast = useToast();
  const [rows, setRows] = useState<AdminStudentVerification[] | null>(null);
  const [filter, setFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<AdminStudentVerification | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setError(null); setRows(await api.studentVerifications(filter === 'PENDING' ? 'PENDING' : undefined)); } catch (e) { setError(errorMessage(e)); }
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  const view = async (v: AdminStudentVerification) => {
    // Open the tab synchronously (popup blockers), then point it at the authenticated download.
    const win = window.open('', '_blank');
    try {
      const blob = await api.studentDocument(v.id);
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url; else window.location.href = url;
    } catch (e) {
      win?.close();
      toast.error(errorMessage(e));
    }
  };

  const decide = async (v: AdminStudentVerification, approve: boolean) => {
    setBusy(true);
    try {
      if (approve) await api.approveStudent(v.id); else await api.rejectStudent(v.id, reason);
      toast.success(approve ? `${v.user.fullName} verified as a student` : `Request from ${v.user.fullName} declined`);
      setRejecting(null); setReason('');
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorNote message={error} />;
  if (!rows) return <Spinner />;
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        {(['PENDING', 'ALL'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={cx('rounded-full border px-3 py-1 text-sm font-semibold', filter === f ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100')}>
            {f === 'PENDING' ? 'Waiting for review' : 'All requests'}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p className="card p-6 text-center text-sm text-stone-500">{filter === 'PENDING' ? 'No student documents are waiting for review.' : 'No student verification requests yet.'}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500"><tr><th className="p-3">Student</th><th>Document</th><th>Submitted</th><th>Status</th><th className="pr-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((v) => (
                <tr key={v.id}>
                  <td className="p-3"><p className="font-semibold">{v.user.fullName}</p><p className="text-xs text-stone-500">{v.user.email}</p></td>
                  <td><button className="btn btn-outline !py-1" onClick={() => void view(v)}><Eye size={14} /> View {v.mimeType === 'application/pdf' ? 'PDF' : 'image'}</button><p className="mt-0.5 max-w-48 truncate text-xs text-stone-500" title={v.documentName ?? ''}>{v.documentName}</p></td>
                  <td className="whitespace-nowrap text-xs text-stone-500">{formatDate(v.submittedAt, true)}</td>
                  <td><StatusBadge status={v.status} />{v.rejectReason && <p className="mt-0.5 max-w-56 text-xs text-stone-500">“{v.rejectReason}”</p>}</td>
                  <td className="pr-3 text-right">
                    {v.status === 'PENDING' && (
                      <div className="flex justify-end gap-2">
                        <button className="btn btn-primary !py-1" disabled={busy} onClick={() => void decide(v, true)}><CheckCircle2 size={14} /> Approve</button>
                        <button className="btn btn-danger !py-1" disabled={busy} onClick={() => { setRejecting(v); setReason(''); }}>Reject</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Reject student document">
          <form className="card w-full max-w-md space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void decide(rejecting, false); }}>
            <h2 className="font-serif text-xl font-bold">Reject {rejecting.user.fullName}'s document</h2>
            <Field label="Reason (shown to the student)"><textarea className="input min-h-24" maxLength={500} required autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The document is unreadable or has expired" /></Field>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setRejecting(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={busy || !reason.trim()}>Reject document</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function TransactionsTab() {
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.transactions().then(setRows).catch((e) => setError(errorMessage(e))); }, []);
  if (error) return <ErrorNote message={error} />;
  if (!rows) return <Spinner />;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500"><tr><th className="p-3">Gateway ID</th><th>User</th><th>Type</th><th>Plan</th><th className="text-right">Amount</th><th>Status</th><th>Card</th><th className="pr-3">Date</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="p-3 font-mono text-xs">{t.gatewayTransactionId}</td><td>{t.userEmail}</td>
              <td><Badge tone={t.type === 'PAYOUT' ? 'purple' : 'blue'}>{t.type}</Badge></td><td>{t.planName ?? '—'}</td>
              <td className={cx('text-right font-semibold tabular-nums', t.type === 'PAYOUT' && 'text-violet-700')}>{t.type === 'PAYOUT' ? '−' : ''}{money(t.amount)}</td>
              <td><StatusBadge status={t.status} /></td><td className="font-mono text-xs">•••• {t.lastFourDigits}</td><td className="pr-3 whitespace-nowrap text-xs text-stone-500">{formatDate(t.createdAt, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('analytics');
  return (
    <div>
      <h1 className="mb-5 font-serif text-3xl font-black">Admin Panel</h1>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'analytics', label: 'Platform Analytics', icon: <BarChart3 size={15} /> },
          { id: 'users', label: 'Users & Bans', icon: <Users size={15} /> },
          { id: 'students', label: 'Student Verification', icon: <GraduationCap size={15} /> },
          { id: 'moderation', label: 'Moderation Queue', icon: <Flag size={15} /> },
          { id: 'catalog', label: 'Categories & Plans', icon: <Layers size={15} /> },
          { id: 'ads', label: 'Ad Management', icon: <Megaphone size={15} /> },
          { id: 'transactions', label: 'Payment Transactions', icon: <Receipt size={15} /> },
        ]}
      />
      {tab === 'analytics' && <AnalyticsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'students' && <StudentsTab />}
      {tab === 'moderation' && <ModerationTab />}
      {tab === 'catalog' && <CatalogTab />}
      {tab === 'ads' && <AdsTab />}
      {tab === 'transactions' && <TransactionsTab />}
    </div>
  );
}

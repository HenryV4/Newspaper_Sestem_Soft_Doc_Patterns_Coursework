import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Newspaper, PenSquare, Search, Shield, User as UserIcon, X } from 'lucide-react';
import { api } from '../api/client';
import type { CategoryNode } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { cx } from '../utils';
import { NotificationBell } from './NotificationBell';
import { Avatar, Badge } from './ui';

function CategoryMenu({ tree }: { tree: CategoryNode[] }) {
  return (
    <ul className="hidden items-center gap-1 lg:flex">
      {tree.map((root) => (
        <li key={root.id} className="group relative">
          <Link to={`/?categoryId=${root.id}`} className="flex items-center gap-1 rounded px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100 hover:text-brand-700">
            {root.name}
            {root.children.length > 0 && <ChevronDown size={13} />}
          </Link>
          {root.children.length > 0 && (
            <ul className="invisible absolute left-0 top-full z-30 min-w-52 rounded-lg border border-stone-200 bg-white py-1 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
              {root.children.map((c) => (
                <li key={c.id}>
                  <Link to={`/?categoryId=${c.id}`} className="block px-4 py-2 text-sm text-stone-700 hover:bg-stone-50 hover:text-brand-700">
                    {c.name} <span className="text-xs text-stone-400">({c.articleCount})</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function UserMenu() {
  const { user, subscription, logout, hasRole } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!user) return null;
  const planTone = subscription?.canAccessPremium ? 'amber' : subscription?.canDisableAds ? 'blue' : 'stone';
  const item = 'flex w-full items-center gap-2 px-4 py-2 text-sm text-stone-700 hover:bg-stone-50';

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-stone-100" aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={user.fullName} url={user.avatarUrl} size={32} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-32 truncate text-sm font-semibold">{user.fullName}</span>
          <span className="flex gap-1">
            <Badge tone={user.role === 'ADMIN' ? 'red' : user.role === 'JOURNALIST' ? 'blue' : 'green'}>{user.role}</Badge>
            <Badge tone={planTone}>{subscription?.planType ?? 'FREE'}</Badge>
          </span>
        </span>
        <ChevronDown size={14} className="text-stone-400" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-xl" onClick={() => setOpen(false)}>
          <div className="border-b border-stone-100 px-4 py-2 text-xs text-stone-500">{user.email}</div>
          <Link to="/profile" className={item}><UserIcon size={15} /> Profile &amp; subscription</Link>
          {hasRole('JOURNALIST') && <Link to="/studio" className={item}><PenSquare size={15} /> Journalist Studio</Link>}
          {hasRole('ADMIN') && <Link to="/admin" className={item}><Shield size={15} /> Admin Panel</Link>}
          <button className={cx(item, 'border-t border-stone-100 text-red-700')} onClick={() => { logout(); nav('/'); }}>
            <LogOut size={15} /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Navbar() {
  const { user, openAuth } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [tree, setTree] = useState<CategoryNode[]>([]);
  const [q, setQ] = useState(params.get('search') ?? '');
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    api.categoryTree().then(setTree).catch(() => setTree([]));
  }, []);

  useEffect(() => {
    setQ(params.get('search') ?? '');
  }, [params]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    nav(q.trim() ? `/?search=${encodeURIComponent(q.trim())}` : '/');
    setMobile(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1560px] items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <button className="rounded p-2 lg:hidden" onClick={() => setMobile(!mobile)} aria-label="Toggle menu">
          {mobile ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Link to="/" className="flex items-center gap-2" aria-label="Home">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white"><Newspaper size={20} /></span>
          <span className="hidden font-serif text-xl font-black tracking-tight sm:block">The Daily <span className="text-brand-600">Platform</span></span>
        </Link>
        <CategoryMenu tree={tree} />
        <form onSubmit={submit} className="relative ml-auto hidden w-full max-w-xs md:block" role="search">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search news, authors, topics…" className="input rounded-full pl-9" aria-label="Search" />
        </form>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          {user ? (
            <>
              <NotificationBell />
              <UserMenu />
            </>
          ) : (
            <>
              <button className="btn btn-outline" onClick={() => openAuth('login')}>Sign in</button>
              <button className="btn btn-primary hidden sm:inline-flex" onClick={() => openAuth('register')}>Sign up</button>
            </>
          )}
        </div>
      </div>
      {mobile && (
        <div className="border-t border-stone-200 px-4 py-3 lg:hidden">
          <form onSubmit={submit} className="mb-3 md:hidden">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="input" aria-label="Search" />
          </form>
          <ul className="grid grid-cols-2 gap-1">
            {tree.map((r) => (
              <li key={r.id}>
                <NavLink to={`/?categoryId=${r.id}`} onClick={() => setMobile(false)} className="block rounded px-2 py-1.5 text-sm font-semibold hover:bg-stone-100">{r.name}</NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}

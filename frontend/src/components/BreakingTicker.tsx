import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { api } from '../api/client';
import type { Article } from '../api/types';
import { useAuth } from '../context/AuthContext';

export function BreakingTicker() {
  const { version } = useAuth();
  const [items, setItems] = useState<Article[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .feed({ breaking: true, pageSize: 10 })
      .then((r) => !cancelled && setItems(r.items))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!items.length) return null;
  const loop = [...items, ...items];

  return (
    <div className="flex items-center overflow-hidden bg-brand-600 text-white" aria-label="Breaking news">
      <span className="z-10 flex shrink-0 items-center gap-1 bg-brand-700 px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider">
        <Zap size={13} /> Breaking
      </span>
      <div className="min-w-0 flex-1 overflow-hidden py-1.5">
        <div className="ticker-track text-sm">
          {loop.map((a, i) => (
            <Link key={`${a.id}-${i}`} to={`/article/${a.id}`} className="mx-6 hover:underline">
              {a.title}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

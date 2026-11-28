import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Eye, ThumbsUp, UserCheck, UserPlus, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import type { AuthorProfile } from '../api/types';
import { ArticleCard } from '../components/ArticleCard';
import { Avatar, Badge, EmptyState, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/Toast';
import { compact, cx } from '../utils';

export function AuthorPage() {
  const { id } = useParams();
  const { user, version, openAuth } = useAuth();
  const toast = useToast();
  const [author, setAuthor] = useState<AuthorProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setAuthor(await api.author(Number(id)));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    setAuthor(null);
    void load();
  }, [load, version]);

  if (error) return <EmptyState title="Author not found" hint={error} action={<Link to="/" className="btn btn-outline">Back to the feed</Link>} />;
  if (!author) return <Spinner />;

  const toggle = async () => {
    if (!user) return openAuth('login');
    try {
      const r = await api.toggleFollow(author.id);
      setAuthor({ ...author, isFollowing: r.isFollowing, subscribersCount: r.subscribersCount });
      toast.success(r.isFollowing ? `You will be notified when ${author.fullName} publishes` : 'Unfollowed');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6">
      <header className="card flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <Avatar name={author.fullName} url={author.avatarUrl} size={96} />
        <div className="min-w-0 flex-1">
          <Badge tone="blue">Journalist</Badge>
          <h1 className="mt-1 font-serif text-3xl font-black">{author.fullName}</h1>
          {author.specialization && <p className="text-sm font-semibold text-brand-600">{author.specialization}</p>}
          {author.bio && <p className="mt-2 max-w-2xl text-stone-700">{author.bio}</p>}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
            <span className="flex items-center gap-1"><Users size={14} /> <b>{author.subscribersCount}</b> followers</span>
            <span className="flex items-center gap-1"><Eye size={14} /> <b>{compact(author.totalViews)}</b> views</span>
            <span className="flex items-center gap-1"><ThumbsUp size={14} /> <b>{compact(author.totalLikes)}</b> likes</span>
            <span><b>{author.publishedCount}</b> articles</span>
          </div>
        </div>
        {user?.id !== author.id && (
          <button className={cx('btn', author.isFollowing ? 'btn-outline' : 'btn-primary')} onClick={toggle}>
            {author.isFollowing ? <><UserCheck size={15} /> Following</> : <><UserPlus size={15} /> Subscribe</>}
          </button>
        )}
      </header>

      <section aria-label="Articles">
        <h2 className="mb-4 font-serif text-2xl font-bold">Published articles</h2>
        {!author.articles.length && <EmptyState title="Nothing published yet" />}
        <div className="grid gap-4 md:grid-cols-2">
          {author.articles.map((a) => <ArticleCard key={a.id} article={a} />)}
        </div>
      </section>
    </div>
  );
}

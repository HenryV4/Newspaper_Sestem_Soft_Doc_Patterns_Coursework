import { Link } from 'react-router-dom';
import { Eye, Lock, MessageSquare, ThumbsUp, Zap } from 'lucide-react';
import type { Article } from '../api/types';
import { assetUrl, compact, cx, timeAgo } from '../utils';
import { Badge } from './ui';

export function ArticleBadges({ article }: { article: Pick<Article, 'isBreaking' | 'isPremium'> }) {
  return (
    <>
      {article.isBreaking && (
        <Badge tone="red">
          <Zap size={10} /> Breaking
        </Badge>
      )}
      {article.isPremium && (
        <Badge tone="amber">
          <Lock size={10} /> Premium
        </Badge>
      )}
    </>
  );
}

export function ArticleCard({ article, featured }: { article: Article; featured?: boolean }) {
  return (
    <article className={cx('card min-w-0 overflow-hidden transition-shadow hover:shadow-md', featured && 'md:col-span-2')}>
      <Link to={`/article/${article.id}`} className={cx('flex h-full min-w-0', featured ? 'flex-col md:flex-row' : 'flex-col sm:flex-row')}>
        {/* Image takes ~40% of a horizontal card, leaving the rest to the text column. */}
        <div className={cx('shrink-0 bg-stone-200', featured ? 'md:w-[45%]' : 'sm:w-[38%]')}>
          {article.thumbnail ? (
            <img src={assetUrl(article.thumbnail)} alt="" loading="lazy" className={cx('w-full object-cover', featured ? 'h-56 md:h-full' : 'h-40 sm:h-full sm:min-h-36')} />
          ) : (
            <div className={cx('flex w-full items-center justify-center font-serif text-4xl text-stone-400', featured ? 'h-56 md:h-full' : 'h-40 sm:h-full sm:min-h-36')}>
              {article.categoryName.slice(0, 1)}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-4">
          <div className="mb-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
            <ArticleBadges article={article} />
            <span className="truncate text-xs font-semibold uppercase tracking-wide text-brand-600">{article.categoryName}</span>
          </div>
          <h3 className={cx('break-words font-serif font-bold leading-snug hover:text-brand-700', featured ? 'text-2xl' : 'text-lg')}>{article.title}</h3>
          <p className={cx('mt-1.5 break-words text-sm text-stone-600', featured ? 'line-clamp-4' : 'line-clamp-2')}>{article.summary}</p>
          <div className="mt-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-stone-500">
            <span className="min-w-0 max-w-full truncate font-medium text-stone-700">{article.author.fullName}</span>
            <span className="whitespace-nowrap">{timeAgo(article.publishedAt ?? article.createdAt)}</span>
            <span className="flex shrink-0 items-center gap-3 sm:ml-auto">
              <span className="flex items-center gap-1"><Eye size={12} />{compact(article.viewsCount)}</span>
              <span className="flex items-center gap-1"><ThumbsUp size={12} />{compact(article.likesCount)}</span>
              <span className="flex items-center gap-1"><MessageSquare size={12} />{article.commentsCount}</span>
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}

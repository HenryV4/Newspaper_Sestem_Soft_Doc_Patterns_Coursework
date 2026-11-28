import type { Article, User } from '../../domain/entities';
import type { IRecommendationStrategy } from '../../domain/patterns';
import type {
  IArticleRepository,
  ICategoryRepository,
  IInteractionRepository,
} from '../../domain/repositories';

const time = (a: Article): string => a.publishedAt ?? a.createdAt;

/** Newest first. */
export class LatestNewsStrategy implements IRecommendationStrategy {
  readonly name = 'latest';
  constructor(private readonly articles: IArticleRepository) {}

  recommendArticles(_user: User | null, limit: number): Article[] {
    return this.articles
      .findPublished()
      .sort((a, b) => time(b).localeCompare(time(a)) || b.id - a.id)
      .slice(0, limit);
  }
}

/** Ranked by views, likes and comment count. */
export class PopularNewsStrategy implements IRecommendationStrategy {
  readonly name = 'popular';
  constructor(private readonly articles: IArticleRepository) {}

  recommendArticles(_user: User | null, limit: number): Article[] {
    const published = this.articles.findPublished();
    const comments = this.articles.getCommentCounts(published.map((a) => a.id));
    const score = (a: Article): number =>
      a.viewsCount + a.likesCount * 5 + (comments.get(a.id) ?? 0) * 10 - a.dislikesCount * 3;
    return published.sort((a, b) => score(b) - score(a) || b.id - a.id).slice(0, limit);
  }
}

/**
 * "For You": boosts articles in the reader's preferred categories (including their sub-categories)
 * and articles sharing categories / tags with what the reader has liked or bookmarked.
 * Falls back to popularity for guests and readers without any signals.
 */
export class PersonalizedFeedStrategy implements IRecommendationStrategy {
  readonly name = 'personalized';

  constructor(
    private readonly articles: IArticleRepository,
    private readonly categories: ICategoryRepository,
    private readonly interactions: IInteractionRepository,
    private readonly fallback: IRecommendationStrategy,
  ) {}

  recommendArticles(user: User | null, limit: number): Article[] {
    if (!user) return this.fallback.recommendArticles(user, limit);

    const parentOf = new Map(this.categories.findAll().map((c) => [c.id, c.parentId]));
    const withAncestors = (ids: number[]): Set<number> => {
      const out = new Set<number>();
      for (const id of ids) {
        let cur: number | null | undefined = id;
        const guard = new Set<number>();
        while (cur != null && !guard.has(cur)) {
          guard.add(cur);
          out.add(cur);
          cur = parentOf.get(cur);
        }
      }
      return out;
    };

    const preferred = new Set(user.getPreferredCategoryIds());
    const engaged = this.articles.findByIds([
      ...this.interactions.listByUser(user.id, 'liked').map((i) => i.articleId),
      ...this.interactions.listByUser(user.id, 'bookmarked').map((i) => i.articleId),
    ]);
    const likedCategories = new Set<number>();
    const likedTags = new Set<string>();
    for (const a of engaged) {
      a.categoryIds.forEach((c) => likedCategories.add(c));
      a.tags.forEach((t) => likedTags.add(t.toLowerCase()));
    }
    if (!preferred.size && !engaged.length) return this.fallback.recommendArticles(user, limit);

    const seen = new Set(user.getViewedArticleIds());
    const published = this.articles.findPublished();
    const scored = published.map((a) => {
      const cats = withAncestors(a.categoryIds);
      let score = 0;
      if ([...cats].some((c) => preferred.has(c))) score += 50;
      score += Math.min(30, [...cats].filter((c) => likedCategories.has(c)).length * 10);
      score += Math.min(20, a.tags.filter((t) => likedTags.has(t.toLowerCase())).length * 10);
      if (seen.has(a.id)) score -= 5;
      score += Math.min(10, a.viewsCount / 300);
      return { a, score };
    });
    return scored
      .sort((x, y) => y.score - x.score || time(y.a).localeCompare(time(x.a)))
      .slice(0, limit)
      .map((s) => s.a);
  }
}

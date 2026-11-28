import type { ArticleDTO } from '../../domain/dto';
import type { Article, User } from '../../domain/entities';
import type { IRecommendationStrategy } from '../../domain/patterns';
import type { IArticleRepository, IUserRepository } from '../../domain/repositories';
import type { ViewerContext } from '../viewer';
import type { ArticleAssembler } from './ArticleAssembler';
import type { CategoryService } from './CategoryService';

export interface FeedParams {
  strategy?: string;
  categoryId?: number;
  tag?: string;
  search?: string;
  breaking?: boolean;
  authorId?: number;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface FeedResult {
  items: ArticleDTO[];
  total: number;
  page: number;
  pageSize: number;
  strategy: string;
}

export class NewsFeedService {
  private strategy: IRecommendationStrategy;

  constructor(
    private readonly strategies: Record<string, IRecommendationStrategy>,
    private readonly articles: IArticleRepository,
    private readonly users: IUserRepository,
    private readonly categoryService: CategoryService,
    private readonly assembler: ArticleAssembler,
  ) {
    this.strategy = strategies.latest!;
  }

  setStrategy(strategy: IRecommendationStrategy): void {
    this.strategy = strategy;
  }

  /** Ranks published articles with the selected Strategy, then applies the filters. */
  fetchFeed(viewer: ViewerContext, p: FeedParams = {}): FeedResult {
    this.setStrategy(this.strategies[(p.strategy ?? 'latest').toLowerCase()] ?? this.strategies.latest!);
    let ranked: Article[] = this.strategy.recommendArticles(viewer.user, Number.MAX_SAFE_INTEGER);

    if (p.categoryId !== undefined) {
      // Composite: a parent category yields articles of all its descendants.
      const inCategory = new Set((this.categoryService.findNode(p.categoryId)?.getArticles() ?? []).map((a) => a.id));
      ranked = ranked.filter((a) => inCategory.has(a.id));
    }
    ranked = this.searchArticles(ranked, p.search, p.authorId, p.from, p.to, viewer.canAccessPremium);
    if (p.tag) {
      const t = p.tag.toLowerCase();
      ranked = ranked.filter((a) => a.tags.some((x) => x.toLowerCase() === t));
    }
    if (p.breaking) ranked = ranked.filter((a) => a.isBreaking);

    const pageSize = Math.min(Math.max(p.pageSize ?? 20, 1), 100);
    const page = Math.max(p.page ?? 1, 1);
    const slice = ranked.slice((page - 1) * pageSize, page * pageSize);
    return {
      items: this.assembler.assemble(slice, viewer),
      total: ranked.length,
      page,
      pageSize,
      strategy: this.strategy.name,
    };
  }

  /** Keyword (title / summary / content / author name), author and date-range filter. */
  searchArticles(
    list: Article[],
    query?: string,
    authorId?: number,
    fromDate?: string,
    toDate?: string,
    canReadPremium = false,
  ): Article[] {
    const q = query?.trim().toLowerCase();
    const authorNames = new Map<number, string>();
    const nameOf = (id: number): string => {
      if (!authorNames.has(id)) authorNames.set(id, (this.users.findById(id)?.profile?.fullName ?? '').toLowerCase());
      return authorNames.get(id)!;
    };
    return list.filter((a) => {
      if (authorId !== undefined && a.authorId !== authorId) return false;
      const day = (a.publishedAt ?? a.createdAt).slice(0, 10);
      if (fromDate && day < fromDate.slice(0, 10)) return false;
      if (toDate && day > toDate.slice(0, 10)) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        // Premium bodies are only searchable for viewers who may read them (no paywall leak via search).
        ((!a.isPremium || canReadPremium) && a.content.toLowerCase().includes(q)) ||
        nameOf(a.authorId).includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }

  getArchivedArticles(viewer: ViewerContext, page = 1, size = 20): ArticleDTO[] {
    return this.assembler.assemble(this.articles.findArchived(page, size), viewer);
  }

  /** Personalised feed convenience used by the digest. */
  recommendFor(user: User | null, strategyName: string, limit: number): Article[] {
    return (this.strategies[strategyName] ?? this.strategies.latest!).recommendArticles(user, limit);
  }
}

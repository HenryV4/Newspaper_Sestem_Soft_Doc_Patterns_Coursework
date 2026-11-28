import type { ArticleDTO, ArticleInputDTO, CardDTO } from '../../domain/dto';
import type { Article, MediaItem, User } from '../../domain/entities';
import { ArticleStatusEnum, MediaTypeEnum, RoleEnum } from '../../domain/enums';
import { badRequest, forbidden, notFound } from '../../domain/errors';
import type { IArticleBuilder } from '../../domain/patterns';
import type {
  IArticleRepository,
  ICategoryRepository,
  IPaymentRepository,
  IStatisticsRepository,
  IUserRepository,
} from '../../domain/repositories';
import type { ArticleDirector, DirectorOptions } from '../patterns/builder';
import type { ArticlePublishingFacade, PaymentFacade } from '../patterns/facades';
import type { ViewerContext } from '../viewer';
import type { ArticleAssembler } from './ArticleAssembler';
import type { SubscriptionService } from './SubscriptionService';

/** Author revenue model (USD): per view, premium view and like. */
export const EARNING_RATES = { perView: 0.05, perPremiumView: 0.15, perLike: 0.1 } as const;
export const MIN_PAYOUT = 10;

export interface EarningsDTO {
  totalViews: number;
  totalLikes: number;
  totalDislikes: number;
  grossEarnings: number;
  paidOut: number;
  available: number;
  minPayout: number;
  rates: typeof EARNING_RATES;
}

export interface AuthorProfileDTO {
  id: number;
  fullName: string;
  bio: string | null;
  avatarUrl: string | null;
  specialization: string | null;
  subscribersCount: number;
  totalViews: number;
  totalLikes: number;
  publishedCount: number;
  isFollowing: boolean;
  articles: ArticleDTO[];
}

const money = (n: number): number => Math.round(n * 100) / 100;
const URL_RE = /^https?:\/\/\S+$/i;

export class JournalistService {
  constructor(
    private readonly articles: IArticleRepository,
    private readonly users: IUserRepository,
    private readonly categories: ICategoryRepository,
    private readonly payments: IPaymentRepository,
    private readonly stats: IStatisticsRepository,
    private readonly builder: IArticleBuilder,
    private readonly director: ArticleDirector,
    private readonly publishing: ArticlePublishingFacade,
    private readonly paymentFacade: PaymentFacade,
    private readonly assembler: ArticleAssembler,
    private readonly subscriptions: SubscriptionService,
  ) {}

  private ownerView(author: User): ViewerContext {
    return { user: author, canAccessPremium: true, canDisableAds: false };
  }

  listArticles(author: User, status?: ArticleStatusEnum): ArticleDTO[] {
    return this.assembler.assemble(this.articles.findByAuthor(author.id, status), this.ownerView(author), true);
  }

  create(author: User, input: ArticleInputDTO): ArticleDTO {
    const article = this.construct(author, input);
    article.slug = this.uniqueSlug(article.slug);
    const saved = this.publishing.save(article);
    return this.assembler.assemble([saved], this.ownerView(author), true)[0]!;
  }

  update(author: User, id: number, input: ArticleInputDTO): ArticleDTO {
    const existing = this.owned(author, id);
    const article = this.construct(author, { ...input, status: input.status ?? existing.status });
    article.id = existing.id;
    article.createdAt = existing.createdAt;
    article.publishedAt = existing.publishedAt;
    article.slug = article.title === existing.title ? existing.slug : this.uniqueSlug(article.slug, existing.id);
    const saved = this.publishing.save(article);
    return this.assembler.assemble([saved], this.ownerView(author), true)[0]!;
  }

  remove(author: User, id: number): void {
    this.owned(author, id);
    this.articles.delete(id);
  }

  earnings(author: User): EarningsDTO {
    const t = this.stats.authorTotals(author.id);
    const gross = t.standardViews * EARNING_RATES.perView + t.premiumViews * EARNING_RATES.perPremiumView + t.likes * EARNING_RATES.perLike;
    const paidOut = this.payments.sumSuccessfulPayouts(author.id);
    return {
      totalViews: t.views,
      totalLikes: t.likes,
      totalDislikes: t.dislikes,
      grossEarnings: money(gross),
      paidOut: money(paidOut),
      available: money(Math.max(0, gross - paidOut)),
      minPayout: MIN_PAYOUT,
      rates: EARNING_RATES,
    };
  }

  requestPayout(author: User, amount: number, card: CardDTO): { transactionId: string; earnings: EarningsDTO } {
    if (!Number.isFinite(amount) || amount < MIN_PAYOUT) throw badRequest(`Minimum payout is $${MIN_PAYOUT}`);
    const e = this.earnings(author);
    if (amount > e.available) throw badRequest(`Requested amount exceeds your available balance ($${e.available.toFixed(2)})`);
    const tx = this.paymentFacade.processPayout(author, money(amount), card);
    return { transactionId: tx.gatewayTransactionId, earnings: this.earnings(author) };
  }

  /** Public JournalistProfile page. */
  getAuthorProfile(authorId: number, viewer: ViewerContext): AuthorProfileDTO {
    const author = this.users.findById(authorId);
    if (!author || (author.role !== RoleEnum.JOURNALIST && author.role !== RoleEnum.ADMIN) || author.isBlocked) {
      throw notFound('Author not found');
    }
    const published = this.articles.findByAuthor(authorId, ArticleStatusEnum.PUBLISHED);
    const totals = this.stats.authorTotals(authorId);
    return {
      id: author.id,
      fullName: author.profile?.fullName ?? author.username,
      bio: author.profile?.bio ?? null,
      avatarUrl: author.profile?.avatarUrl ?? null,
      specialization: author.profile?.specialization ?? null,
      subscribersCount: this.users.countFollowers(authorId),
      totalViews: totals.views,
      totalLikes: totals.likes,
      publishedCount: published.length,
      isFollowing: viewer.user ? this.users.isFollowing(viewer.user.id, authorId) : false,
      articles: this.assembler.assemble(published, viewer),
    };
  }

  toggleFollow(user: User, authorId: number): { isFollowing: boolean; subscribersCount: number } {
    const author = this.users.findById(authorId);
    if (!author || (author.role !== RoleEnum.JOURNALIST && author.role !== RoleEnum.ADMIN)) throw notFound('Author not found');
    if (author.id === user.id) throw badRequest('You cannot follow yourself');
    const following = this.users.isFollowing(user.id, authorId);
    if (following) this.users.unfollow(user.id, authorId);
    else this.users.follow(user.id, authorId);
    return { isFollowing: !following, subscribersCount: this.users.countFollowers(authorId) };
  }

  // ---- helpers ------------------------------------------------------------

  private owned(author: User, id: number): Article {
    const a = this.articles.findById(id);
    if (!a) throw notFound('Article not found');
    if (a.authorId !== author.id) throw forbidden('You can only manage your own articles');
    return a;
  }

  private uniqueSlug(base: string, exceptId?: number): string {
    let slug = base;
    for (let i = 2; this.articles.slugExists(slug, exceptId); i++) slug = `${base}-${i}`;
    return slug;
  }

  /** Validates the request and drives the Builder through the Director preset. */
  private construct(author: User, input: ArticleInputDTO): Article {
    if (!input || typeof input !== 'object') throw badRequest('Article payload is required');
    const title = String(input.title ?? '').trim();
    if (!title || title.length > 255) throw badRequest('Title is required (max 255 characters)');
    if (!String(input.content ?? '').trim()) throw badRequest('Content is required');
    const status = input.status ?? ArticleStatusEnum.DRAFT;
    if (!Object.values(ArticleStatusEnum).includes(status)) throw badRequest('Invalid status');

    const categoryIds = [input.categoryId, ...(input.secondaryCategoryIds ?? [])].map(Number);
    for (const id of categoryIds) {
      if (!Number.isInteger(id) || !this.categories.findById(id)) throw badRequest(`Unknown category id: ${id}`);
    }
    const tags = (input.tags ?? []).map((t) => String(t).trim()).filter(Boolean);
    if (tags.length > 20 || tags.some((t) => t.length > 50)) throw badRequest('At most 20 tags of up to 50 characters');

    const media: MediaItem[] = (input.media ?? []).map((m) => {
      const url = String(m.url ?? '');
      // Either an uploaded file ("/uploads/media/<name>") or an external http(s) URL.
      const uploaded = /^\/uploads\/media\/[a-f0-9]+\.[a-z0-9]+$/.test(url);
      if (!(uploaded || URL_RE.test(url)) || url.length > 500) throw badRequest('Media must be an uploaded file or a valid http(s) URL');
      if (m.type !== MediaTypeEnum.IMAGE && m.type !== MediaTypeEnum.VIDEO) throw badRequest('Media type must be IMAGE or VIDEO');
      return { url: m.url, type: m.type, caption: m.caption ? String(m.caption).slice(0, 255) : null };
    });

    const opts: DirectorOptions = {
      summary: input.summary,
      tags,
      media,
      status,
      isPremium: !!input.isPremium,
      isBreaking: !!input.isBreaking,
    };
    const content = String(input.content);
    let article: Article;
    switch (input.preset) {
      case 'BREAKING':
        article = this.director.constructBreakingNews(this.builder, title, content, author.id, categoryIds, opts);
        break;
      case 'PREMIUM':
        article = this.director.constructPremiumArticle(this.builder, title, content, author.id, categoryIds, opts);
        break;
      default:
        article = this.director.constructStandardArticle(this.builder, title, content, author.id, categoryIds, opts);
    }
    // Business rule: only a journalist with an active premium subscription may create or keep premium articles.
    if (article.isPremium && !this.subscriptions.resolveViewer(author).canAccessPremium) {
      throw forbidden('Premium articles require an active Premium subscription. Subscribe to a Premium plan to publish premium content.');
    }
    return article;
  }
}

import type { ArticleDTO } from '../../domain/dto';
import type { Article, UserProfile } from '../../domain/entities';
import { MediaTypeEnum, RoleEnum } from '../../domain/enums';
import type {
  IArticleRepository,
  ICategoryRepository,
  IInteractionRepository,
  IUserRepository,
} from '../../domain/repositories';
import type { ViewerContext } from '../viewer';

export const PREVIEW_LENGTH = 250;

/** Turns domain Articles into API DTOs and enforces the premium paywall on the server. */
export class ArticleAssembler {
  constructor(
    private readonly articles: IArticleRepository,
    private readonly users: IUserRepository,
    private readonly categories: ICategoryRepository,
    private readonly interactions: IInteractionRepository,
  ) {}

  /** `detail` = include the article body (truncated when paywalled); lists never carry the body. */
  assemble(list: Article[], viewer: ViewerContext, detail = false): ArticleDTO[] {
    if (!list.length) return [];
    const commentCounts = this.articles.getCommentCounts(list.map((a) => a.id));
    const catNames = new Map(this.categories.findAll().map((c) => [c.id, c.name]));
    const profiles = new Map<number, UserProfile | null>();
    const authorProfile = (id: number): UserProfile | null => {
      if (!profiles.has(id)) profiles.set(id, this.users.findById(id)?.profile ?? null);
      return profiles.get(id)!;
    };

    return list.map((a) => {
      const canRead =
        !a.isPremium ||
        viewer.canAccessPremium ||
        viewer.user?.id === a.authorId ||
        viewer.user?.role === RoleEnum.ADMIN;
      const isPaywalled = a.isPremium && !canRead;
      const p = authorProfile(a.authorId);
      const inter = viewer.user ? this.interactions.find(viewer.user.id, a.id) : null;
      let content = '';
      if (detail) {
        content = isPaywalled ? a.content.slice(0, PREVIEW_LENGTH).trimEnd() + '…' : a.content;
      }
      return {
        id: a.id,
        title: a.title,
        slug: a.slug,
        summary: a.summary,
        content,
        isPremium: a.isPremium,
        isBreaking: a.isBreaking,
        isPaywalled,
        status: a.status,
        viewsCount: a.viewsCount,
        likesCount: a.likesCount,
        dislikesCount: a.dislikesCount,
        commentsCount: commentCounts.get(a.id) ?? 0,
        publishedAt: a.publishedAt,
        createdAt: a.createdAt,
        author: {
          id: a.authorId,
          fullName: p?.fullName ?? 'Unknown author',
          avatarUrl: p?.avatarUrl ?? null,
          specialization: p?.specialization ?? null,
        },
        categoryId: a.categoryId,
        categoryName: catNames.get(a.categoryId) ?? '',
        categoryIds: a.categoryIds,
        tags: a.tags,
        // Paywalled articles still expose media thumbnails but never the premium body.
        media: a.media.map((m) => ({ id: m.id ?? 0, url: m.url, type: m.type, caption: m.caption })),
        thumbnail: a.media.find((m) => m.type === MediaTypeEnum.IMAGE)?.url ?? null,
        interaction: inter
          ? { isLiked: inter.isLiked, isDisliked: inter.isDisliked, isBookmarked: inter.isBookmarked }
          : viewer.user
            ? { isLiked: false, isDisliked: false, isBookmarked: false }
            : null,
      };
    });
  }
}

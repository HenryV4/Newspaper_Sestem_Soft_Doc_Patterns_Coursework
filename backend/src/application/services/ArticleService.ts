import type { ArticleDTO, CommentDTO } from '../../domain/dto';
import { Comment, type User } from '../../domain/entities';
import { ArticleStatusEnum, InteractionTypeEnum, RoleEnum } from '../../domain/enums';
import { badRequest, conflict, forbidden, notFound } from '../../domain/errors';
import type {
  IArticleRepository,
  ICommentRepository,
  IInteractionRepository,
  IReportRepository,
  IUserRepository,
} from '../../domain/repositories';
import type { ViewerContext } from '../viewer';
import type { ArticleAssembler } from './ArticleAssembler';

export interface ArticleDetail {
  article: ArticleDTO;
  comments: CommentDTO[];
  isFollowingAuthor: boolean;
  followersCount: number;
}

export interface InteractionResult {
  isLiked: boolean;
  isDisliked: boolean;
  isBookmarked: boolean;
  likesCount: number;
  dislikesCount: number;
}

export class ArticleService {
  constructor(
    private readonly articles: IArticleRepository,
    private readonly interactions: IInteractionRepository,
    private readonly comments: ICommentRepository,
    private readonly reports: IReportRepository,
    private readonly users: IUserRepository,
    private readonly assembler: ArticleAssembler,
  ) {}

  getDetail(id: number, viewer: ViewerContext): ArticleDetail {
    const article = this.articles.findById(id);
    if (!article) throw notFound('Article not found');
    const isOwner = viewer.user?.id === article.authorId;
    if (!article.isPublished() && !isOwner && viewer.user?.role !== RoleEnum.ADMIN) throw notFound('Article not found');

    if (article.isPublished()) {
      article.incrementViews();
      this.articles.incrementViews(article.id);
      if (viewer.user) {
        const inter = this.interactions.find(viewer.user.id, article.id) ?? this.interactions.create(viewer.user.id, article.id);
        inter.markViewed();
        this.interactions.save(inter);
      }
    }
    const [dto] = this.assembler.assemble([article], viewer, true);
    return {
      article: dto!,
      comments: this.listComments(article.id),
      isFollowingAuthor: viewer.user ? this.users.isFollowing(viewer.user.id, article.authorId) : false,
      followersCount: this.users.countFollowers(article.authorId),
    };
  }

  interact(user: User, articleId: number, type: InteractionTypeEnum): InteractionResult {
    const article = this.articles.findById(articleId);
    if (!article || !article.isPublished()) throw notFound('Article not found');
    const inter = this.interactions.find(user.id, articleId) ?? this.interactions.create(user.id, articleId);
    const wasLiked = inter.isLiked;
    const wasDisliked = inter.isDisliked;

    if (type === InteractionTypeEnum.LIKE) inter.toggleLike();
    else if (type === InteractionTypeEnum.DISLIKE) inter.toggleDislike();
    else inter.toggleBookmark();
    this.interactions.save(inter);

    const dLikes = Number(inter.isLiked) - Number(wasLiked);
    const dDislikes = Number(inter.isDisliked) - Number(wasDisliked);
    if (dLikes || dDislikes) this.articles.adjustReactions(articleId, dLikes, dDislikes);

    const fresh = this.articles.findById(articleId)!;
    return {
      isLiked: inter.isLiked,
      isDisliked: inter.isDisliked,
      isBookmarked: inter.isBookmarked,
      likesCount: fresh.likesCount,
      dislikesCount: fresh.dislikesCount,
    };
  }

  listComments(articleId: number): CommentDTO[] {
    return this.comments.findByArticle(articleId).map((c) => this.toCommentDTO(c));
  }

  addComment(user: User, articleId: number, text: string): CommentDTO {
    const article = this.articles.findById(articleId);
    if (!article || !article.isPublished()) throw notFound('Article not found');
    const trimmed = text.trim();
    if (!trimmed) throw badRequest('Comment text is required');
    if (trimmed.length > 2000) throw badRequest('Comment is too long (max 2000 characters)');
    return this.toCommentDTO(this.comments.create(articleId, user.id, trimmed));
  }

  deleteComment(user: User, commentId: number): void {
    const c = this.comments.findById(commentId);
    if (!c) throw notFound('Comment not found');
    if (c.userId !== user.id && user.role !== RoleEnum.ADMIN) throw forbidden('You can only delete your own comments');
    this.comments.delete(commentId);
  }

  report(user: User, articleId: number, reason: string): void {
    const article = this.articles.findById(articleId);
    if (!article || article.status === ArticleStatusEnum.DRAFT) throw notFound('Article not found');
    const r = reason.trim();
    if (r.length < 3) throw badRequest('Please describe the problem (at least 3 characters)');
    if (this.reports.existsFor(articleId, user.id)) throw conflict('You have already reported this article');
    this.reports.create(articleId, user.id, r.slice(0, 255));
  }

  toCommentDTO(c: Comment): CommentDTO {
    const p = this.users.findById(c.userId)?.profile;
    return {
      id: c.id,
      articleId: c.articleId,
      text: c.text,
      createdAt: c.createdAt,
      user: { id: c.userId, fullName: p?.fullName ?? 'Deleted user', avatarUrl: p?.avatarUrl ?? null },
    };
  }
}

import type {
  AdminTransactionRow,
  Advertisement,
  AppNotification,
  Article,
  ArticleInteraction,
  ArticleReport,
  Category,
  Comment,
  PaymentTransaction,
  Subscription,
  SubscriptionPlan,
  User,
  UserProfile,
  NotificationMeta,
} from './entities';
import type {
  ArticleStatusEnum,
  NotificationChannelEnum,
  PaymentStatusEnum,
  ReportStatusEnum,
  RoleEnum,
  SubscriptionStatusEnum,
  TransactionTypeEnum,
} from './enums';
import type { PlatformStatisticsDTO } from './dto';

export interface UserListFilter {
  q?: string;
  role?: RoleEnum;
  banned?: boolean;
  sortBy?: 'createdAt' | 'email' | 'role' | 'fullName';
  order?: 'asc' | 'desc';
}

export interface IUserRepository {
  findById(id: number): User | null;
  findByEmail(email: string): User | null;
  create(email: string, passwordHash: string, role: RoleEnum, fullName: string): User;
  updatePasswordHash(userId: number, passwordHash: string): void;
  list(filter: UserListFilter): User[];
  updateRole(id: number, role: RoleEnum): void;
  setBanned(id: number, banned: boolean): void;
  saveProfile(profile: UserProfile): void;
  setPreferredCategories(userId: number, categoryIds: number[]): void;
  /** Readers following the author, loaded as User observers. */
  findSubscribersOf(authorId: number): User[];
  countFollowers(authorId: number): number;
  isFollowing(subscriberId: number, authorId: number): boolean;
  follow(subscriberId: number, authorId: number): void;
  unfollow(subscriberId: number, authorId: number): void;
  idsWithDigestEnabled(): number[];
  setLastDigestAt(userId: number, at: string | null): void;
  findAdmins(): User[];
}

export interface IArticleRepository {
  findById(id: number): Article | null;
  findPublished(): Article[];
  findPublishedByCategoryIds(categoryIds: number[]): Article[];
  findByAuthor(authorId: number, status?: ArticleStatusEnum): Article[];
  findArchived(page: number, size: number): Article[];
  findByIds(ids: number[]): Article[];
  insert(article: Article): Article;
  update(article: Article): void;
  delete(id: number): void;
  incrementViews(id: number): void;
  /** Marks every article of the author as non-premium; returns how many were changed. */
  clearPremiumByAuthor(authorId: number): number;
  adjustReactions(id: number, deltaLikes: number, deltaDislikes: number): void;
  slugExists(slug: string, exceptId?: number): boolean;
  getCommentCounts(articleIds: number[]): Map<number, number>;
  allTags(): { id: number; name: string }[];
  /** Loads tags / media / category ids into the supplied articles. */
  hydrate(articles: Article[]): Article[];
}

export interface IInteractionRepository {
  find(userId: number, articleId: number): ArticleInteraction | null;
  save(interaction: ArticleInteraction): void;
  create(userId: number, articleId: number): ArticleInteraction;
  listByUser(userId: number, kind: 'liked' | 'bookmarked' | 'viewed'): ArticleInteraction[];
}

export interface ICommentRepository {
  findByArticle(articleId: number): Comment[];
  findById(id: number): Comment | null;
  create(articleId: number, userId: number, text: string): Comment;
  delete(id: number): void;
  listRecent(limit: number): Comment[];
}

export interface ICategoryRepository {
  findAll(): Category[];
  findById(id: number): Category | null;
  create(name: string, slug: string, parentId: number | null): Category;
  update(category: Category): void;
  delete(id: number): void;
  slugExists(slug: string, exceptId?: number): boolean;
  countArticlesUsing(id: number): number;
}

export type NewPlan = {
  name: string;
  planType: SubscriptionPlan['planType'];
  price: number;
  durationDays: number;
  maxSeats: number;
  canAccessPremium: boolean;
  canDisableAds: boolean;
  isActive: boolean;
};

export interface ISubscriptionRepository {
  findAllPlans(includeInactive: boolean): SubscriptionPlan[];
  findPlanById(id: number): SubscriptionPlan | null;
  findById(id: number): Subscription | null;
  createPlan(plan: NewPlan): SubscriptionPlan;
  updatePlan(plan: SubscriptionPlan): void;
  findLatestByUser(userId: number): Subscription | null;
  findActiveByUser(userId: number): Subscription[];
  insert(userId: number, planId: number, status: SubscriptionStatusEnum, startDate: string, endDate: string): Subscription;
  save(sub: Subscription): void;
}

export interface NewTransaction {
  userId: number;
  subscriptionId: number | null;
  type: TransactionTypeEnum;
  amount: number;
  status: PaymentStatusEnum;
  gatewayTransactionId: string;
  lastFourDigits: string;
}

export interface IPaymentRepository {
  insert(tx: NewTransaction): PaymentTransaction;
  list(): AdminTransactionRow[];
  sumSuccessfulPayouts(userId: number): number;
}

export interface INotificationRepository {
  create(userId: number, channel: NotificationChannelEnum, title: string, message: string, meta?: NotificationMeta): AppNotification;
  listByUser(userId: number, limit: number): AppNotification[];
  findById(id: number): AppNotification | null;
  markRead(id: number): void;
  markAllRead(userId: number): void;
  unreadCount(userId: number): number;
  existsWithMarker(title: string, marker: string): boolean;
  deleteWithMarker(title: string, marker: string): void;
}

export type NewAd = Omit<Advertisement, 'id' | 'recordClick'>;

export interface IAdRepository {
  findActive(nowIso: string): Advertisement[];
  findAll(): Advertisement[];
  findById(id: number): Advertisement | null;
  create(ad: NewAd): Advertisement;
  update(ad: Advertisement): void;
  delete(id: number): void;
  incrementImpressions(ids: number[]): void;
  incrementClicks(id: number): void;
}

export interface IReportRepository {
  create(articleId: number, userId: number, reason: string): ArticleReport;
  list(status?: ReportStatusEnum): ArticleReport[];
  findById(id: number): ArticleReport | null;
  setStatus(id: number, status: ReportStatusEnum): void;
  existsFor(articleId: number, userId: number): boolean;
}

export interface IStatisticsRepository {
  compute(from: string | null, to: string | null): PlatformStatisticsDTO;
  authorTotals(authorId: number): { views: number; likes: number; dislikes: number; premiumViews: number; standardViews: number };
}

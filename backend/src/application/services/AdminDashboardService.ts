import type { PlatformStatisticsDTO, SubscriptionSummaryDTO, UserSummaryDTO } from '../../domain/dto';
import type { AdminTransactionRow, SubscriptionPlan, User } from '../../domain/entities';
import {
  ArticleStatusEnum,
  NotificationChannelEnum,
  PlanTypeEnum,
  ReportStatusEnum,
  RoleEnum,
} from '../../domain/enums';
import { badRequest, forbidden, notFound } from '../../domain/errors';
import type {
  IArticleRepository,
  ICommentRepository,
  INotificationRepository,
  IPaymentRepository,
  IReportRepository,
  IStatisticsRepository,
  ISubscriptionRepository,
  IUserRepository,
  NewPlan,
  UserListFilter,
} from '../../domain/repositories';
import { nowSql } from '../../domain/time';
import { toUserSummary } from './AuthService';
import type { NotificationService } from './NotificationService';
import { JOURNALIST_REQUEST_TITLE, requestMarker } from './ProfileService';
import type { SubscriptionService } from './SubscriptionService';

export interface AdminUserDTO extends UserSummaryDTO {
  journalistRequestPending: boolean;
  /** Journalist with an active subscription granting premium access (may own premium articles). */
  isPremiumJournalist: boolean;
  /** Current subscription (plan, state, end date) shown in the users table. */
  subscription: SubscriptionSummaryDTO;
}

export interface AdminReportDTO {
  id: number;
  reason: string;
  status: ReportStatusEnum;
  createdAt: string;
  reporter: { id: number; email: string; fullName: string };
  article: { id: number; title: string; status: ArticleStatusEnum; authorName: string; summary: string; isPremium: boolean } | null;
}

export type ReportAction = 'ARCHIVE' | 'DELETE';

export interface AdminCommentDTO {
  id: number;
  articleId: number;
  articleTitle: string;
  text: string;
  createdAt: string;
  userId: number;
  userName: string;
}

export class AdminDashboardService {
  constructor(
    private readonly users: IUserRepository,
    private readonly articles: IArticleRepository,
    private readonly reports: IReportRepository,
    private readonly comments: ICommentRepository,
    private readonly payments: IPaymentRepository,
    private readonly stats: IStatisticsRepository,
    private readonly subscriptions: ISubscriptionRepository,
    private readonly notifications: INotificationRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly notificationService: NotificationService,
  ) {}

  // ---- analytics / audit --------------------------------------------------

  getDashboardStatistics(from: string | null, to: string | null): PlatformStatisticsDTO {
    return this.stats.compute(from, to);
  }

  getTransactionHistory(): AdminTransactionRow[] {
    return this.payments.list();
  }

  // ---- users --------------------------------------------------------------

  getUsers(filter: UserListFilter): AdminUserDTO[] {
    return this.users.list(filter).map((u) => ({
      ...toUserSummary(u),
      isPremiumJournalist: this.holdsPremiumPlan(u),
      subscription: this.subscriptionService.summarize(this.subscriptionService.getCurrentSubscription(u.id)),
      journalistRequestPending:
        u.role === RoleEnum.READER && this.notifications.existsWithMarker(JOURNALIST_REQUEST_TITLE, requestMarker(u.id)),
    }));
  }

  private holdsPremiumPlan(u: User): boolean {
    if (u.role !== RoleEnum.JOURNALIST) return false;
    const sub = this.subscriptions.findLatestByUser(u.id);
    return !!sub && sub.isActive() && sub.endDate >= nowSql() && sub.canAccessPremium();
  }

  /**
   * Changes a user's subscription without a payment: `planId` assigns that plan, `null` cancels the active one.
   * The user is told about it through their notification channels.
   */
  changeUserSubscription(userId: number, planId: number | null): SubscriptionSummaryDTO {
    const target = this.requireUser(userId);
    const result = planId === null ? this.subscriptionService.adminCancel(userId) : this.subscriptionService.adminAssignPlan(userId, planId);
    this.notificationService.notifyUser(
      target,
      'Your subscription was changed',
      planId === null
        ? 'An administrator cancelled your subscription.'
        : `An administrator set your subscription to ${result.planName}.`,
      [NotificationChannelEnum.EMAIL, NotificationChannelEnum.PUSH],
      true,
      undefined,
      { kind: 'SUBSCRIPTION', data: { link: '/profile?tab=billing' } },
    );
    return result;
  }

  toggleUserBlock(actor: User, userId: number, banned?: boolean): UserSummaryDTO {
    const target = this.requireUser(userId);
    if (target.id === actor.id) throw forbidden('You cannot ban your own account');
    this.users.setBanned(userId, banned ?? !target.isBlocked);
    return toUserSummary(this.requireUser(userId));
  }

  /** Promote / demote. Moving a reader to JOURNALIST also closes their verification request. */
  changeRole(actor: User, userId: number, role: RoleEnum): UserSummaryDTO {
    if (![RoleEnum.READER, RoleEnum.JOURNALIST, RoleEnum.ADMIN].includes(role)) throw badRequest('Invalid role');
    const target = this.requireUser(userId);
    if (target.id === actor.id) throw forbidden('You cannot change your own role');
    if (target.role !== role) {
      // A non-journalist cannot own premium articles.
      if (target.role === RoleEnum.JOURNALIST) this.articles.clearPremiumByAuthor(userId);
      this.users.updateRole(userId, role);
      this.notifications.deleteWithMarker(JOURNALIST_REQUEST_TITLE, requestMarker(userId));
      if (role === RoleEnum.JOURNALIST) {
        this.notifications.create(
          userId,
          NotificationChannelEnum.PUSH,
          'You are now a journalist',
          'Your verification request was approved. The Journalist Studio is now available.',
          { kind: 'JOURNALIST', data: { link: '/studio' } },
        );
      }
    }
    return toUserSummary(this.requireUser(userId));
  }

  // ---- journalist verification (admin-only finalisation) --------------------

  listJournalistRequests(): AdminUserDTO[] {
    return this.getUsers({ sortBy: 'createdAt', order: 'asc' }).filter((u) => u.journalistRequestPending);
  }

  approveJournalistRequest(actor: User, userId: number): UserSummaryDTO {
    this.requirePending(userId);
    return this.changeRole(actor, userId, RoleEnum.JOURNALIST);
  }

  rejectJournalistRequest(userId: number): UserSummaryDTO {
    const target = this.requirePending(userId);
    this.notifications.deleteWithMarker(JOURNALIST_REQUEST_TITLE, requestMarker(userId));
    this.notifications.create(
      userId,
      NotificationChannelEnum.PUSH,
      'Journalist verification declined',
      'Your request was reviewed and declined by an administrator. You may apply again later.',
      { kind: 'JOURNALIST' },
    );
    return toUserSummary(target);
  }

  private requirePending(userId: number): User {
    const target = this.requireUser(userId);
    const pending =
      target.role === RoleEnum.READER && this.notifications.existsWithMarker(JOURNALIST_REQUEST_TITLE, requestMarker(userId));
    if (!pending) throw badRequest('This user has no pending journalist verification request');
    return target;
  }

  // ---- moderation ---------------------------------------------------------

  listReports(status?: ReportStatusEnum): AdminReportDTO[] {
    return this.reports.list(status).map((r) => {
      const article = this.articles.findById(r.articleId);
      const reporter = this.users.findById(r.userId);
      const author = article ? this.users.findById(article.authorId) : null;
      return {
        id: r.id,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt,
        reporter: {
          id: r.userId,
          email: reporter?.email ?? 'deleted',
          fullName: reporter?.profile?.fullName ?? 'Deleted user',
        },
        article: article
          ? {
              id: article.id,
              title: article.title,
              status: article.status,
              authorName: author?.profile?.fullName ?? 'Unknown',
              summary: article.summary,
              isPremium: article.isPremium,
            }
          : null,
      };
    });
  }

  /** DISMISSED = false report. RESOLVED may also force-archive or delete the violating article. */
  resolveReport(id: number, status: ReportStatusEnum, action?: ReportAction): { status: ReportStatusEnum; action?: ReportAction } {
    const report = this.reports.findById(id);
    if (!report) throw notFound('Report not found');
    if (status !== ReportStatusEnum.RESOLVED && status !== ReportStatusEnum.DISMISSED) {
      throw badRequest('Status must be RESOLVED or DISMISSED');
    }
    if (action && status !== ReportStatusEnum.RESOLVED) throw badRequest('An action is only allowed when resolving');
    if (action === 'ARCHIVE') {
      const article = this.articles.findById(report.articleId);
      if (article) {
        article.archive();
        this.articles.update(article);
      }
    }
    if (action === 'DELETE') {
      // Reports of the deleted article disappear with it (ON DELETE CASCADE).
      this.articles.delete(report.articleId);
      return { status, action };
    }
    this.reports.setStatus(id, status);
    return { status, action };
  }

  listComments(limit = 50): AdminCommentDTO[] {
    return this.comments.listRecent(limit).map((c) => ({
      id: c.id,
      articleId: c.articleId,
      articleTitle: this.articles.findById(c.articleId)?.title ?? '(deleted)',
      text: c.text,
      createdAt: c.createdAt,
      userId: c.userId,
      userName: this.users.findById(c.userId)?.profile?.fullName ?? 'Deleted user',
    }));
  }

  // ---- subscription plans -------------------------------------------------

  listPlans(): SubscriptionPlan[] {
    return this.subscriptions.findAllPlans(true);
  }

  createPlan(input: Partial<NewPlan>): SubscriptionPlan {
    return this.subscriptions.createPlan(this.validatePlan(input, null));
  }

  updatePlan(id: number, patch: Partial<NewPlan>): SubscriptionPlan {
    const plan = this.subscriptions.findPlanById(id);
    if (!plan) throw notFound('Plan not found');
    Object.assign(plan, this.validatePlan(patch, plan));
    this.subscriptions.updatePlan(plan);
    return plan;
  }

  private validatePlan(input: Partial<NewPlan>, base: SubscriptionPlan | null): NewPlan {
    const merged: NewPlan = {
      name: input.name ?? base?.name ?? '',
      planType: input.planType ?? base?.planType ?? PlanTypeEnum.PREMIUM,
      price: input.price ?? base?.price ?? 0,
      durationDays: input.durationDays ?? base?.durationDays ?? 30,
      maxSeats: input.maxSeats ?? base?.maxSeats ?? 1,
      canAccessPremium: input.canAccessPremium ?? base?.canAccessPremium ?? false,
      canDisableAds: input.canDisableAds ?? base?.canDisableAds ?? false,
      isActive: input.isActive ?? base?.isActive ?? true,
    };
    if (!String(merged.name).trim()) throw badRequest('Plan name is required');
    if (!Object.values(PlanTypeEnum).includes(merged.planType)) throw badRequest('Invalid plan type');
    if (!(Number(merged.price) >= 0)) throw badRequest('Price must be zero or positive');
    if (!(Number(merged.durationDays) > 0)) throw badRequest('Duration must be at least one day');
    if (!(Number(merged.maxSeats) >= 1)) throw badRequest('At least one seat is required');
    return { ...merged, price: Number(merged.price), durationDays: Number(merged.durationDays), maxSeats: Number(merged.maxSeats) };
  }

  private requireUser(id: number): User {
    const u = this.users.findById(id);
    if (!u) throw notFound('User not found');
    return u;
  }
}

import {
  AdPlacementEnum,
  ArticleStatusEnum,
  MediaTypeEnum,
  NotificationChannelEnum,
  PaymentStatusEnum,
  PlanTypeEnum,
  ReportStatusEnum,
  RoleEnum,
  TransactionTypeEnum,
} from './enums';
import type { IObserver, ISubject, ISubscriptionState } from './patterns';

export interface MediaItem {
  id?: number;
  url: string;
  type: MediaTypeEnum;
  caption: string | null;
}

/** SCHEDULED: daily at a chosen hour. ON_LOGIN: on every sign-in. MANUAL: only when the reader presses the button. */
export type DigestMode = 'SCHEDULED' | 'ON_LOGIN' | 'MANUAL';
export const DIGEST_MODES: readonly DigestMode[] = ['SCHEDULED', 'ON_LOGIN', 'MANUAL'];

export class UserProfile {
  constructor(
    public userId: number,
    public fullName: string,
    public bio: string | null,
    public avatarUrl: string | null,
    public specialization: string | null,
    public isEmailSubscribed: boolean,
    public isPushEnabled: boolean,
    public isDailyDigestEnabled: boolean,
    public pushToken: string | null,
    /** When the digest is delivered: at a chosen hour, on every sign-in, or only on demand. */
    public digestMode: DigestMode = 'SCHEDULED',
    /** Hour of day (0-23, in `timezone`) for the SCHEDULED mode. */
    public digestHour: number = 8,
    /** IANA time zone the digest hour refers to (e.g. "Europe/Kyiv"). */
    public timezone: string = 'UTC',
    /** UTC timestamp of the last digest run for this reader. */
    public lastDigestAt: string | null = null,
    /** Minute (0-59) of `digestHour` for the SCHEDULED mode. */
    public digestMinute: number = 0,
  ) {}

  updateProfile(fullName: string | undefined, bio: string | null | undefined, avatarUrl: string | null | undefined): void {
    if (fullName !== undefined) this.fullName = fullName;
    if (bio !== undefined) this.bio = bio;
    if (avatarUrl !== undefined) this.avatarUrl = avatarUrl;
  }

  updateNotificationSettings(email: boolean, push: boolean, digest: boolean): void {
    this.isEmailSubscribed = email;
    this.isPushEnabled = push;
    this.isDailyDigestEnabled = digest;
  }
}

export type UpdateHandler = (observer: User, article: Article) => void;

/**
 * User is the Subject (a journalist, to whom readers attach through
 * author_subscriptions) and the Observer (a reader being notified).
 */
export class User implements ISubject, IObserver {
  public subscribers: IObserver[] = [];
  public profile: UserProfile | null = null;
  public preferredCategoryIds: number[] = [];
  public viewedArticleIds: number[] = [];
  private updateHandler: UpdateHandler | null = null;

  constructor(
    public id: number,
    public email: string,
    public passwordHash: string,
    public role: RoleEnum,
    public isBlocked: boolean,
    public createdAt: string,
  ) {}

  get username(): string {
    return this.email.split('@')[0] ?? this.email;
  }

  getProfile(): UserProfile | null {
    return this.profile;
  }

  hasRole(role: RoleEnum): boolean {
    return this.role === role;
  }

  getPreferredCategoryIds(): number[] {
    return this.preferredCategoryIds;
  }

  getViewedArticleIds(): number[] {
    return this.viewedArticleIds;
  }

  /** Injects the application-level reaction used when this user, as an observer, is updated. */
  setUpdateHandler(handler: UpdateHandler): void {
    this.updateHandler = handler;
  }

  attach(observer: IObserver): void {
    if (!this.subscribers.includes(observer)) this.subscribers.push(observer);
  }

  detach(observer: IObserver): void {
    this.subscribers = this.subscribers.filter((s) => s !== observer);
  }

  notifyObservers(article: Article): void {
    for (const observer of this.subscribers) observer.update(article);
  }

  update(article: Article): void {
    this.updateHandler?.(this, article);
  }
}

export class Article {
  constructor(
    public id: number,
    public authorId: number,
    public categoryId: number,
    public title: string,
    public slug: string,
    public summary: string,
    public content: string,
    public isPremium: boolean,
    public isBreaking: boolean,
    public status: ArticleStatusEnum,
    public viewsCount: number,
    public likesCount: number,
    public dislikesCount: number,
    public publishedAt: string | null,
    public createdAt: string,
    public categoryIds: number[] = [],
    public tags: string[] = [],
    public media: MediaItem[] = [],
  ) {}

  getSummary(): string {
    return this.summary || this.content.slice(0, 200);
  }

  incrementViews(): void {
    this.viewsCount += 1;
  }

  rateArticle(_userId: number, isLike: boolean): void {
    if (isLike) this.likesCount += 1;
    else this.dislikesCount += 1;
  }

  archive(): void {
    this.status = ArticleStatusEnum.ARCHIVED;
  }

  isPublished(): boolean {
    return this.status === ArticleStatusEnum.PUBLISHED;
  }
}

export class ArticleInteraction {
  constructor(
    public id: number,
    public userId: number,
    public articleId: number,
    public isLiked: boolean,
    public isDisliked: boolean,
    public isBookmarked: boolean,
    public viewedAt: string,
  ) {}

  toggleLike(): void {
    this.isLiked = !this.isLiked;
    if (this.isLiked) this.isDisliked = false;
  }

  toggleDislike(): void {
    this.isDisliked = !this.isDisliked;
    if (this.isDisliked) this.isLiked = false;
  }

  toggleBookmark(): void {
    this.isBookmarked = !this.isBookmarked;
  }

  markViewed(): void {
    this.viewedAt = new Date().toISOString().replace('T', ' ').slice(0, 19);
  }
}

export class Comment {
  constructor(
    public id: number,
    public articleId: number,
    public userId: number,
    public text: string,
    public createdAt: string,
  ) {}

  edit(newText: string): void {
    this.text = newText;
  }
}

export class Category {
  constructor(
    public id: number,
    public name: string,
    public slug: string,
    public parentId: number | null,
  ) {}
}

export class SubscriptionPlan {
  constructor(
    public id: number,
    public name: string,
    public planType: PlanTypeEnum,
    public price: number,
    public durationDays: number,
    public maxSeats: number,
    public canAccessPremium: boolean,
    public canDisableAds: boolean,
    public isActive: boolean,
  ) {}

  isCorporate(): boolean {
    return this.planType === PlanTypeEnum.CORPORATE;
  }
}

/** Subscription delegates its behaviour to the current ISubscriptionState (State pattern). */
export class Subscription {
  constructor(
    public id: number,
    public userId: number,
    public plan: SubscriptionPlan,
    private state: ISubscriptionState,
    public startDate: string,
    public endDate: string,
  ) {}

  get planId(): number {
    return this.plan.id;
  }

  setState(state: ISubscriptionState): void {
    this.state = state;
  }

  getState(): ISubscriptionState {
    return this.state;
  }

  getStateName(): string {
    return this.state.getStateName();
  }

  isActive(): boolean {
    return this.state.getStateName() === 'ACTIVE';
  }

  canAccessPremium(): boolean {
    return this.state.canAccessPremiumContent(this.plan);
  }

  canDisableAds(): boolean {
    return this.state.canDisableAds(this.plan);
  }

  cancel(): void {
    this.state.cancel(this);
  }

  expire(): void {
    this.state.handleExpiration(this);
  }
}

export class PaymentTransaction {
  constructor(
    public id: number,
    public userId: number,
    public subscriptionId: number | null,
    public type: TransactionTypeEnum,
    public amount: number,
    public status: PaymentStatusEnum,
    public gatewayTransactionId: string,
    public lastFourDigits: string,
    public createdAt: string,
  ) {}

  getMaskedCard(): string {
    return `**** **** **** ${this.lastFourDigits}`;
  }
}

export interface AdminTransactionRow extends PaymentTransaction {
  userEmail: string;
  planName: string | null;
}

export class Advertisement {
  constructor(
    public id: number,
    public advertiserName: string,
    public title: string,
    public imageUrl: string,
    public targetUrl: string,
    public placement: AdPlacementEnum,
    public categoryId: number | null,
    public impressionsCount: number,
    public clicksCount: number,
    public isActive: boolean,
    public startDate: string,
    public endDate: string,
  ) {}

  recordClick(): void {
    this.clicksCount += 1;
  }
}

/** A story shown inside a notification (digest list, article alert). */
export interface NotificationStory {
  id: number;
  title: string;
  thumbnail: string | null;
}

/** Structured payload of a notification: where it leads and which stories it is about. */
export interface NotificationData {
  /** Route inside the web app (e.g. "/article/12", "/profile?tab=billing"). */
  link?: string;
  stories?: NotificationStory[];
}

export type NotificationKind =
  | 'ARTICLE'
  | 'BREAKING'
  | 'DIGEST'
  | 'TEAM_INVITE'
  | 'TEAM'
  | 'STUDENT'
  | 'SUBSCRIPTION'
  | 'JOURNALIST'
  | 'GENERAL';

export interface NotificationMeta {
  kind: NotificationKind;
  data?: NotificationData;
}

export class AppNotification {
  constructor(
    public id: number,
    public userId: number,
    public channel: NotificationChannelEnum,
    public title: string,
    public message: string,
    public isRead: boolean,
    public createdAt: string,
    /** What the notification is about (drives the icon and behaviour in the bell). */
    public kind: NotificationKind = 'GENERAL',
    public data: NotificationData | null = null,
  ) {}
}

export class ArticleReport {
  constructor(
    public id: number,
    public articleId: number,
    public userId: number,
    public reason: string,
    public status: ReportStatusEnum,
    public createdAt: string,
  ) {}
}

export { MediaTypeEnum };

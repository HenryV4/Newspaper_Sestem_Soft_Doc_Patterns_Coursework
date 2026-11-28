export type Role = 'GUEST' | 'READER' | 'JOURNALIST' | 'ADMIN';
export type ArticleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type MediaType = 'IMAGE' | 'VIDEO';
export type AdPlacement = 'TOP_BANNER' | 'SIDEBAR' | 'IN_ARTICLE';
export type Strategy = 'latest' | 'popular' | 'personalized';
export type PlanType = 'FREE' | 'NO_ADS' | 'PREMIUM' | 'STUDENT' | 'CORPORATE';

export interface UserSummary {
  id: number;
  email: string;
  role: Role;
  isBanned: boolean;
  fullName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface SubscriptionSummary {
  id: number | null;
  planId: number | null;
  planName: string;
  planType: PlanType;
  state: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'NONE';
  startDate: string | null;
  endDate: string | null;
  canAccessPremium: boolean;
  canDisableAds: boolean;
}

export interface AuthResponse {
  token: string;
  user: UserSummary;
  subscription: SubscriptionSummary;
}

export interface Article {
  id: number;
  title: string;
  slug: string;
  summary: string;
  content: string;
  isPremium: boolean;
  isBreaking: boolean;
  isPaywalled: boolean;
  status: ArticleStatus;
  viewsCount: number;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  publishedAt: string | null;
  createdAt: string;
  author: { id: number; fullName: string; avatarUrl: string | null; specialization: string | null };
  categoryId: number;
  categoryName: string;
  categoryIds: number[];
  tags: string[];
  media: { id: number; url: string; type: MediaType; caption: string | null }[];
  thumbnail: string | null;
  interaction: { isLiked: boolean; isDisliked: boolean; isBookmarked: boolean } | null;
}

export interface CommentItem {
  id: number;
  articleId: number;
  text: string;
  createdAt: string;
  user: { id: number; fullName: string; avatarUrl: string | null };
}

export interface ArticleDetail {
  article: Article;
  comments: CommentItem[];
  isFollowingAuthor: boolean;
  followersCount: number;
}

export interface FeedResult {
  items: Article[];
  total: number;
  page: number;
  pageSize: number;
  strategy: Strategy;
}

export interface CategoryNode {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  articleCount: number;
  children: CategoryNode[];
}

export type AdFormat = 'square' | 'rectangular';

export interface Ad {
  id: number;
  advertiserName: string;
  title: string;
  imageUrl: string;
  targetUrl: string;
  placement: AdPlacement;
  format: AdFormat;
  categoryId: number | null;
  impressionsCount: number;
  clicksCount: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
}

export interface Plan {
  id: number;
  name: string;
  planType: PlanType;
  price: number;
  durationDays: number;
  maxSeats: number;
  canAccessPremium: boolean;
  canDisableAds: boolean;
  isActive: boolean;
}

export type StudentStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface StudentVerificationStatus {
  status: StudentStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  documentName: string | null;
  /** While APPROVED: until when the Student plan can be bought / renewed. */
  validUntil: string | null;
}

/** Personal subscription offers: win-back discount after expiry + student verification state. */
export interface SubscriptionOffers {
  expiredDiscount: { percent: number; validUntil: string } | null;
  student: StudentVerificationStatus;
}

export interface AdminStudentVerification {
  id: number;
  status: Exclude<StudentStatus, 'NONE'>;
  submittedAt: string;
  reviewedAt: string | null;
  rejectReason: string | null;
  documentName: string | null;
  mimeType: string;
  user: { id: number; email: string; fullName: string };
}

export interface TeamMember {
  userId: number;
  email: string;
  fullName: string;
  joinedAt: string;
}

export interface TeamInvitationItem {
  id: number;
  email: string;
  createdAt: string;
  expiresAt: string;
}

export interface TeamOverview {
  /** Set only for the owner of an active Corporate Team subscription (the only one who may invite). */
  owner: { planName: string; endDate: string; seatLimit: number; members: TeamMember[]; invitations: TeamInvitationItem[] } | null;
  membership: { ownerName: string; ownerEmail: string; planName: string; endDate: string } | null;
}

export interface InvitationView {
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  inviteeEmail: string;
  ownerName: string;
  ownerEmail: string;
  planName: string;
  expiresAt: string;
  /** The reader's own active plan that joining the team would replace. */
  replacesPlan: string | null;
}

export type NotificationKind = 'ARTICLE' | 'BREAKING' | 'DIGEST' | 'TEAM_INVITE' | 'TEAM' | 'STUDENT' | 'SUBSCRIPTION' | 'JOURNALIST' | 'GENERAL';

/** A story shown inside a notification (digest list, article alert). */
export interface NotificationStory {
  id: number;
  title: string;
  thumbnail: string | null;
}

export interface NotificationItem {
  id: number;
  userId: number;
  channel: 'EMAIL' | 'PUSH';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  kind: NotificationKind;
  /** Where the notification leads (an app route) and the stories it is about. */
  data: { link?: string; stories?: NotificationStory[] } | null;
}

export type DigestMode = 'SCHEDULED' | 'ON_LOGIN' | 'MANUAL';

export interface Profile {
  user: UserSummary;
  bio: string | null;
  specialization: string | null;
  isEmailSubscribed: boolean;
  isPushEnabled: boolean;
  isDailyDigestEnabled: boolean;
  /** SCHEDULED = at `digestHour` o'clock in `timezone`; ON_LOGIN = on every sign-in; MANUAL = only on demand. */
  digestMode: DigestMode;
  digestHour: number;
  digestMinute: number;
  timezone: string;
  lastDigestAt: string | null;
  preferredCategoryIds: number[];
  subscription: SubscriptionSummary;
  journalistRequestPending: boolean;
}

export interface Library {
  bookmarks: Article[];
  liked: Article[];
  history: Article[];
}

export interface AuthorProfile {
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
  articles: Article[];
}

export interface Earnings {
  totalViews: number;
  totalLikes: number;
  totalDislikes: number;
  grossEarnings: number;
  paidOut: number;
  available: number;
  minPayout: number;
  rates: { perView: number; perPremiumView: number; perLike: number };
}

export interface CardInput {
  cardNumber: string;
  expiryMonth: number;
  expiryYear: number;
  cvv: string;
  cardHolder: string;
}

export interface ArticleInput {
  title: string;
  summary: string;
  content: string;
  preset: 'STANDARD' | 'BREAKING' | 'PREMIUM';
  isPremium: boolean;
  isBreaking: boolean;
  categoryId: number;
  secondaryCategoryIds: number[];
  tags: string[];
  media: { url: string; type: MediaType; caption: string }[];
  status: ArticleStatus;
}

export interface PlatformStatistics {
  totalRevenue: number;
  dailyRevenueChart: Record<string, number>;
  activeSubscriptions: number;
  usersGrowthChart: Record<string, number>;
  totalUsers: number;
  totalPublishedArticles: number;
  totalViews: number;
  pendingReports: number;
  topCategories: { id: number; name: string; articleCount: number; views: number }[];
}

export interface AdminUser extends UserSummary {
  journalistRequestPending: boolean;
  /** Journalist whose active subscription grants premium access. */
  isPremiumJournalist: boolean;
  subscription: SubscriptionSummary;
}

export interface DemoAccount {
  email: string;
  password: string;
  fullName: string;
  role: Role;
  isBanned: boolean;
  label: string;
  planName: string;
  planType: PlanType;
  subscriptionState: string;
  canAccessPremium: boolean;
  /** A real account of the developer: only the e-mail is filled in, the password is typed by hand. */
  isOwn: boolean;
}

export interface AdminReport {
  id: number;
  reason: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  createdAt: string;
  reporter: { id: number; email: string; fullName: string };
  article: { id: number; title: string; status: ArticleStatus; authorName: string; summary: string; isPremium: boolean } | null;
}

export interface AdminComment {
  id: number;
  articleId: number;
  articleTitle: string;
  text: string;
  createdAt: string;
  userId: number;
  userName: string;
}

export interface Transaction {
  id: number;
  userId: number;
  userEmail: string;
  subscriptionId: number | null;
  planName: string | null;
  type: 'SUBSCRIPTION' | 'PAYOUT';
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  gatewayTransactionId: string;
  lastFourDigits: string;
  maskedCard: string;
  createdAt: string;
}

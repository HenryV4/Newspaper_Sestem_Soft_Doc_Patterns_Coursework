import { ArticleStatusEnum, MediaTypeEnum, RoleEnum } from './enums';

export interface CardDTO {
  cardNumber: string;
  expiryMonth: number;
  expiryYear: number;
  cvv: string;
  cardHolder: string;
}

export interface PlatformStatisticsDTO {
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

export interface UserSummaryDTO {
  id: number;
  email: string;
  role: RoleEnum;
  isBanned: boolean;
  fullName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface SubscriptionSummaryDTO {
  id: number | null;
  planId: number | null;
  planName: string;
  planType: string;
  state: string;
  startDate: string | null;
  endDate: string | null;
  canAccessPremium: boolean;
  canDisableAds: boolean;
}

export interface AuthResponseDTO {
  token: string;
  user: UserSummaryDTO;
  subscription: SubscriptionSummaryDTO;
}

export interface MediaInputDTO {
  url: string;
  type: MediaTypeEnum;
  caption?: string | null;
}

export type ArticlePreset = 'STANDARD' | 'BREAKING' | 'PREMIUM';

export interface ArticleInputDTO {
  title: string;
  summary?: string;
  content: string;
  preset?: ArticlePreset;
  isPremium?: boolean;
  isBreaking?: boolean;
  categoryId: number;
  secondaryCategoryIds?: number[];
  tags?: string[];
  media?: MediaInputDTO[];
  status?: ArticleStatusEnum;
}

export interface ArticleDTO {
  id: number;
  title: string;
  slug: string;
  summary: string;
  content: string;
  isPremium: boolean;
  isBreaking: boolean;
  isPaywalled: boolean;
  status: ArticleStatusEnum;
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
  media: { id: number; url: string; type: MediaTypeEnum; caption: string | null }[];
  thumbnail: string | null;
  interaction: { isLiked: boolean; isDisliked: boolean; isBookmarked: boolean } | null;
}

export interface CommentDTO {
  id: number;
  articleId: number;
  text: string;
  createdAt: string;
  user: { id: number; fullName: string; avatarUrl: string | null };
}

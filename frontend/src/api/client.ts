import axios, { AxiosError } from 'axios';
import type {
  Ad,
  AdFormat,
  AdminComment,
  AdminStudentVerification,
  AdminReport,
  AdminUser,
  Article,
  ArticleDetail,
  ArticleInput,
  ArticleStatus,
  AuthResponse,
  AuthorProfile,
  CardInput,
  CategoryNode,
  DemoAccount,
  CommentItem,
  Earnings,
  FeedResult,
  Library,
  MediaType,
  NotificationItem,
  PlatformStatistics,
  Plan,
  Profile,
  Role,
  InvitationView,
  DigestMode,
  Strategy,
  StudentVerificationStatus,
  SubscriptionOffers,
  TeamInvitationItem,
  TeamOverview,
  SubscriptionSummary,
  Transaction,
  UserSummary,
} from './types';

export const TOKEN_KEY = 'np_token';
export const AUTH_EXPIRED_EVENT = 'auth:expired';

export const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

// Every request carries the stored JWT automatically.
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired token or a freshly banned account ends the session everywhere.
http.interceptors.response.use(
  (r) => r,
  (error: AxiosError<{ error?: { message?: string } }>) => {
    const status = error.response?.status;
    const message = error.response?.data?.error?.message ?? '';
    const hadToken = !!localStorage.getItem(TOKEN_KEY);
    if (hadToken && (status === 401 || (status === 403 && /banned/i.test(message)))) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: message }));
    }
    return Promise.reject(error);
  },
);

export function errorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as { error?: { message?: string } } | undefined;
    return data?.error?.message ?? (e.response ? `Request failed (${e.response.status})` : 'Cannot reach the server');
  }
  return e instanceof Error ? e.message : 'Unexpected error';
}

const get = <T>(url: string, params?: object) => http.get<T>(url, { params }).then((r) => r.data);
const post = <T>(url: string, body?: object) => http.post<T>(url, body).then((r) => r.data);
const put = <T>(url: string, body?: object) => http.put<T>(url, body).then((r) => r.data);
const patch = <T>(url: string, body?: object) => http.patch<T>(url, body).then((r) => r.data);
const del = (url: string) => http.delete(url).then(() => undefined);

export interface NewAd {
  format: AdFormat;
  /** Ad description / title / alt text. */
  description: string;
  targetUrl: string;
  /** Banner image as a base64 data URL. */
  imageData: string;
  endDate?: string;
}

export interface FeedQuery {
  strategy?: Strategy;
  categoryId?: number;
  tag?: string;
  search?: string;
  breaking?: boolean;
  page?: number;
  pageSize?: number;
}

export const api = {
  // auth
  login: (email: string, password: string) => post<AuthResponse>('/auth/login', { email, password }),
  changePassword: (currentPassword: string, newPassword: string) => put<{ message: string }>('/auth/password', { currentPassword, newPassword }),
  register: (email: string, password: string, fullName: string) => post<AuthResponse>('/auth/register', { email, password, fullName }),
  demoAccounts: () => get<DemoAccount[]>('/auth/demo-accounts'),
  me: () => get<UserSummary & { subscription: SubscriptionSummary }>('/auth/me'),

  // news
  feed: (q: FeedQuery) => get<FeedResult>('/articles', q),
  article: (id: number) => get<ArticleDetail>(`/articles/${id}`),
  interact: (id: number, type: 'LIKE' | 'DISLIKE' | 'BOOKMARK') =>
    post<{ isLiked: boolean; isDisliked: boolean; isBookmarked: boolean; likesCount: number; dislikesCount: number }>(`/articles/${id}/interact`, { type }),
  addComment: (id: number, text: string) => post<CommentItem>(`/articles/${id}/comments`, { text }),
  deleteComment: (id: number) => del(`/comments/${id}`),
  report: (id: number, reason: string) => post<{ message: string }>(`/articles/${id}/report`, { reason }),
  categoryTree: () => get<CategoryNode[]>('/categories/tree'),
  tags: () => get<{ id: number; name: string }[]>('/tags'),
  ads: (format: AdFormat, categoryId?: number) => get<Ad[]>('/ads/active', { format, categoryId }),
  adClick: (id: number) => post<void>(`/ads/${id}/click`),

  // authors & notifications
  author: (id: number) => get<AuthorProfile>(`/authors/${id}`),
  toggleFollow: (id: number) => post<{ isFollowing: boolean; subscribersCount: number }>(`/authors/${id}/subscribe`),
  notifications: () => get<{ items: NotificationItem[]; unreadCount: number }>('/notifications'),
  markRead: (id: number) => patch<NotificationItem>(`/notifications/${id}/read`),
  markAllRead: () => patch<{ unreadCount: number }>('/notifications/read-all'),
  digest: () => post<{ delivered: boolean; articles: Article[]; unreadCount: number }>('/notifications/digest'),

  // profile & subscriptions
  profile: () => get<Profile>('/profile'),
  updateProfile: (body: Partial<{ fullName: string; bio: string | null; avatarUrl: string | null; isEmailSubscribed: boolean; isPushEnabled: boolean; isDailyDigestEnabled: boolean; digestMode: DigestMode; digestHour: number; digestMinute: number; timezone: string }>) =>
    put<Profile>('/profile', body),
  updatePreferences: (categoryIds: number[]) => put<Profile>('/profile/preferences', { categoryIds }),
  requestJournalist: () => post<{ message: string }>('/profile/request-journalist'),
  library: () => get<Library>('/profile/library'),
  plans: () => get<Plan[]>('/subscriptions/plans'),
  currentSubscription: () => get<SubscriptionSummary>('/subscriptions/current'),
  checkout: (planId: number, card?: CardInput) => post<SubscriptionSummary>('/subscriptions/checkout', { planId, card }),
  offers: () => get<SubscriptionOffers>('/subscriptions/offers'),
  /** Uploads a student document (PDF / JPEG / PNG) as the raw body for admin review. */
  uploadStudentDocument: (file: File) =>
    http
      .post<StudentVerificationStatus>('/subscriptions/student-verification', file, {
        headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
      })
      .then((r) => r.data),
  // corporate team
  team: () => get<TeamOverview>('/team'),
  inviteMember: (email: string) => post<TeamInvitationItem>('/team/invitations', { email }),
  cancelInvitation: (id: number) => del(`/team/invitations/${id}`),
  removeMember: (userId: number) => del(`/team/members/${userId}`),
  myInvitations: () => get<InvitationView[]>('/team/my-invitations'),
  invitation: (token: string) => get<InvitationView>(`/team/invitations/${token}`),
  acceptInvitation: (token: string) => post<SubscriptionSummary>(`/team/invitations/${token}/accept`),
  declineInvitation: (token: string) => post<unknown>(`/team/invitations/${token}/decline`),
  cancelSubscription: () => post<SubscriptionSummary>('/subscriptions/cancel'),
  simulateExpire: () => post<SubscriptionSummary>('/subscriptions/simulate-expire'),

  // journalist
  myArticles: (status?: ArticleStatus) => get<Article[]>('/journalist/articles', { status }),
  /** Uploads a photo / video as the raw body; returns the stored file's URL and media type. */
  uploadMedia: (file: File) =>
    http
      .post<{ url: string; type: MediaType }>('/journalist/media', file, { headers: { 'Content-Type': file.type } })
      .then((r) => r.data),
  createArticle: (b: ArticleInput) => post<Article>('/journalist/articles', b),
  updateArticle: (id: number, b: ArticleInput) => put<Article>(`/journalist/articles/${id}`, b),
  deleteArticle: (id: number) => del(`/journalist/articles/${id}`),
  earnings: () => get<Earnings>('/journalist/earnings'),
  payout: (amount: number, card: CardInput) => post<{ transactionId: string; earnings: Earnings }>('/journalist/payout', { amount, card }),

  // admin
  statistics: () => get<PlatformStatistics>('/admin/statistics'),
  adminUsers: (q: { q?: string; role?: Role; banned?: boolean; sortBy?: string; order?: string }) => get<AdminUser[]>('/admin/users', q),
  setRole: (id: number, role: Role) => patch<UserSummary>(`/admin/users/${id}/role`, { role }),
  setUserSubscription: (id: number, planId: number | null) => patch<SubscriptionSummary>(`/admin/users/${id}/subscription`, { planId }),
  setBan: (id: number, banned: boolean) => patch<UserSummary>(`/admin/users/${id}/ban`, { banned }),
  journalistRequests: () => get<AdminUser[]>('/admin/journalist-requests'),
  approveJournalist: (userId: number) => post<UserSummary>(`/admin/journalist-requests/${userId}/approve`),
  rejectJournalist: (userId: number) => post<UserSummary>(`/admin/journalist-requests/${userId}/reject`),
  reports: (status?: string) => get<AdminReport[]>('/admin/reports', { status }),
  resolveReport: (id: number, status: 'RESOLVED' | 'DISMISSED', action?: 'ARCHIVE' | 'DELETE') => patch<unknown>(`/admin/reports/${id}`, { status, action }),
  adminComments: () => get<AdminComment[]>('/admin/comments'),
  createCategory: (name: string, parentId: number | null) => post<unknown>('/admin/categories', { name, parentId }),
  updateCategory: (id: number, body: { name?: string; parentId?: number | null }) => patch<unknown>(`/admin/categories/${id}`, body),
  deleteCategory: (id: number) => del(`/admin/categories/${id}`),
  studentVerifications: (status?: string) => get<AdminStudentVerification[]>('/admin/student-verifications', { status }),
  /** The private document, fetched with the admin's token (a plain link could not carry it). */
  studentDocument: (id: number) =>
    http.get<Blob>(`/admin/student-verifications/${id}/document`, { responseType: 'blob' }).then((r) => r.data),
  approveStudent: (id: number) => post<AdminStudentVerification>(`/admin/student-verifications/${id}/approve`),
  rejectStudent: (id: number, reason: string) => post<AdminStudentVerification>(`/admin/student-verifications/${id}/reject`, { reason }),
  adminPlans: () => get<Plan[]>('/admin/plans'),
  createPlan: (b: Partial<Plan>) => post<Plan>('/admin/plans', b),
  updatePlan: (id: number, b: Partial<Plan>) => patch<Plan>(`/admin/plans/${id}`, b),
  adminAds: () => get<Ad[]>('/admin/ads'),
  createAd: (b: NewAd) => post<Ad>('/admin/ads', b),
  deleteAd: (id: number) => del(`/admin/ads/${id}`),
  updateAd: (id: number, b: Partial<Ad>) => patch<Ad>(`/admin/ads/${id}`, b),
  transactions: () => get<Transaction[]>('/admin/transactions'),
};

export type { Article };

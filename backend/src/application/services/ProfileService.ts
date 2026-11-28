import type { ArticleDTO, SubscriptionSummaryDTO, UserSummaryDTO } from '../../domain/dto';
import { DIGEST_MODES, type DigestMode } from '../../domain/entities';
import type { User } from '../../domain/entities';
import { NotificationChannelEnum, RoleEnum } from '../../domain/enums';
import { badRequest, conflict } from '../../domain/errors';
import type {
  IArticleRepository,
  ICategoryRepository,
  IInteractionRepository,
  INotificationRepository,
  IUserRepository,
} from '../../domain/repositories';
import type { ViewerContext } from '../viewer';
import type { ArticleAssembler } from './ArticleAssembler';
import { toUserSummary } from './AuthService';
import { nowSql } from '../../domain/time';
import type { SubscriptionService } from './SubscriptionService';

export const JOURNALIST_REQUEST_TITLE = 'Journalist verification request';
export const requestMarker = (userId: number): string => `[user:${userId}]`;

export interface ProfileDTO {
  user: UserSummaryDTO;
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
  subscription: SubscriptionSummaryDTO;
  journalistRequestPending: boolean;
}

export interface UpdateProfileInput {
  fullName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  isEmailSubscribed?: boolean;
  isPushEnabled?: boolean;
  isDailyDigestEnabled?: boolean;
  digestMode?: DigestMode;
  digestHour?: number;
  digestMinute?: number;
  timezone?: string;
}

export class ProfileService {
  constructor(
    private readonly users: IUserRepository,
    private readonly categories: ICategoryRepository,
    private readonly interactions: IInteractionRepository,
    private readonly articles: IArticleRepository,
    private readonly notifications: INotificationRepository,
    private readonly subscriptions: SubscriptionService,
    private readonly assembler: ArticleAssembler,
  ) {}

  getProfile(user: User): ProfileDTO {
    const fresh = this.users.findById(user.id)!;
    const p = fresh.profile;
    return {
      user: toUserSummary(fresh),
      bio: p?.bio ?? null,
      specialization: p?.specialization ?? null,
      isEmailSubscribed: p?.isEmailSubscribed ?? true,
      isPushEnabled: p?.isPushEnabled ?? true,
      isDailyDigestEnabled: p?.isDailyDigestEnabled ?? true,
      digestMode: p?.digestMode ?? 'SCHEDULED',
      digestHour: p?.digestHour ?? 8,
      digestMinute: p?.digestMinute ?? 0,
      timezone: p?.timezone ?? 'UTC',
      lastDigestAt: p?.lastDigestAt ?? null,
      preferredCategoryIds: fresh.preferredCategoryIds,
      subscription: this.subscriptions.getCurrent(fresh),
      journalistRequestPending: this.hasPendingRequest(fresh),
    };
  }

  updateProfile(user: User, input: UpdateProfileInput): ProfileDTO {
    const fresh = this.users.findById(user.id)!;
    const p = fresh.profile;
    if (!p) throw badRequest('Profile not found');
    if (input.fullName !== undefined && !input.fullName.trim()) throw badRequest('Full name cannot be empty');
    p.updateProfile(input.fullName?.trim(), input.bio, input.avatarUrl);
    p.updateNotificationSettings(
      input.isEmailSubscribed ?? p.isEmailSubscribed,
      input.isPushEnabled ?? p.isPushEnabled,
      input.isDailyDigestEnabled ?? p.isDailyDigestEnabled,
    );
    const scheduleBefore = `${p.digestMode}|${p.digestHour}|${p.digestMinute}`;
    if (input.digestMode !== undefined) {
      if (!DIGEST_MODES.includes(input.digestMode)) throw badRequest('Digest mode must be SCHEDULED, ON_LOGIN or MANUAL');
      p.digestMode = input.digestMode;
    }
    if (input.digestMinute !== undefined) {
      if (!Number.isInteger(input.digestMinute) || input.digestMinute < 0 || input.digestMinute > 59) throw badRequest('Digest minute must be between 0 and 59');
      p.digestMinute = input.digestMinute;
    }
    if (input.digestHour !== undefined) {
      if (!Number.isInteger(input.digestHour) || input.digestHour < 0 || input.digestHour > 23) throw badRequest('Digest hour must be between 0 and 23');
      p.digestHour = input.digestHour;
    }
    if (input.timezone !== undefined) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: input.timezone });
      } catch {
        throw badRequest('Unknown time zone');
      }
      p.timezone = input.timezone;
    }
    this.users.saveProfile(p);
    // Changing the schedule always counts as a new request: whatever was sent before ("5 minutes ago", "this morning")
    // is forgotten, so the digest goes out as soon as the new time is reached, or right away if that time has passed.
    // (Backdated a day rather than cleared, because a reader with NO digest history is deliberately not caught up.)
    if (scheduleBefore !== `${p.digestMode}|${p.digestHour}|${p.digestMinute}`) {
      this.users.setLastDigestAt(fresh.id, nowSql(new Date(Date.now() - 86_400_000)));
    }
    return this.getProfile(fresh);
  }

  updatePreferences(user: User, categoryIds: number[]): ProfileDTO {
    const known = new Set(this.categories.findAll().map((c) => c.id));
    const unique = [...new Set(categoryIds)];
    if (unique.some((id) => !known.has(id))) throw badRequest('Unknown category id in preferences');
    this.users.setPreferredCategories(user.id, unique);
    return this.getProfile(user);
  }

  /**
   * Journalist verification has no table of its own: the request is recorded as an in-app
   * notification to every admin (marker "[user:ID]") and is approved by promoting the role.
   */
  requestJournalist(user: User): void {
    if (user.role !== RoleEnum.READER) throw badRequest('Only readers can apply for journalist verification');
    if (this.hasPendingRequest(user)) throw conflict('Your verification request is already pending');
    const name = user.profile?.fullName ?? user.email;
    for (const admin of this.users.findAdmins()) {
      this.notifications.create(
        admin.id,
        NotificationChannelEnum.PUSH,
        JOURNALIST_REQUEST_TITLE,
        `${name} (${user.email}) asks to become a journalist. ${requestMarker(user.id)}`,
        { kind: 'JOURNALIST', data: { link: '/admin' } },
      );
    }
  }

  hasPendingRequest(user: User): boolean {
    return user.role === RoleEnum.READER && this.notifications.existsWithMarker(JOURNALIST_REQUEST_TITLE, requestMarker(user.id));
  }

  getLibrary(user: User): { bookmarks: ArticleDTO[]; liked: ArticleDTO[]; history: ArticleDTO[] } {
    const viewer: ViewerContext = this.subscriptions.resolveViewer(user);
    const load = (kind: 'bookmarked' | 'liked' | 'viewed'): ArticleDTO[] => {
      const ids = this.interactions.listByUser(user.id, kind).map((i) => i.articleId);
      const byId = new Map(this.articles.findByIds(ids).filter((a) => a.isPublished()).map((a) => [a.id, a]));
      return this.assembler.assemble(ids.map((id) => byId.get(id)).filter((a): a is NonNullable<typeof a> => !!a), viewer);
    };
    return { bookmarks: load('bookmarked'), liked: load('liked'), history: load('viewed') };
  }
}

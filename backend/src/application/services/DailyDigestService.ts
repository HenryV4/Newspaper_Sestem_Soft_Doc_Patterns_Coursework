import type { Article, User } from '../../domain/entities';
import { NotificationChannelEnum } from '../../domain/enums';
import type { IUserRepository } from '../../domain/repositories';
import { nowSql } from '../../domain/time';
import type { NotificationFactory } from '../patterns/notification';
import type { NewsFeedService } from './NewsFeedService';
import type { NotificationService } from './NotificationService';

export interface DigestEntry {
  userId: number;
  articleIds: number[];
  titles: string[];
}

export const DIGEST_SIZE = 5;

/** Local calendar date and hour of `at` in an IANA time zone (falls back to UTC for an unknown zone). */
export function localTime(at: Date, timeZone: string): { date: string; hour: number; minute: number } {
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = fmt(timeZone);
  } catch {
    parts = fmt('UTC');
  }
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24, minute: Number(get('minute')) };
}

export class DailyDigestService {
  constructor(
    private readonly users: IUserRepository,
    private readonly feed: NewsFeedService,
    private readonly notifications: NotificationService,
    /** Default digest delivery channel (Factory Method creator; e-mail unless the reader disabled it). */
    private readonly notificationFactory: NotificationFactory,
  ) {}

  /** Top personalised picks for one reader among articles published up to `date`. */
  digestFor(user: User, date: Date = new Date()): Article[] {
    const cutoff = nowSql(date);
    return this.feed
      .recommendFor(user, 'personalized', Number.MAX_SAFE_INTEGER)
      .filter((a) => (a.publishedAt ?? '') <= cutoff)
      .slice(0, DIGEST_SIZE);
  }

  generateDailyDigest(date: Date = new Date()): DigestEntry[] {
    const out: DigestEntry[] = [];
    for (const id of this.users.idsWithDigestEnabled()) {
      const user = this.users.findById(id);
      if (!user) continue;
      const picks = this.digestFor(user, date);
      out.push({ userId: id, articleIds: picks.map((a) => a.id), titles: picks.map((a) => a.title) });
    }
    return out;
  }

  /**
   * Scheduler tick (runs every minute from the server). The scheduled mode means "once per scheduled time": after it
   * has fired, the next run is the same time tomorrow (otherwise it would repeat every minute). Nothing else is rate
   * limited: the manual button and the sign-in mode always send, and changing the schedule re-arms it immediately.
   * A reader on the SCHEDULED mode gets today's digest once
   * their chosen time (in their own time zone) has come; the first tick after that time sends it, so a digest
   * is not lost when the server was briefly down. Returns how many digests were delivered.
   */
  sendDueDigests(now: Date = new Date()): number {
    let sent = 0;
    for (const id of this.users.idsWithDigestEnabled()) {
      const user = this.users.findById(id);
      const p = user?.profile;
      if (!user || !p || p.digestMode !== 'SCHEDULED') continue;
      const local = localTime(now, p.timezone);
      const lastDate = p.lastDigestAt ? localTime(new Date(`${p.lastDigestAt.replace(' ', 'T')}Z`), p.timezone).date : null;
      const nowMin = local.hour * 60 + local.minute;
      const dueMin = p.digestHour * 60 + p.digestMinute;
      if (nowMin < dueMin || lastDate === local.date) continue;
      // A reader who has no digest history (new account, just changed the schedule, restart after an upgrade) only
      // gets one on time: within an hour of the chosen time. If that moment has long passed, today's run is skipped
      // instead of firing an out-of-the-blue "morning" digest in the afternoon.
      if (!p.lastDigestAt && nowMin - dueMin >= 60) {
        this.users.setLastDigestAt(id, nowSql(now));
        continue;
      }
      // Recorded even when there is nothing to send, so the reader is not re-checked every minute today.
      this.users.setLastDigestAt(id, nowSql(now));
      if (this.sendDigestTo(user, now, false).delivered) sent++;
    }
    return sent;
  }

  /** "Every time I sign in" mode: puts a fresh digest into the notification bell right after a successful login (no e-mail). */
  onLogin(userId: number, now: Date = new Date()): boolean {
    const user = this.users.findById(userId);
    const p = user?.profile;
    if (!user || !p || !p.isDailyDigestEnabled || p.digestMode !== 'ON_LOGIN' || user.isBlocked) return false;
    this.users.setLastDigestAt(userId, nowSql(now));
    return this.sendDigestTo(user, now, false, true).delivered;
  }

  /** Delivers one user's digest; `force` ignores the channel settings so it can be previewed on demand. */
  sendDigestTo(user: User, date: Date = new Date(), force = true, inAppOnly = false): { articles: Article[]; delivered: boolean } {
    const articles = this.digestFor(user, date);
    if (!articles.length) return { articles, delivered: false };
    const message = articles.map((a, i) => `${i + 1}. ${a.title}`).join('\n');
    const meta = { kind: 'DIGEST' as const, data: { link: '/', stories: articles.map((a) => this.notifications.storyOf(a)) } };
    // Sign-in digests live in the notification bell only; e-mail (and push) are for the scheduled and manual modes.
    if (inAppOnly) {
      this.notifications.storeInApp(user, 'Your Daily News Digest', message, meta);
      return { articles, delivered: true };
    }
    const sent = this.notifications.notifyUser(
      user,
      'Your Daily News Digest',
      message,
      [this.notificationFactory.createNotification().channel, NotificationChannelEnum.PUSH],
      force,
      articles.map((a, i) => `${i + 1}. ${a.title}\n   ${this.notifications.articleUrl(a.id)}`).join('\n\n'),
      meta,
    );
    return { articles, delivered: !!sent };
  }
}

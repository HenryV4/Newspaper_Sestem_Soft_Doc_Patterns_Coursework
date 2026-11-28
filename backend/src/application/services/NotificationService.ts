import type { Article, AppNotification, NotificationMeta, NotificationStory, User } from '../../domain/entities';
import { MediaTypeEnum } from '../../domain/enums';
import { NotificationChannelEnum } from '../../domain/enums';
import { forbidden, notFound } from '../../domain/errors';
import type { INotificationRepository, IUserRepository } from '../../domain/repositories';
import type { NotificationFactory } from '../patterns/notification';

export class NotificationService {
  constructor(
    private readonly notifications: INotificationRepository,
    private readonly users: IUserRepository,
    private readonly factories: Record<NotificationChannelEnum, NotificationFactory>,
    private readonly appUrl = '',
  ) {}

  /** Compact story card (id, title, first image) stored inside a notification. */
  storyOf(a: Article): NotificationStory {
    return { id: a.id, title: a.title, thumbnail: a.media.find((m) => m.type === MediaTypeEnum.IMAGE)?.url ?? null };
  }

  /** Absolute link to an article page of the web app. */
  articleUrl(articleId: number): string {
    return `${this.appUrl}/article/${articleId}`;
  }

  /**
   * Dispatches through every channel the user enabled in their profile (each via its factory) and stores one
   * in-app notification. Returns null if all channels are off (unless `force`).
   */
  notifyUser(
    user: User,
    title: string,
    message: string,
    order: NotificationChannelEnum[],
    force = false,
    /** Richer text (e.g. with links) used only for the dispatched message; the stored one stays plain. */
    dispatchMessage: string = message,
    /** Kind + payload for the in-app bell (icon, link, story list). */
    meta?: NotificationMeta,
  ): AppNotification | null {
    const p = user.profile;
    const enabled = (c: NotificationChannelEnum): boolean =>
      c === NotificationChannelEnum.EMAIL ? !!p?.isEmailSubscribed : !!p?.isPushEnabled;
    // Every channel the user enabled gets the message; `force` falls back to the first one when none is enabled.
    const channels = order.filter(enabled);
    if (!channels.length && force && order.length) channels.push(order[0]);
    if (!channels.length) return null;
    for (const channel of channels) {
      const recipient =
        channel === NotificationChannelEnum.EMAIL ? user.email : (p?.pushToken ?? `push-user-${user.id}`);
      this.factories[channel].sendNotification(recipient, `${title} - ${dispatchMessage}`);
    }
    // One in-app entry per notification (not one per channel), labelled with the preferred channel.
    return this.notifications.create(user.id, channels[0], title, message, meta);
  }

  /**
   * Stores a notification for the bell only: nothing is dispatched through e-mail or push. Used where an e-mail
   * would be out of place (e.g. the digest shown right after signing in).
   */
  storeInApp(user: User, title: string, message: string, meta?: NotificationMeta): AppNotification {
    return this.notifications.create(user.id, NotificationChannelEnum.PUSH, title, message, meta);
  }

  /** Observer reaction: a followed author published an article. */
  readonly onArticlePublished = (follower: User, article: Article): void => {
    const author = this.users.findById(article.authorId);
    const name = author?.profile?.fullName ?? 'An author you follow';
    const title = article.isBreaking ? `BREAKING from ${name}` : `New article from ${name}`;
    const text = `${name} published: ${article.title}`;
    this.notifyUser(
      follower,
      title,
      text,
      [NotificationChannelEnum.PUSH, NotificationChannelEnum.EMAIL],
      false,
      `${text}\n${this.articleUrl(article.id)}`,
      { kind: article.isBreaking ? 'BREAKING' : 'ARTICLE', data: { link: `/article/${article.id}`, stories: [this.storyOf(article)] } },
    );
  };

  list(userId: number): { items: AppNotification[]; unreadCount: number } {
    return { items: this.notifications.listByUser(userId, 50), unreadCount: this.notifications.unreadCount(userId) };
  }

  markRead(userId: number, id: number): AppNotification {
    const n = this.notifications.findById(id);
    if (!n) throw notFound('Notification not found');
    if (n.userId !== userId) throw forbidden('Not your notification');
    this.notifications.markRead(id);
    n.isRead = true;
    return n;
  }

  markAllRead(userId: number): void {
    this.notifications.markAllRead(userId);
  }
}

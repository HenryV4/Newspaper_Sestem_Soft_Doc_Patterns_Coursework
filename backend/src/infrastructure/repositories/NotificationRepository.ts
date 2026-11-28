import { AppNotification, type NotificationData, type NotificationKind, type NotificationMeta } from '../../domain/entities';
import type { NotificationChannelEnum } from '../../domain/enums';
import type { INotificationRepository } from '../../domain/repositories';
import { bool, nowSql, type Db, type Row } from '../database';

export class SqliteNotificationRepository implements INotificationRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): AppNotification {
    let data: NotificationData | null = null;
    try {
      data = r.data ? (JSON.parse(r.data) as NotificationData) : null;
    } catch {
      data = null;
    }
    return new AppNotification(
      r.id,
      r.user_id,
      r.channel,
      r.title,
      r.message,
      bool(r.is_read),
      r.created_at,
      (r.kind as NotificationKind | null) ?? 'GENERAL',
      data,
    );
  }

  create(userId: number, channel: NotificationChannelEnum, title: string, message: string, meta?: NotificationMeta): AppNotification {
    const info = this.db
      .prepare('INSERT INTO notifications (user_id, channel, title, message, kind, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(userId, channel, title, message, meta?.kind ?? 'GENERAL', meta?.data ? JSON.stringify(meta.data) : null, nowSql());
    return this.findById(Number(info.lastInsertRowid))!;
  }

  listByUser(userId: number, limit: number): AppNotification[] {
    return (
      this.db
        .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
        .all(userId, limit) as Row[]
    ).map((r) => this.map(r));
  }

  findById(id: number): AppNotification | null {
    const r = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  markRead(id: number): void {
    this.db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
  }

  markAllRead(userId: number): void {
    this.db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  }

  unreadCount(userId: number): number {
    return (
      this.db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(userId) as Row
    ).c as number;
  }

  existsWithMarker(title: string, marker: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM notifications WHERE title = ? AND message LIKE ?').get(title, `%${marker}%`);
  }

  deleteWithMarker(title: string, marker: string): void {
    this.db.prepare('DELETE FROM notifications WHERE title = ? AND message LIKE ?').run(title, `%${marker}%`);
  }
}

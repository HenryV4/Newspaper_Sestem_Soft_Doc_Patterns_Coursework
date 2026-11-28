import { User, UserProfile } from '../../domain/entities';
import { RoleEnum } from '../../domain/enums';
import type { IUserRepository, UserListFilter } from '../../domain/repositories';
import { bool, type Db, type Row } from '../database';

export class SqliteUserRepository implements IUserRepository {
  constructor(private readonly db: Db) {}

  private mapProfile(r: Row | undefined): UserProfile | null {
    if (!r) return null;
    return new UserProfile(
      r.user_id,
      r.full_name,
      r.bio ?? null,
      r.avatar_url ?? null,
      r.specialization ?? null,
      bool(r.is_email_subscribed),
      bool(r.is_push_enabled),
      bool(r.is_daily_digest_enabled),
      r.push_token ?? null,
      r.digest_mode === 'ON_LOGIN' || r.digest_mode === 'MANUAL' ? r.digest_mode : 'SCHEDULED',
      r.digest_hour ?? 8,
      r.timezone ?? 'UTC',
      r.last_digest_at ?? null,
      r.digest_minute ?? 0,
    );
  }

  private map(r: Row, full: boolean): User {
    const u = new User(r.id, r.email, r.password_hash, r.role as RoleEnum, bool(r.is_banned), r.created_at);
    u.profile = this.mapProfile(
      r.full_name !== undefined
        ? r
        : (this.db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(r.id) as Row | undefined),
    );
    if (full) {
      u.preferredCategoryIds = (
        this.db.prepare('SELECT category_id FROM user_preferred_categories WHERE user_id = ?').all(r.id) as Row[]
      ).map((x) => x.category_id as number);
      u.viewedArticleIds = (
        this.db
          .prepare('SELECT article_id FROM article_interactions WHERE user_id = ? ORDER BY viewed_at DESC')
          .all(r.id) as Row[]
      ).map((x) => x.article_id as number);
    }
    return u;
  }

  findById(id: number): User | null {
    const r = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r, true) : null;
  }

  findByEmail(email: string): User | null {
    const r = this.db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email) as Row | undefined;
    return r ? this.map(r, true) : null;
  }

  create(email: string, passwordHash: string, role: RoleEnum, fullName: string): User {
    const tx = this.db.transaction(() => {
      const info = this.db
        .prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)')
        .run(email, passwordHash, role);
      const id = Number(info.lastInsertRowid);
      this.db.prepare('INSERT INTO user_profiles (user_id, full_name) VALUES (?, ?)').run(id, fullName);
      return id;
    });
    return this.findById(tx())!;
  }

  list(filter: UserListFilter): User[] {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.q) {
      where.push('(u.email LIKE ? OR p.full_name LIKE ?)');
      params.push(`%${filter.q}%`, `%${filter.q}%`);
    }
    if (filter.role) {
      where.push('u.role = ?');
      params.push(filter.role);
    }
    if (filter.banned !== undefined) {
      where.push('u.is_banned = ?');
      params.push(filter.banned ? 1 : 0);
    }
    const sortCol = { createdAt: 'u.created_at', email: 'u.email', role: 'u.role', fullName: 'p.full_name' }[
      filter.sortBy ?? 'createdAt'
    ];
    const order = filter.order === 'asc' ? 'ASC' : 'DESC';
    const sql = `SELECT u.*, p.user_id, p.full_name, p.bio, p.avatar_url, p.specialization,
        p.is_email_subscribed, p.is_push_enabled, p.is_daily_digest_enabled, p.push_token,
        p.digest_mode, p.digest_hour, p.digest_minute, p.timezone, p.last_digest_at
      FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${sortCol} ${order}`;
    return (this.db.prepare(sql).all(...params) as Row[]).map((r) => {
      const u = this.map({ ...r, user_id: r.id }, false);
      if (r.full_name === null) u.profile = null;
      return u;
    });
  }

  updateRole(id: number, role: RoleEnum): void {
    this.db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }

  updatePasswordHash(userId: number, passwordHash: string): void {
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  }

  setBanned(id: number, banned: boolean): void {
    this.db.prepare('UPDATE users SET is_banned = ? WHERE id = ?').run(banned ? 1 : 0, id);
  }

  saveProfile(p: UserProfile): void {
    this.db
      .prepare(
        `UPDATE user_profiles SET full_name = ?, bio = ?, avatar_url = ?, specialization = ?,
           is_email_subscribed = ?, is_push_enabled = ?, is_daily_digest_enabled = ?, push_token = ?,
           digest_mode = ?, digest_hour = ?, digest_minute = ?, timezone = ?
         WHERE user_id = ?`,
      )
      .run(
        p.fullName,
        p.bio,
        p.avatarUrl,
        p.specialization,
        p.isEmailSubscribed ? 1 : 0,
        p.isPushEnabled ? 1 : 0,
        p.isDailyDigestEnabled ? 1 : 0,
        p.pushToken,
        p.digestMode,
        p.digestHour,
        p.digestMinute,
        p.timezone,
        p.userId,
      );
  }

  setPreferredCategories(userId: number, categoryIds: number[]): void {
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM user_preferred_categories WHERE user_id = ?').run(userId);
      const ins = this.db.prepare('INSERT OR IGNORE INTO user_preferred_categories (user_id, category_id) VALUES (?, ?)');
      for (const c of categoryIds) ins.run(userId, c);
    });
    tx();
  }

  findSubscribersOf(authorId: number): User[] {
    const rows = this.db
      .prepare(
        `SELECT u.* FROM users u JOIN author_subscriptions s ON s.subscriber_id = u.id
         WHERE s.author_id = ? AND u.is_banned = 0`,
      )
      .all(authorId) as Row[];
    return rows.map((r) => this.map(r, false));
  }

  countFollowers(authorId: number): number {
    return (this.db.prepare('SELECT COUNT(*) AS c FROM author_subscriptions WHERE author_id = ?').get(authorId) as Row)
      .c as number;
  }

  isFollowing(subscriberId: number, authorId: number): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM author_subscriptions WHERE subscriber_id = ? AND author_id = ?')
      .get(subscriberId, authorId);
  }

  follow(subscriberId: number, authorId: number): void {
    this.db
      .prepare('INSERT OR IGNORE INTO author_subscriptions (subscriber_id, author_id) VALUES (?, ?)')
      .run(subscriberId, authorId);
  }

  unfollow(subscriberId: number, authorId: number): void {
    this.db
      .prepare('DELETE FROM author_subscriptions WHERE subscriber_id = ? AND author_id = ?')
      .run(subscriberId, authorId);
  }

  idsWithDigestEnabled(): number[] {
    return (
      this.db
        .prepare(
          `SELECT u.id FROM users u JOIN user_profiles p ON p.user_id = u.id
           WHERE u.is_banned = 0 AND p.is_daily_digest_enabled = 1 AND u.role != 'ADMIN'`,
        )
        .all() as Row[]
    ).map((r) => r.id as number);
  }

  setLastDigestAt(userId: number, at: string | null): void {
    this.db.prepare('UPDATE user_profiles SET last_digest_at = ? WHERE user_id = ?').run(at, userId);
  }

  findAdmins(): User[] {
    return (this.db.prepare("SELECT * FROM users WHERE role = 'ADMIN' AND is_banned = 0").all() as Row[]).map((r) =>
      this.map(r, false),
    );
  }
}

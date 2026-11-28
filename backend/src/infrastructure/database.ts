import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { nowSql } from '../domain/time';
import { config } from './config';

export type Db = Database.Database;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

/** SQLite connection singleton. */
export class DatabaseConnection {
  private static instance: Db | null = null;

  static get(): Db {
    if (!DatabaseConnection.instance) {
      fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
      const db = new Database(config.dbPath);
      db.pragma('foreign_keys = ON');
      DatabaseConnection.instance = db;
    }
    return DatabaseConnection.instance;
  }

  static close(): void {
    DatabaseConnection.instance?.close();
    DatabaseConnection.instance = null;
  }
}

export interface InitResult {
  created: boolean;
  /** An older database (different seed version) was backed up and re-created. */
  reseeded: boolean;
  tables: number;
  migratedPasswords: number;
  /** Premium articles converted to standard because their author has no active premium subscription. */
  premiumArticlesFixed: number;
}

/**
 * Creates the database from news_platform_db.sql when the file does not exist (or when it was seeded
 * with an older version, in which case the old file is kept as a .bak), then replaces the placeholder
 * seed password hashes with real bcrypt hashes and enforces the premium-author invariant.
 */
export function initializeDatabase(): InitResult {
  let reseeded = false;
  if (fs.existsSync(config.dbPath)) {
    const version = DatabaseConnection.get().pragma('user_version', { simple: true }) as number;
    if (version !== config.seedVersion) {
      DatabaseConnection.close();
      const backup = `${config.dbPath}.legacy-v${version}.bak`;
      fs.rmSync(backup, { force: true });
      fs.renameSync(config.dbPath, backup);
      reseeded = true;
    }
  }

  const created = !fs.existsSync(config.dbPath);
  const db = DatabaseConnection.get();

  if (created) {
    if (!fs.existsSync(config.schemaPath)) {
      DatabaseConnection.close();
      fs.rmSync(config.dbPath, { force: true });
      throw new Error(`Schema file not found: ${config.schemaPath}`);
    }
    db.exec(fs.readFileSync(config.schemaPath, 'utf8'));
    db.pragma('foreign_keys = ON');
  }

  migrateStudentVerification(db);
  migrateNotificationData(db);
  migrateDigestSettings(db);
  const migratedPasswords = migrateSeedPasswords(db);
  const premiumArticlesFixed = enforcePremiumAuthorRule(db);
  const tables = (
    db
      .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .get() as Row
  ).c as number;

  return { created, reseeded, tables, migratedPasswords, premiumArticlesFixed };
}

/**
 * Business rule: an article may be premium only while its author is a journalist holding an ACTIVE,
 * unexpired subscription whose plan grants premium access. Anything else is converted to standard.
 */
function enforcePremiumAuthorRule(db: Db): number {
  return db
    .prepare(
      `UPDATE articles SET is_premium = 0
       WHERE is_premium = 1 AND author_id NOT IN (
         SELECT s.user_id FROM subscriptions s
         JOIN subscription_plans p ON p.id = s.plan_id
         JOIN users u ON u.id = s.user_id
         WHERE u.role = 'JOURNALIST' AND s.status = 'ACTIVE' AND p.can_access_premium = 1 AND s.end_date > ?)`,
    )
    .run(nowSql()).changes;
}

/**
 * Adds the student-verification table and an active STUDENT plan to databases created before this feature,
 * so existing data (accounts, articles...) is kept. Fresh databases already contain both via the SQL script.
 */
function migrateStudentVerification(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS student_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_file VARCHAR(100) NOT NULL,
    document_name VARCHAR(150),
    mime_type VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reject_reason VARCHAR(500),
    submitted_at DATETIME NOT NULL,
    reviewed_at DATETIME,
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS team_invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invitee_email VARCHAR(255) NOT NULL,
    token VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
    created_at DATETIME NOT NULL,
    expires_at DATETIME NOT NULL,
    responded_at DATETIME
)`);
  db.exec(`CREATE TABLE IF NOT EXISTS team_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    member_subscription_id INTEGER NOT NULL UNIQUE REFERENCES subscriptions(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at DATETIME NOT NULL
)`);
  const hasStudentPlan = db.prepare("SELECT 1 FROM subscription_plans WHERE plan_type = 'STUDENT' AND is_active = 1").get();
  if (!hasStudentPlan) {
    db.prepare(
      `INSERT INTO subscription_plans (name, plan_type, price, duration_days, max_seats, can_access_premium, can_disable_ads, is_active)
       VALUES ('Student Plan', 'STUDENT', 4.99, 30, 1, 1, 1, 1)`,
    ).run();
  }
}

/** Per-reader digest delivery settings (mode, hour, time zone) on user_profiles. */
function migrateDigestSettings(db: Db): void {
  const cols = (db.prepare("PRAGMA table_info('user_profiles')").all() as Row[]).map((c) => c.name as string);
  if (!cols.includes('digest_mode')) {
    db.exec("ALTER TABLE user_profiles ADD COLUMN digest_mode VARCHAR(12) NOT NULL DEFAULT 'SCHEDULED' CHECK (digest_mode IN ('SCHEDULED', 'ON_LOGIN', 'MANUAL'))");
  }
  if (!cols.includes('digest_hour')) {
    db.exec('ALTER TABLE user_profiles ADD COLUMN digest_hour INTEGER NOT NULL DEFAULT 8 CHECK (digest_hour BETWEEN 0 AND 23)');
  }
  if (!cols.includes('digest_minute')) {
    db.exec('ALTER TABLE user_profiles ADD COLUMN digest_minute INTEGER NOT NULL DEFAULT 0 CHECK (digest_minute BETWEEN 0 AND 59)');
  }
  if (!cols.includes('timezone')) db.exec("ALTER TABLE user_profiles ADD COLUMN timezone VARCHAR(60) NOT NULL DEFAULT 'UTC'");
  if (!cols.includes('last_digest_at')) db.exec('ALTER TABLE user_profiles ADD COLUMN last_digest_at DATETIME');

  // Earlier versions allowed only SCHEDULED / ON_LOGIN. SQLite cannot change a CHECK in place, so the table is
  // rebuilt (same columns, data copied) when it still carries the old constraint. Nothing references user_profiles.
  const ddl = String((db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_profiles'").get() as Row).sql);
  if (ddl.includes("'SCHEDULED', 'ON_LOGIN')") && !ddl.includes("'MANUAL'")) {
    const names = (db.prepare("PRAGMA table_info('user_profiles')").all() as Row[]).map((c) => c.name as string).join(', ');
    db.pragma('foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      db.exec(`CREATE TABLE user_profiles_new (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        full_name VARCHAR(150) NOT NULL,
        bio TEXT,
        avatar_url VARCHAR(500),
        specialization VARCHAR(150),
        is_email_subscribed BOOLEAN NOT NULL DEFAULT 1,
        is_push_enabled BOOLEAN NOT NULL DEFAULT 1,
        is_daily_digest_enabled BOOLEAN NOT NULL DEFAULT 1,
        digest_mode VARCHAR(12) NOT NULL DEFAULT 'SCHEDULED' CHECK (digest_mode IN ('SCHEDULED', 'ON_LOGIN', 'MANUAL')),
        digest_hour INTEGER NOT NULL DEFAULT 8 CHECK (digest_hour BETWEEN 0 AND 23),
        digest_minute INTEGER NOT NULL DEFAULT 0 CHECK (digest_minute BETWEEN 0 AND 59),
        timezone VARCHAR(60) NOT NULL DEFAULT 'UTC',
        last_digest_at DATETIME,
        push_token VARCHAR(255)
      )`);
      db.exec(`INSERT INTO user_profiles_new (${names}) SELECT ${names} FROM user_profiles`);
      db.exec('DROP TABLE user_profiles');
      db.exec('ALTER TABLE user_profiles_new RENAME TO user_profiles');
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }
}

/**
 * Notifications get a kind and a JSON payload (link + stories). Existing rows are backfilled as far as
 * possible by matching the article titles they mention, so old alerts and digests become clickable too.
 */
function migrateNotificationData(db: Db): void {
  const cols = (db.prepare("PRAGMA table_info('notifications')").all() as Row[]).map((c) => c.name as string);
  if (!cols.includes('kind')) db.exec("ALTER TABLE notifications ADD COLUMN kind VARCHAR(30) NOT NULL DEFAULT 'GENERAL'");
  if (!cols.includes('data')) db.exec('ALTER TABLE notifications ADD COLUMN data TEXT');

  const rows = db.prepare("SELECT id, title, message FROM notifications WHERE kind = 'GENERAL' AND data IS NULL").all() as Row[];
  if (!rows.length) return;
  const byTitle = db.prepare(
    `SELECT a.id, a.title, (SELECT m.media_url FROM article_media m WHERE m.article_id = a.id AND m.media_type = 'IMAGE' ORDER BY m.id LIMIT 1) AS thumbnail
     FROM articles a WHERE a.title = ? LIMIT 1`,
  );
  const update = db.prepare('UPDATE notifications SET kind = ?, data = ? WHERE id = ?');
  // Exact title first; seed notifications sometimes quote a shortened title, so fall back to a prefix match.
  const byPrefix = db.prepare(
    `SELECT a.id, a.title, (SELECT m.media_url FROM article_media m WHERE m.article_id = a.id AND m.media_type = 'IMAGE' ORDER BY m.id LIMIT 1) AS thumbnail
     FROM articles a WHERE substr(a.title, 1, ?) = ? ORDER BY a.id LIMIT 1`,
  );
  const story = (t: string): { id: number; title: string; thumbnail: string | null } | null => {
    const title = t.trim();
    const r = (byTitle.get(title) ?? (title.length >= 12 ? byPrefix.get(title.length, title) : undefined)) as Row | undefined;
    return r ? { id: r.id, title: r.title, thumbnail: r.thumbnail ?? null } : null;
  };
  for (const n of rows) {
    const title = String(n.title);
    const message = String(n.message);
    if (title === 'Your Daily News Digest') {
      const stories = message.split('\n').map((l) => story(l.replace(/^\s*\d+\.\s*/, ''))).filter((s) => s !== null);
      if (stories.length) update.run('DIGEST', JSON.stringify({ link: '/', stories }), n.id);
      continue;
    }
    const billing = JSON.stringify({ link: '/profile?tab=billing' });
    if (/^Student (status approved|verification declined)/.test(title)) { update.run('STUDENT', billing, n.id); continue; }
    if (title === 'Your subscription was changed') { update.run('SUBSCRIPTION', billing, n.id); continue; }
    if (/joined your team$|^Team invitation declined$|^Removed from a team$|invited you to join their team$/.test(title)) { update.run('TEAM', billing, n.id); continue; }
    if (title === 'You are now a journalist') { update.run('JOURNALIST', JSON.stringify({ link: '/studio' }), n.id); continue; }
    const m = /^.+? published: (.+)$/s.exec(message);
    const s = m ? story(m[1]!) : null;
    if (s) update.run(title.startsWith('BREAKING') ? 'BREAKING' : 'ARTICLE', JSON.stringify({ link: `/article/${s.id}`, stories: [s] }), n.id);
  }
}

/** Seed users carry placeholder hashes (< 60 chars); give them a real hash of the demo password. */
function migrateSeedPasswords(db: Db): number {
  const pending = db.prepare('SELECT COUNT(*) AS c FROM users WHERE LENGTH(password_hash) < 60').get() as Row;
  if (!pending.c) return 0;
  const hash = bcrypt.hashSync(config.seedPassword, 10);
  const res = db.prepare('UPDATE users SET password_hash = ? WHERE LENGTH(password_hash) < 60').run(hash);
  return res.changes;
}

export { nowSql };

export const placeholders = (n: number): string => Array.from({ length: n }, () => '?').join(',');

export const bool = (v: unknown): boolean => v === 1 || v === true || v === '1';

import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Repository root (backend/src/infrastructure -> repo root). */
const ROOT = path.resolve(__dirname, '..', '..', '..');

// Optional backend/.env (SMTP settings etc.); real environment variables win. Missing file is fine.
try {
  process.loadEnvFile(path.join(ROOT, 'backend', '.env'));
} catch {
  /* no .env */
}

const schemaPath = process.env.SCHEMA_PATH ?? path.join(ROOT, 'news_platform_db.sql');

/** E-mails that ship in the seed script: fictional/test people, never mailed for real. */
function readSeedEmails(): Set<string> {
  try {
    const sql = readFileSync(schemaPath, 'utf8');
    return new Set((sql.match(/'[^'\s@]+@[^'\s@]+\.[^'\s@]+'/g) ?? []).map((s) => s.slice(1, -1).toLowerCase()));
  } catch {
    return new Set();
  }
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'news-platform-dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  dbPath: process.env.DB_PATH ?? path.join(ROOT, 'database', 'news_platform.db'),
  schemaPath: process.env.SCHEMA_PATH ?? path.join(ROOT, 'news_platform_db.sql'),
  seedPassword: 'Password123!',
  /** Must equal "PRAGMA user_version" at the end of news_platform_db.sql; older databases are re-seeded. */
  seedVersion: 2,
  /**
   * Real accounts registered by hand that should also appear among the quick choices. They are listed first and
   * the dialog only fills in the e-mail: their password is the owner's own and is never sent to the page.
   */
  ownEmails: ['igor.zaplatynsky@gmail.com'],
  /** Quick-login accounts offered on the sign-in dialog (disabled when NODE_ENV=production). */
  demoEmails: [
    'alex.mercer@newsplatform.com',
    'sarah.jenkins@newsplatform.com',
    'david.chen@newsplatform.com',
    'marcus.thorne@newsplatform.com',
    'elena.rostova@newsplatform.com',
    'liam.oconnor@gmail.com',
    'sophia.martinez@gmail.com',
    'ethan.brown@gmail.com',
    'noah.williams@outlook.com',
    'emma.davis@yahoo.com',
    'spam.bot99@mail.com',
  ],
  demoEnabled: process.env.NODE_ENV !== 'production',
  /** Uploaded ad banners live here (served at /uploads). */
  uploadDir: process.env.UPLOAD_DIR ?? path.join(ROOT, 'backend', 'uploads'),
  maxImageBytes: 2 * 1024 * 1024,
  /** Student ID documents: private folder (NOT served statically), max 5 MB each. */
  privateDocDir: process.env.PRIVATE_DOC_DIR ?? path.join(ROOT, 'backend', 'private-docs'),
  maxDocumentBytes: 5 * 1024 * 1024,
  /** Article attachments uploaded in the journalist studio. */
  maxMediaImageBytes: 10 * 1024 * 1024,
  maxMediaVideoBytes: 100 * 1024 * 1024,
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  /** Background job that sends the scheduled daily digests (set DIGEST_SCHEDULER=off to disable). */
  digestScheduler: process.env.DIGEST_SCHEDULER !== 'off',
  /** Public address of the web app; used for article links in e-mails. */
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
  /**
   * Real e-mail delivery. Off unless SMTP_HOST is set. When on, every account created through the
   * registration form gets real e-mails; the seeded/test accounts stay console-only, so they never
   * mail strangers or bounce.
   */
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? 'News Platform <no-reply@newsplatform.local>',
    canDeliver: ((): ((email: string) => boolean) => {
      const seed = readSeedEmails();
      return (email) => !seed.has(email.toLowerCase());
    })(),
  },
};

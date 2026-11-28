import { createApp } from './app';
import type { Container } from './container';
import { config } from './infrastructure/config';
import { DatabaseConnection, initializeDatabase } from './infrastructure/database';

function main(): void {
  const init = initializeDatabase();
  if (init.reseeded) console.log('[db] Older database detected: backed it up (*.bak) and re-created it from the current seed');
  if (init.premiumArticlesFixed > 0) {
    console.log(`[db] Converted ${init.premiumArticlesFixed} premium article(s) to standard: author has no active premium subscription`);
  }
  console.log(
    init.created
      ? `[db] Created ${config.dbPath} from ${config.schemaPath} (${init.tables} tables)`
      : `[db] Using existing database ${config.dbPath} (${init.tables} tables)`,
  );
  if (init.migratedPasswords > 0) {
    console.log(`[db] Replaced ${init.migratedPasswords} placeholder password hash(es) with real bcrypt hashes`);
  }

  const app = createApp();
  const container = app.locals.container as Container;
  const server = app.listen(config.port, () => {
    console.log(`[api] News Platform API listening on http://localhost:${config.port}`);
    console.log(`[api] Swagger UI: http://localhost:${config.port}/api-docs`);
  });

  // Scheduled daily digests: checked every minute (catch-up included), each reader at their own hour / time zone.
  const digestTimer = config.digestScheduler
    ? setInterval(() => {
        try {
          const sent = container.dailyDigestService.sendDueDigests();
          if (sent > 0) console.log(`[digest] delivered ${sent} scheduled daily digest(s)`);
        } catch (e) {
          console.error('[digest] scheduler tick failed:', e instanceof Error ? e.message : e);
        }
      }, 60_000)
    : null;
  digestTimer?.unref();
  if (digestTimer) console.log('[digest] scheduler running (every minute)');

  const shutdown = (): void => {
    if (digestTimer) clearInterval(digestTimer);
    server.close(() => {
      DatabaseConnection.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();

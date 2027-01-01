import { config } from './config.js';
import { createApp } from './app.js';
import { closeDb, getDb } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { initImageStorage } from './lib/images.js';
import { closeMailTransport } from './lib/mailer.js';
import { startOutboxWorker, stopOutboxWorker } from './services/emailOutbox.js';

/**
 * Production/development server bootstrap. Migrations and demo seeding are
 * explicit environment-controlled steps; seeding only runs when enabled and
 * the database has no accounts.
 */
async function main(): Promise<void> {
  const db = await getDb();
  await initImageStorage();

  if (config.autoMigrate) {
    if (config.isProduction) {
      console.warn(
        'AUTO_MIGRATE is enabled in production. Prefer a release-step migration; the runner uses an advisory lock to avoid replica races.',
      );
    }
    await runMigrations(db, config.migrationsDir);
  }

  if (config.autoSeed) {
    // Seeding on a public deployment would create demo accounts with a known
    // password. The CLI already refuses production; the server applies the
    // same rule even if AUTO_SEED is accidentally enabled.
    if (config.isProduction) {
      console.warn(
        'AUTO_SEED is ignored in production. Seed demo data manually only for a controlled demo.',
      );
    } else {
      await seedDatabase(db, { seedPassword: config.seedPassword, ifEmpty: true });
    }
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.info(`Qonnect API listening on ${config.apiPublicOrigin}`);
    if (!config.isProduction) {
      console.info(`Web app: ${config.webOrigin}`);
    }
  });
  startOutboxWorker();

  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;

  const shutdown = async (signal: string) => {
    console.info(`Received ${signal}; shutting down.`);
    await stopOutboxWorker();
    server.close(async () => {
      await closeMailTransport();
      await closeDb();
      process.exit(0);
    });
    // Do not wait forever for open keep-alive connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (error) => {
  console.error('Failed to start Qonnect:', error);
  await closeDb().catch(() => undefined);
  process.exit(1);
});

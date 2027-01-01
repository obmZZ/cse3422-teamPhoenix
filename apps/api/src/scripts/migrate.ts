import { config } from '../config.js';
import { closeDb, getDb } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';

/**
 * Apply all pending SQL migrations. Safe to run repeatedly; the migration
 * runner records each applied filename and skips it on later runs.
 */
async function main(): Promise<void> {
  const db = await getDb();
  await runMigrations(db, config.migrationsDir);
  console.info(`Migrations are up to date (${db.kind}).`);
}

main()
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

import { config } from '../config.js';
import { closeDb, getDb } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { seedDatabase } from '../db/seed.js';

/**
 * Prepare a fresh database with the schema and the fictional demo community.
 * Existing accounts are never overwritten; pass --reset only after deleting
 * the database yourself. A real deployment should set AUTO_SEED=false.
 */
async function main(): Promise<void> {
  if (config.isProduction && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error(
      'Refusing to seed in production. Set ALLOW_PRODUCTION_SEED=true only for a controlled demo deployment.',
    );
  }

  const db = await getDb();
  await runMigrations(db, config.migrationsDir);
  const seeded = await seedDatabase(db, { seedPassword: config.seedPassword, ifEmpty: true });
  console.info(
    seeded
      ? config.isProduction
        ? 'Demo community seeded. Sign in with the configured demo credentials.'
        : `Demo community seeded. Sign in with any demo email and password: ${config.seedPassword}`
      : 'Seed skipped because the database already contains members.',
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

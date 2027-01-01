import fs from 'node:fs';

/**
 * Vitest global setup. The test suite needs a migrated, seeded database no
 * matter whether this is the first clone (embedded PGlite) or a normal local
 * PostgreSQL server. Running these steps once here keeps every suite focused on
 * its contract and makes `npm test` work from a completely fresh checkout.
 *
 * `vitest.config.ts` supplies ephemeral PGlite and upload paths before this
 * module (and the test workers) import the application config. That keeps
 * tests from mutating the developer database or workspace uploads.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const tmpRoot = process.env.QONNECT_TEST_TMP_ROOT?.trim() || null;
  const { config } = await import('../src/config.js');
  const { closeDb, getDb } = await import('../src/db/index.js');
  const { runMigrations } = await import('../src/db/migrate.js');
  const { seedDatabase } = await import('../src/db/seed.js');

  try {
    fs.mkdirSync(config.uploadDir, { recursive: true });
    const db = await getDb();
    try {
      await runMigrations(db, config.migrationsDir);
      await seedDatabase(db, { seedPassword: config.seedPassword, ifEmpty: true });
    } finally {
      await closeDb();
    }
  } catch (error) {
    await closeDb().catch(() => undefined);
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
    throw error;
  }

  return async () => {
    await closeDb().catch(() => undefined);
    if (tmpRoot) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  };
}

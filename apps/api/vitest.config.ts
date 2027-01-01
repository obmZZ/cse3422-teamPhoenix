import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Integration tests default to an ephemeral PGlite database and ephemeral
 * upload storage. They must never touch the developer database in data/pglite,
 * the workspace uploads directory, or a DATABASE_URL loaded from a checkout
 * .env file. An explicit non-empty shell DATABASE_URL still targets that
 * PostgreSQL database; tests remain responsible for using a disposable one.
 */
const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), `qonnect-api-test-${process.pid}-`));
const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
const testEnv = {
  NODE_ENV: 'test',
  DISABLE_RATE_LIMIT: 'true',
  EXPOSE_DEV_EMAIL_LINKS: 'true',
  AUTO_SEED: 'false',
  SEED_PASSWORD: 'QonnectDemo!24',
  DATABASE_URL: databaseUrl,
  PGLITE_DATA_DIR: path.join(testRoot, 'pglite'),
  UPLOAD_DIR: path.join(testRoot, 'uploads'),
  QONNECT_TEST_TMP_ROOT: testRoot,
};
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    env: testEnv,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    setupFiles: ['tests/setup.ts'],
    hookTimeout: 60_000,
    testTimeout: 30_000,
    // Integration tests share one database, so run files sequentially in a
    // single worker process.
    fileParallelism: false,
    pool: 'forks',
    maxWorkers: 1,
  },
});

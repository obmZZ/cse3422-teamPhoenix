import { env } from 'node:process';
import os from 'node:os';
import path from 'node:path';

/**
 * Test bootstrap runs before any application module is imported, so config
 * reads the test values instead of the developer's `.env`. `vitest.config.ts`
 * normally supplies the ephemeral paths; the fallback below keeps a direct
 * runner invocation isolated as well.
 */
env.NODE_ENV = 'test';
env.DISABLE_RATE_LIMIT = 'true';
env.EXPOSE_DEV_EMAIL_LINKS = 'true';
env.AUTO_SEED = 'false';
env.SEED_PASSWORD = 'QonnectDemo!24';
if (!env.UPLOAD_DIR) {
  env.UPLOAD_DIR = path.resolve(os.tmpdir(), `qonnect-api-test-uploads-${process.pid}`);
}
if (!env.PGLITE_DATA_DIR) {
  env.PGLITE_DATA_DIR = path.resolve(os.tmpdir(), `qonnect-api-test-pglite-${process.pid}`);
}

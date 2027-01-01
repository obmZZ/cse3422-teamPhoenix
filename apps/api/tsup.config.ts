import { defineConfig } from 'tsup';

/**
 * Bundle the API for production while keeping native/server-only packages
 * external. The shared workspace package is bundled because it ships as TS
 * source rather than a separate compiled library.
 */
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: ['@qonnect/shared'],
  external: ['sharp', 'pg', '@electric-sql/pglite'],
});

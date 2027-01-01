import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './index.js';

/**
 * Small forward-only migration runner. Migration files contain plain
 * PostgreSQL statements only (no dollar-quoted functions), which lets the
 * runner execute each statement inside a transaction on both PGlite and pg.
 *
 * PostgreSQL replicas may start at the same time. Each migration transaction
 * takes a transaction-scoped advisory lock and re-checks the ledger before
 * applying, so only one process can record a given migration.
 */
const MIGRATION_LOCK_KEY = 7_425_020_001;

export async function runMigrations(db: Db, migrationsDir: string): Promise<void> {
  fs.mkdirSync(migrationsDir, { recursive: true });

  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const applied = new Set(
    (await db.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map((row) => row.id),
  );

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = splitSqlStatements(sql);

    const didApply = await db.transaction(async (tx) => {
      if (db.kind === 'postgres') {
        await tx.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_KEY]);
      }
      const alreadyApplied = await tx.query('SELECT 1 FROM schema_migrations WHERE id = $1', [
        file,
      ]);
      if (alreadyApplied.rows.length > 0) return false;

      for (const statement of statements) {
        await tx.query(statement);
      }
      await tx.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
      return true;
    });

    if (didApply) console.info(`Applied migration: ${file}`);
  }
}

/**
 * Strip SQL line comments and split statements. The schema deliberately avoids
 * semicolons inside procedural bodies so this remains deterministic.
 */
export function splitSqlStatements(sql: string): string[] {
  return sql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

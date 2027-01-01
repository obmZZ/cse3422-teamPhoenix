import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

/**
 * Minimal database contract used by services. The app runs on either embedded
 * PGlite (zero-setup local/demo) or a normal PostgreSQL server when
 * DATABASE_URL is provided. Both speak the same SQL and parameter syntax.
 */
export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface Db extends DbClient {
  kind: 'pglite' | 'postgres';
  transaction<T>(work: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Structural subset shared by PGlite's client and transaction objects.
 * Keeping this local avoids depending on unstable upstream type exports.
 */
interface PgliteClientLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[]; affectedRows?: number }>;
  exec(sql: string): Promise<unknown>;
}

interface PgliteDatabaseLike extends PgliteClientLike {
  transaction<T>(work: (tx: PgliteClientLike) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrapPglite(client: PgliteClientLike, database: PgliteDatabaseLike): Db {
  const query = async <T>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> => {
    const result = await client.query(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.affectedRows ?? result.rows.length,
    };
  };

  return {
    kind: 'pglite',
    query,
    exec: async (sql) => {
      await client.exec(sql);
    },
    transaction: async (work) => {
      return database.transaction(async (tx) => {
        const txClient = {
          query: async <T>(sql: string, params: unknown[] = []) => {
            const result = await tx.query(sql, params);
            return {
              rows: result.rows as T[],
              rowCount: result.affectedRows ?? result.rows.length,
            };
          },
          exec: async (sql: string) => {
            await tx.exec(sql);
          },
        } satisfies DbClient;
        return work(txClient);
      });
    },
    close: async () => {
      await database.close();
    },
  } as Db;
}

function wrapPostgres(pool: pg.Pool): Db {
  const mapResult = <T>(result: pg.QueryResult): QueryResult<T> => ({
    rows: result.rows as T[],
    rowCount: result.rowCount ?? result.rows.length,
  });

  return {
    kind: 'postgres',
    query: async <T>(sql: string, params: unknown[] = []) => {
      const result = await pool.query(sql, params as never[]);
      return mapResult<T>(result);
    },
    exec: async (sql) => {
      await pool.query(sql);
    },
    transaction: async (work) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = {
          query: async <T>(sql: string, params: unknown[] = []) => {
            const result = await client.query(sql, params as never[]);
            return mapResult<T>(result);
          },
          exec: async (sql: string) => {
            await client.query(sql);
          },
        } satisfies DbClient;
        const result = await work(tx);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the original failure when ROLLBACK also fails on a broken connection.
        }
        throw error;
      } finally {
        client.release();
      }
    },
    close: async () => {
      await pool.end();
    },
  };
}

let database: Db | null = null;
let databasePromise: Promise<Db> | null = null;

/**
 * Production must always use the managed PostgreSQL server. Refusing to fall
 * back to embedded PGlite prevents a missing environment variable from looking
 * healthy while writing to a brand-new local database.
 */
export function resolveDatabaseMode(
  isProduction: boolean,
  databaseUrl: string | null,
): 'postgres' | 'pglite' {
  if (databaseUrl) return 'postgres';
  if (isProduction) {
    throw new Error(
      'DATABASE_URL is required in production. Embedded PGlite is restricted to development and tests.',
    );
  }
  return 'pglite';
}

type PostgresSsl = false | { rejectUnauthorized: boolean; ca?: string } | undefined;

const POSTGRES_SSL_QUERY_PARAMS = [
  'ssl',
  'sslmode',
  'sslrootcert',
  'uselibpqcompat',
] as const;

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    normalized === '' ||
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1'
  );
}

function readCaBundle(caPath: string): string {
  const resolved = path.resolve(caPath);
  let pem: string;
  try {
    pem = fs.readFileSync(resolved, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read DATABASE_SSL_CA at "${resolved}": ${reason}`);
  }
  if (!pem.trim()) {
    throw new Error(`DATABASE_SSL_CA file "${resolved}" is empty.`);
  }
  return pem;
}

/**
 * Honour the connection string's SSL intent while never silently disabling
 * certificate verification in production. Strips SSL params from the URL passed
 * to pg.Pool via resolvePostgresConnectionConfig so pg-connection-string cannot
 * overwrite resolved TLS/CA settings.
 */
export function resolvePostgresSsl(
  databaseUrl: string,
  isProduction: boolean,
  caPath: string | null = null,
  pgSslMode: string | undefined = process.env.PGSSLMODE,
): PostgresSsl {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid connection URL.');
  }

  const normalizedCaPath = caPath?.trim() ? caPath.trim() : null;
  const sslMode = url.searchParams.get('sslmode')?.trim().toLowerCase();
  const sslParam = url.searchParams.get('ssl')?.trim().toLowerCase();
  const compat = url.searchParams.get('uselibpqcompat')?.trim().toLowerCase();
  const envSslMode = pgSslMode?.trim().toLowerCase();

  const explicitlyDisabled =
    sslMode === 'disable' || sslParam === 'false' || sslParam === '0' || envSslMode === 'disable';

  if (explicitlyDisabled && normalizedCaPath) {
    throw new Error(
      'Conflicting DATABASE_URL TLS settings: DATABASE_SSL_CA cannot be set when SSL is disabled.',
    );
  }

  if (
    sslMode === 'no-verify' ||
    sslParam === 'no-verify' ||
    envSslMode === 'no-verify' ||
    (isProduction && (sslMode === 'allow' || sslMode === 'prefer' || envSslMode === 'allow' || envSslMode === 'prefer'))
  ) {
    if (isProduction) {
      throw new Error(
        `DATABASE_URL SSL mode "${sslMode ?? sslParam ?? envSslMode}" is not allowed in production. Use sslmode=verify-full.`,
      );
    }
    if (sslMode === 'no-verify' || sslParam === 'no-verify' || envSslMode === 'no-verify') {
      return { rejectUnauthorized: false };
    }
  }

  if (isProduction && compat === 'true' && sslMode === 'require') {
    throw new Error(
      'DATABASE_URL uselibpqcompat=true with sslmode=require weakens certificate verification in production. Use sslmode=verify-full.',
    );
  }

  if (explicitlyDisabled) {
    return false;
  }

  const wantsTls =
    Boolean(normalizedCaPath) ||
    Boolean(sslMode) ||
    ['true', '1', 'yes', 'on', 'require', 'verify-ca', 'verify-full'].includes(sslParam ?? '') ||
    (isProduction && !isLoopbackHost(url.hostname));

  if (!wantsTls) {
    return undefined;
  }

  const ca = normalizedCaPath ? readCaBundle(normalizedCaPath) : undefined;
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

/**
 * Resolve sanitized pg.Pool connectionString and authoritative SSL options.
 * Strips ssl/sslmode/sslrootcert/uselibpqcompat query parameters because pg-connection-string
 * otherwise overwrites config.ssl (discarding custom CA bundles or enabling no-verify).
 */
export function resolvePostgresConnectionConfig(
  databaseUrl: string,
  isProduction: boolean,
  caPath: string | null = null,
  pgSslMode: string | undefined = process.env.PGSSLMODE,
): { connectionString: string; ssl: PostgresSsl } {
  const ssl = resolvePostgresSsl(databaseUrl, isProduction, caPath, pgSslMode);
  const sanitizedUrl = new URL(databaseUrl);
  for (const param of POSTGRES_SSL_QUERY_PARAMS) {
    sanitizedUrl.searchParams.delete(param);
  }
  return {
    connectionString: sanitizedUrl.toString(),
    ssl,
  };
}

/** Lazy singleton so route modules can import a stable accessor. */
export async function getDb(): Promise<Db> {
  if (database) return database;

  // Health probes, the app shell, and tests can all request the database at
  // the same moment. Sharing the initialization promise prevents two PGlite
  // instances (or two pools) from opening the same data directory.
  if (!databasePromise) {
    databasePromise = initializeDatabase()
      .then((created) => {
        database = created;
        return created;
      })
      .finally(() => {
        databasePromise = null;
      });
  }
  return databasePromise;
}

async function initializeDatabase(): Promise<Db> {
  const mode = resolveDatabaseMode(config.isProduction, config.databaseUrl);
  if (mode === 'postgres') {
    const pgConfig = resolvePostgresConnectionConfig(
      config.databaseUrl!,
      config.isProduction,
      config.databaseSslCa,
    );
    const pool = new pg.Pool({
      connectionString: pgConfig.connectionString,
      max: 12,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      ssl: pgConfig.ssl,
    });
    console.info('Database: PostgreSQL server');
    return wrapPostgres(pool);
  }

  fs.mkdirSync(config.pgliteDataDir, { recursive: true });
  const pglite = new PGlite(config.pgliteDataDir);
  await pglite.waitReady;
  console.info(`Database: embedded PostgreSQL (PGlite) at ${config.pgliteDataDir}`);
  return wrapPglite(
    pglite as unknown as PgliteClientLike,
    pglite as unknown as PgliteDatabaseLike,
  );
}

export function hasDb(): boolean {
  return database !== null;
}

export async function closeDb(): Promise<void> {
  if (!database) return;
  await database.close();
  database = null;
}

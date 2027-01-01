import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { closeDb, getDb, type Db } from '../db/index.js';
import { initImageStorage, removeMediaFiles } from '../lib/images.js';

interface OrphanRow {
  id: string;
  storage_key: string;
  thumb_key: string;
  created_at: string;
}

const CLEANUP_LOCK_KEY = 7_425_020_002;
const BATCH_SIZE = 200;

function readOptions(): { apply: boolean; graceHours: number } {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = args.includes('--dry-run');
  if (apply && dryRun) throw new Error('Choose either --apply or --dry-run, not both.');

  const graceArg = args.find((arg) => arg.startsWith('--grace-hours='));
  const graceHours = graceArg ? Number(graceArg.split('=')[1]) : 24;
  if (!Number.isInteger(graceHours) || graceHours < 1 || graceHours > 24 * 365) {
    throw new Error('--grace-hours must be an integer between 1 and 8760.');
  }
  return { apply, graceHours };
}

/**
 * Select and (when applying) delete unattached media in one transaction. The
 * advisory transaction lock prevents two operator commands from overlapping.
 * Attached media, including hidden/removed moderation evidence, never matches
 * the `post_id IS NULL` condition.
 */
async function processBatch(
  db: Db,
  cutoff: string,
  apply: boolean,
): Promise<{ candidates: OrphanRow[]; deleted: OrphanRow[] }> {
  return db.transaction(async (tx) => {
    if (db.kind === 'postgres') {
      const lock = await tx.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_xact_lock($1) AS locked',
        [CLEANUP_LOCK_KEY],
      );
      if (!lock.rows[0]?.locked) {
        throw new Error('Another media cleanup job is already running.');
      }
    }

    const candidates = await tx.query<OrphanRow>(
      `SELECT id, storage_key, thumb_key, created_at
       FROM media
       WHERE post_id IS NULL AND created_at < $1
       ORDER BY created_at ASC
       LIMIT ${BATCH_SIZE}`,
      [cutoff],
    );
    if (!apply || candidates.rows.length === 0) {
      return { candidates: candidates.rows, deleted: [] };
    }

    const placeholders = candidates.rows.map((_, index) => `$${index + 1}`).join(', ');
    const deleted = await tx.query<OrphanRow>(
      `DELETE FROM media
       WHERE id IN (${placeholders}) AND post_id IS NULL
       RETURNING id, storage_key, thumb_key, created_at`,
      candidates.rows.map((row) => row.id),
    );
    return { candidates: candidates.rows, deleted: deleted.rows };
  });
}

async function main(): Promise<void> {
  const { apply, graceHours } = readOptions();
  await initImageStorage();

  const lockPath = path.join(config.uploadDir, '.media-cleanup.lock');
  let lockHandle: Awaited<ReturnType<typeof fs.open>>;
  try {
    lockHandle = await fs.open(lockPath, 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `A cleanup lock already exists at ${lockPath}. Confirm no job is running before removing it.`,
      );
    }
    throw error;
  }

  const db = await getDb().catch(async (error: unknown) => {
    await lockHandle.close();
    await fs.unlink(lockPath).catch(() => undefined);
    throw error;
  });
  try {
    const cutoff = new Date(Date.now() - graceHours * 60 * 60 * 1000).toISOString();
    const count = await db.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM media WHERE post_id IS NULL AND created_at < $1',
      [cutoff],
    );
    console.info(
      `Unattached media older than ${graceHours}h: ${Number(count.rows[0]?.count ?? 0)}.`,
    );

    let deletedCount = 0;
    for (;;) {
      const { candidates, deleted } = await processBatch(db, cutoff, apply);
      if (!apply) {
        console.info(
          `Dry run: ${candidates.length} candidate(s) in this batch. Re-run with --apply to delete.`,
        );
        if (candidates.length > 0) {
          console.info(`Candidate ids: ${candidates.map((row) => row.id).join(', ')}`);
        }
        break;
      }

      for (const row of deleted) {
        await removeMediaFiles(row.storage_key, row.thumb_key);
      }
      deletedCount += deleted.length;
      if (candidates.length < BATCH_SIZE) break;
    }

    if (apply) {
      console.info(`Deleted ${deletedCount} unattached media record(s) and their generated files.`);
    }
  } finally {
    await closeDb();
    await lockHandle.close();
    await fs.unlink(lockPath).catch(() => undefined);
  }
}

main().catch((error) => {
  console.error('Media cleanup failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

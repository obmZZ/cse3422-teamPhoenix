import { closeDb, getDb } from '../db/index.js';
import { getOutboxStats } from '../services/emailOutbox.js';

/** Safe operator view: no recipients, tokens, message bodies, or credentials. */
async function main(): Promise<void> {
  const db = await getDb();
  const stats = await getOutboxStats(db);
  const failed = await db.query<{
    id: string;
    event_type: string;
    attempts: number;
    max_attempts: number;
    last_error_code: string | null;
    last_error_class: string | null;
    created_at: string;
  }>(
    `SELECT id, event_type, attempts, max_attempts,
            last_error_code, last_error_class, created_at
     FROM email_outbox
     WHERE status = 'failed'
     ORDER BY created_at DESC
     LIMIT 50`,
  );

  console.info('Email outbox status');
  console.info(JSON.stringify(stats, null, 2));
  if (failed.rows.length > 0) {
    console.info('\nFailed events (request a fresh resend after fixing the root cause):');
    for (const row of failed.rows) {
      console.info(
        [
          row.id,
          row.event_type,
          `attempts=${row.attempts}/${row.max_attempts}`,
          `code=${row.last_error_code ?? 'unknown'}`,
          `class=${row.last_error_class ?? 'unknown'}`,
          `created=${row.created_at}`,
        ].join(' '),
      );
    }
  } else {
    console.info('\nNo permanently failed email events.');
  }
}

main()
  .catch((error) => {
    console.error('Outbox inspection failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

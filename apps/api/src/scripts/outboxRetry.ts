import { closeDb } from '../db/index.js';
import { retryFailedEvent } from '../services/emailOutbox.js';

/**
 * Retry a failed event only when its encrypted payload still exists. Permanent
 * failures wipe payloads for safety, so the correct recovery is a user resend.
 */
async function main(): Promise<void> {
  const eventId = process.argv[2]?.trim();
  if (!eventId) {
    throw new Error('Usage: npm run outbox:retry -w @qonnect/api -- <outbox-event-id>');
  }
  const retried = await retryFailedEvent(eventId);
  if (!retried) {
    console.error(
      'Event was not retried. It may not be failed, or its encrypted payload was already wiped. Ask the user to request a fresh email instead.',
    );
    process.exitCode = 1;
    return;
  }
  console.info(`Event ${eventId} is queued for another delivery attempt.`);
}

main()
  .catch((error) => {
    console.error('Outbox retry failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

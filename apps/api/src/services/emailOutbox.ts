import { config } from '../config.js';
import { getDb, type Db, type DbClient } from '../db/index.js';
import type {
  DeliveryStatus,
  EmailEventType,
  EmailOutboxRecord,
  EmailPayload,
} from '../lib/emailTypes.js';
import { decryptOutboxPayload, encryptOutboxPayload } from '../lib/outboxCrypto.js';
import { deliverOutboxEmail, safeMailErrorCode } from '../lib/mailer.js';
import { newId } from '../lib/ids.js';

/**
 * Transactional outbox for email. Events and their encrypted token payload are
 * written in the same database transaction as the user/token change, then a
 * small in-process worker claims due rows with FOR UPDATE SKIP LOCKED.
 *
 * Delivery is at-least-once: a crash after SMTP accepts a message but before
 * the accepted status commits can cause a duplicate. Verification tokens are
 * single-use, so duplicates are harmless; resend generates a new token.
 */
export type DeliverEmail = (
  record: Pick<EmailOutboxRecord, 'id' | 'event_type' | 'recipient' | 'attempts'>,
  payload: EmailPayload,
) => Promise<unknown>;

export interface EnqueueEmailInput {
  eventType: EmailEventType;
  userId: string;
  recipient: string;
  payload: EmailPayload;
  maxAttempts?: number;
}

export async function enqueueEmail(tx: DbClient, input: EnqueueEmailInput): Promise<string> {
  if (input.payload.kind !== input.eventType) {
    throw new Error('Outbox event type does not match its encrypted payload.');
  }

  const id = newId();
  const encrypted = encryptOutboxPayload(id, input.payload);
  await tx.query(
    `INSERT INTO email_outbox (
       id, event_type, user_id, recipient,
       payload_ciphertext, payload_iv, payload_tag,
       max_attempts, next_attempt_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [
      id,
      input.eventType,
      input.userId,
      input.recipient,
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.tag,
      input.maxAttempts ?? config.outbox.maxAttempts,
    ],
  );
  return id;
}

/**
 * Cancel still-pending messages for an event that has become obsolete. The
 * token itself is already consumed; this just avoids sending a dead link.
 */
export async function cancelPendingEmails(
  tx: DbClient,
  userId: string,
  eventType: EmailEventType,
  code: string,
): Promise<void> {
  await tx.query(
    `UPDATE email_outbox SET
       status = 'cancelled',
       payload_ciphertext = NULL,
       payload_iv = NULL,
       payload_tag = NULL,
       last_error_code = $3,
       last_error_message = 'This email is no longer needed because a newer or consumed link replaced it.',
       last_error_class = 'permanent',
       updated_at = now()
     WHERE user_id = $1 AND event_type = $2
       AND status IN ('pending', 'processing')`,
    [userId, eventType, code],
  );
}

function dateIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function recordDate(value: unknown): Date {
  return new Date(dateIso(value));
}

export async function claimOutboxEvent(
  db?: Db,
  eventId?: string,
): Promise<EmailOutboxRecord | null> {
  const database = db ?? (await getDb());
  const lockExpiresAt = new Date(Date.now() + config.outbox.lockSeconds * 1000).toISOString();
  const params: unknown[] = [lockExpiresAt];
  const idFilter = eventId ? 'AND id = $2' : '';
  if (eventId) params.push(eventId);

  const result = await database.query<EmailOutboxRecord>(
    `UPDATE email_outbox SET
       status = 'processing',
       locked_at = now(),
       lock_expires_at = $1,
       attempts = attempts + 1,
       updated_at = now()
     WHERE id = (
       SELECT id FROM email_outbox
       WHERE (
           (status = 'pending' AND next_attempt_at <= now())
           OR (status = 'processing' AND lock_expires_at IS NOT NULL AND lock_expires_at < now())
         )
         AND attempts < max_attempts
         ${idFilter}
       ORDER BY next_attempt_at ASC, created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING *`,
    params,
  );
  return result.rows[0] ?? null;
}

export interface MailMetrics {
  accepted: number;
  retried: number;
  failed: number;
  cancelled: number;
  lastDurationMs: number | null;
  lastErrorCode: string | null;
  lastErrorAt: string | null;
}

const metrics: MailMetrics = {
  accepted: 0,
  retried: 0,
  failed: 0,
  cancelled: 0,
  lastDurationMs: null,
  lastErrorCode: null,
  lastErrorAt: null,
};

export function getMailMetrics(): MailMetrics {
  return { ...metrics };
}

interface FailureInfo {
  classification: 'transient' | 'permanent';
  code: string;
  message: string;
  retryAfterMs: number;
}

function classifyFailure(error: unknown): FailureInfo {
  const responseCode = Number((error as { responseCode?: number } | null)?.responseCode ?? 0);
  const code = safeMailErrorCode(error);
  const retryAfterSeconds = Number(
    (error as { retryAfterSeconds?: number } | null)?.retryAfterSeconds ?? 0,
  );

  let classification: 'transient' | 'permanent' = 'transient';
  if (responseCode >= 500) classification = 'permanent';
  else if (responseCode >= 400) classification = 'transient';
  else if (['EAUTH', 'ENOAUTH', 'EMESSAGE', 'EENVELOPE', 'MAIL_NOT_CONFIGURED'].includes(code)) {
    classification = 'permanent';
  } else if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNRESET', 'EPIPE', 'EAI_AGAIN'].includes(code)) {
    classification = 'transient';
  }

  const message =
    classification === 'permanent'
      ? 'The mail provider permanently rejected this message.'
      : 'The mail provider could not accept the message yet.';
  const retryAfterMs =
    Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? Math.min(retryAfterSeconds * 1000, config.outbox.backoffMaxSeconds * 1000)
      : 0;

  return { classification, code, message, retryAfterMs };
}

function retryDelayMs(attempts: number, retryAfterMs: number): number {
  const exponential = Math.min(
    config.outbox.backoffMaxSeconds * 1000,
    config.outbox.backoffBaseSeconds * 1000 * 2 ** Math.max(0, attempts - 1),
  );
  const jittered = exponential * (0.8 + Math.random() * 0.4);
  return Math.max(Math.round(jittered), retryAfterMs);
}

async function markCancelled(
  db: Db,
  record: EmailOutboxRecord,
  code: string,
  message: string,
): Promise<void> {
  await db.query(
    `UPDATE email_outbox SET
       status = 'cancelled',
       payload_ciphertext = NULL,
       payload_iv = NULL,
       payload_tag = NULL,
       last_error_code = $2,
       last_error_message = $3,
       last_error_class = 'permanent',
       updated_at = now()
     WHERE id = $1 AND status = 'processing'`,
    [record.id, code, message],
  );
  metrics.cancelled += 1;
}

async function handleClaim(
  db: Db,
  record: EmailOutboxRecord,
  deliver: DeliverEmail,
): Promise<void> {
  if (
    !record.payload_ciphertext ||
    !record.payload_iv ||
    !record.payload_tag
  ) {
    await markCancelled(
      db,
      record,
      'payload_missing',
      'The encrypted email payload is no longer available.',
    );
    return;
  }

  let payload: EmailPayload;
  try {
    payload = decryptOutboxPayload<EmailPayload>(record.id, {
      ciphertext: record.payload_ciphertext,
      iv: record.payload_iv,
      tag: record.payload_tag,
    });
  } catch {
    await markCancelled(
      db,
      record,
      'payload_unreadable',
      'The encrypted email payload could not be authenticated.',
    );
    return;
  }

  if (Date.parse(payload.expiresAt) <= Date.now()) {
    await markCancelled(
      db,
      record,
      'event_expired',
      'The verification link expired before the message could be sent.',
    );
    return;
  }

  const tokenTable =
    record.event_type === 'password_reset' ? 'password_reset_tokens' : 'email_verification_tokens';
  const activeToken = await db.query(
    `SELECT 1 FROM ${tokenTable}
     WHERE id = $1 AND used_at IS NULL AND expires_at > now()`,
    [payload.tokenId],
  );
  if (activeToken.rows.length === 0) {
    await markCancelled(
      db,
      record,
      'token_superseded',
      'A newer verification or reset link replaced this message.',
    );
    return;
  }

  const startedAt = Date.now();
  try {
    await deliver(record, payload);
    const duration = Date.now() - startedAt;
    const accepted = await db.query(
      `UPDATE email_outbox SET
         status = 'accepted',
         sent_at = now(),
         payload_ciphertext = NULL,
         payload_iv = NULL,
         payload_tag = NULL,
         last_error_code = NULL,
         last_error_message = NULL,
         last_error_class = NULL,
         updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [record.id],
    );
    if ((accepted.rowCount ?? 0) === 0) {
      // The link was consumed or superseded while SMTP was sending. The
      // message may still have left the provider, but the durable state is
      // cancelled, so do not count it as a successful accepted event.
      metrics.cancelled += 1;
      console.warn(
        `[outbox] completed after cancellation id=${record.id} event=${record.event_type} attempt=${record.attempts}`,
      );
      return;
    }
    metrics.accepted += 1;
    metrics.lastDurationMs = duration;
    console.info(
      `[outbox] accepted id=${record.id} event=${record.event_type} attempt=${record.attempts} durationMs=${duration}`,
    );
  } catch (error) {
    const failure = classifyFailure(error);
    const deadlineReached = record.attempts >= record.max_attempts;
    const finalFailure = failure.classification === 'permanent' || deadlineReached;
    const nextAttemptAt = finalFailure
      ? new Date().toISOString()
      : new Date(Date.now() + retryDelayMs(record.attempts, failure.retryAfterMs)).toISOString();

    const updated = await db.query(
      `UPDATE email_outbox SET
         status = $2,
         next_attempt_at = $3,
         payload_ciphertext = CASE WHEN $7 THEN NULL ELSE payload_ciphertext END,
         payload_iv = CASE WHEN $7 THEN NULL ELSE payload_iv END,
         payload_tag = CASE WHEN $7 THEN NULL ELSE payload_tag END,
         last_error_code = $4,
         last_error_message = $5,
         last_error_class = $6,
         updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [
        record.id,
        finalFailure ? 'failed' : 'pending',
        nextAttemptAt,
        failure.code,
        failure.message,
        failure.classification,
        finalFailure,
      ],
    );
    if ((updated.rowCount ?? 0) === 0) {
      metrics.cancelled += 1;
      console.warn(
        `[outbox] failure arrived after cancellation id=${record.id} event=${record.event_type} attempt=${record.attempts}`,
      );
      return;
    }

    metrics.lastErrorCode = failure.code;
    metrics.lastErrorAt = new Date().toISOString();
    metrics.lastDurationMs = Date.now() - startedAt;
    if (finalFailure) {
      metrics.failed += 1;
      console.error(
        `[outbox] failed id=${record.id} event=${record.event_type} attempt=${record.attempts} code=${failure.code} class=${failure.classification}`,
      );
    } else {
      metrics.retried += 1;
      console.warn(
        `[outbox] retrying id=${record.id} event=${record.event_type} attempt=${record.attempts} code=${failure.code}`,
      );
    }
  }
}

export interface ProcessOutboxOptions {
  db?: Db;
  deliver?: DeliverEmail;
  limit?: number;
}

/**
 * A worker can crash after claiming its final permitted attempt. The row then
 * remains `processing` forever because the claim predicate excludes exhausted
 * attempts. Move those leases to a durable failed state without sending again.
 */
async function failExhaustedLeases(db: Db): Promise<number> {
  const result = await db.query(
    `UPDATE email_outbox SET
       status = 'failed',
       payload_ciphertext = NULL,
       payload_iv = NULL,
       payload_tag = NULL,
       last_error_code = 'lease_expired',
       last_error_message = 'The delivery worker lease expired after the final allowed attempt.',
       last_error_class = 'transient',
       updated_at = now()
     WHERE status = 'processing'
       AND lock_expires_at IS NOT NULL
       AND lock_expires_at < now()
       AND attempts >= max_attempts`,
  );
  const count = result.rowCount ?? 0;
  if (count > 0) metrics.failed += count;
  return count;
}

export async function processOutboxOnce(options: ProcessOutboxOptions = {}): Promise<number> {
  const db = options.db ?? (await getDb());
  const deliver = options.deliver ?? deliverOutboxEmail;
  const limit = Math.max(1, options.limit ?? config.outbox.batchSize);

  await failExhaustedLeases(db);

  let processed = 0;
  for (let index = 0; index < limit; index += 1) {
    const record = await claimOutboxEvent(db);
    if (!record) break;
    await handleClaim(db, record, deliver);
    processed += 1;
  }
  return processed;
}

/** Process one explicit event; used by tests, operators, and retry tooling. */
export async function processOutboxEvent(
  eventId: string,
  options: Omit<ProcessOutboxOptions, 'limit'> = {},
): Promise<DeliveryStatus | null> {
  const db = options.db ?? (await getDb());
  await failExhaustedLeases(db);
  const record = await claimOutboxEvent(db, eventId);
  if (!record) return getDeliveryStatus(eventId, db);
  await handleClaim(db, record, options.deliver ?? deliverOutboxEmail);
  return getDeliveryStatus(eventId, db);
}

export async function getDeliveryStatus(
  eventId: string,
  db?: Db,
): Promise<DeliveryStatus | null> {
  const database = db ?? (await getDb());
  const result = await database.query<{
    status: EmailOutboxRecord['status'];
    attempts: number;
    last_error_class: 'transient' | 'permanent' | null;
    next_attempt_at: string;
    updated_at: string;
  }>(
    `SELECT status, attempts, last_error_class, next_attempt_at, updated_at
     FROM email_outbox WHERE id = $1`,
    [eventId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const nextAttempt = recordDate(row.next_attempt_at);
  const retryAfterSeconds =
    row.status === 'pending'
      ? Math.max(0, Math.ceil((nextAttempt.getTime() - Date.now()) / 1000))
      : null;

  let status: DeliveryStatus['status'];
  switch (row.status) {
    case 'processing':
      status = 'sending';
      break;
    case 'accepted':
      status = 'accepted';
      break;
    case 'failed':
      status = 'failed';
      break;
    case 'cancelled':
      status = 'cancelled';
      break;
    default:
      status = Number(row.attempts) > 0 ? 'retrying' : 'queued';
  }

  return {
    status,
    attempts: Number(row.attempts) || 0,
    lastError: row.last_error_class,
    retryAfterSeconds,
    updatedAt: dateIso(row.updated_at),
  };
}

export interface OutboxStats {
  queued: number;
  processing: number;
  accepted: number;
  failed: number;
  cancelled: number;
  due: number;
  oldestPendingAt: string | null;
}

export async function getOutboxStats(db?: Db): Promise<OutboxStats> {
  const database = db ?? (await getDb());
  // One aggregate keeps readiness checks to a single table scan/group and
  // avoids three round-trips on every load-balancer probe.
  const result = await database.query<{
    pending: number;
    processing: number;
    accepted: number;
    failed: number;
    cancelled: number;
    due: number;
    oldest_pending_at: string | null;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
       COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted,
       COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
       COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
       COUNT(*) FILTER (
         WHERE status = 'pending' AND next_attempt_at <= now()
       )::int AS due,
       MIN(created_at) FILTER (
         WHERE status IN ('pending', 'processing')
       ) AS oldest_pending_at
     FROM email_outbox`,
  );
  const row = result.rows[0];
  return {
    queued: Number(row?.pending) || 0,
    processing: Number(row?.processing) || 0,
    accepted: Number(row?.accepted) || 0,
    failed: Number(row?.failed) || 0,
    cancelled: Number(row?.cancelled) || 0,
    due: Number(row?.due) || 0,
    oldestPendingAt: row?.oldest_pending_at ? dateIso(row.oldest_pending_at) : null,
  };
}

/**
 * Only events whose encrypted payload still exists can be retried. Permanent
 * failures wipe the payload, so recovery is a fresh resend from the UI.
 */
export async function retryFailedEvent(
  eventId: string,
  db?: Db,
): Promise<boolean> {
  const database = db ?? (await getDb());
  const result = await database.query(
    `UPDATE email_outbox SET
       status = 'pending',
       attempts = 0,
       next_attempt_at = now(),
       lock_expires_at = NULL,
       last_error_code = NULL,
       last_error_message = NULL,
       last_error_class = NULL,
       updated_at = now()
     WHERE id = $1 AND status = 'failed' AND payload_ciphertext IS NOT NULL`,
    [eventId],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Token rows are useful for short-lived audit and abuse investigation, but
 * they must not accumulate forever. Payloads in the outbox are already wiped
 * at acceptance/expiry; this removes old empty outbox history and tokens whose
 * expiry passed at least the retention window.
 */
export async function cleanupExpiredEmailRecords(
  db?: Db,
  retentionDays = 30,
): Promise<{ tokensDeleted: number; outboxDeleted: number; sessionsDeleted: number }> {
  const database = db ?? (await getDb());
  const safeDays = Math.max(1, Math.min(365, Math.floor(retentionDays)));
  const cutoff = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();

  const verifyTokens = await database.query(
    `DELETE FROM email_verification_tokens WHERE expires_at < $1`,
    [cutoff],
  );
  const resetTokens = await database.query(
    `DELETE FROM password_reset_tokens WHERE expires_at < $1`,
    [cutoff],
  );
  const outbox = await database.query(
    `DELETE FROM email_outbox
     WHERE status IN ('accepted', 'cancelled', 'failed')
       AND created_at < $1`,
    [cutoff],
  );
  // Expired and long-revoked session records are retained briefly for abuse
  // investigation, then removed. Active sessions are never touched.
  const sessions = await database.query(
    `DELETE FROM auth_sessions
     WHERE expires_at < $1
        OR (revoked_at IS NOT NULL AND revoked_at < $1)`,
    [cutoff],
  );

  return {
    tokensDeleted: (verifyTokens.rowCount ?? 0) + (resetTokens.rowCount ?? 0),
    outboxDeleted: outbox.rowCount ?? 0,
    sessionsDeleted: sessions.rowCount ?? 0,
  };
}

let workerTimer: NodeJS.Timeout | null = null;
let workerActive: Promise<void> | null = null;
let workerStopping = false;
let lastCleanupAt = 0;
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

async function workerCycle(): Promise<void> {
  const count = await processOutboxOnce();
  if (count > 0 && !config.isTest) {
    console.info(`[outbox] processed ${count} event(s).`);
  }

  if (Date.now() - lastCleanupAt >= CLEANUP_INTERVAL_MS) {
    lastCleanupAt = Date.now();
    try {
      const cleaned = await cleanupExpiredEmailRecords();
      if (cleaned.tokensDeleted > 0 || cleaned.outboxDeleted > 0 || cleaned.sessionsDeleted > 0) {
        console.info(
          `[outbox] cleanup removed ${cleaned.tokensDeleted} expired token(s), ${cleaned.outboxDeleted} old event(s), and ${cleaned.sessionsDeleted} expired session(s).`,
        );
      }
    } catch (error) {
      // Cleanup failure must not stop delivery; it retries on a later tick.
      console.warn(`[outbox] cleanup failed code=${safeMailErrorCode(error)}`);
    }
  }
}

function workerTick(): void {
  if (workerStopping || workerActive) return;
  workerActive = workerCycle()
    .catch((error) => {
      console.error(`[outbox] worker tick failed code=${safeMailErrorCode(error)}`);
    })
    .finally(() => {
      workerActive = null;
    });
}

export function startOutboxWorker(): void {
  if (!config.outbox.enabled || workerTimer) return;
  workerStopping = false;
  workerTimer = setInterval(workerTick, config.outbox.intervalMs);
  workerTimer.unref();
  workerTick();
}

export async function stopOutboxWorker(): Promise<void> {
  workerStopping = true;
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
  await workerActive?.catch(() => undefined);
}

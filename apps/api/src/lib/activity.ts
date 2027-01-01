import type { DbClient } from '../db/index.js';
import { newId } from './ids.js';

interface NotificationInput {
  userId: string;
  actorId?: string | null;
  type: string;
  message: string;
  postId?: string | null;
}

/**
 * Create an in-app notification. Self-actions are intentionally silent so
 * authors are not notified about their own comments or edits.
 */
export async function createNotification(db: DbClient, input: NotificationInput): Promise<void> {
  if (input.actorId && input.actorId === input.userId) return;
  await db.query(
    `INSERT INTO notifications (id, user_id, actor_id, type, message, post_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      newId(),
      input.userId,
      input.actorId ?? null,
      input.type,
      input.message.slice(0, 500),
      input.postId ?? null,
    ],
  );
}

interface AuditInput {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/** Immutable trail for verification, faculty, and moderation decisions. */
export async function audit(db: DbClient, input: AuditInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      newId(),
      input.actorId,
      input.action,
      input.entityType,
      input.entityId ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
    ],
  );
}

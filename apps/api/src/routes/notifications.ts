import { Router } from 'express';
import type {
  FacultyStatus,
  Notification,
  NotificationPage,
  UserRole,
} from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler } from '../lib/errors.js';
import { requireAuth } from '../lib/auth.js';
import { toIso, type DateLike } from '../lib/identity.js';

export const notificationsRouter = Router();

interface NotificationRow {
  id: string;
  type: string;
  message: string;
  post_id: string | null;
  post_title: string | null;
  is_read: boolean;
  created_at: DateLike;
  actor_id: string | null;
  actor_handle: string | null;
  actor_display_name: string | null;
  actor_role: UserRole | null;
  actor_faculty_status: FacultyStatus | null;
}

notificationsRouter.get(
  '/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const result = await db.query<NotificationRow>(
      `SELECT
         n.id, n.type, n.message, n.is_read, n.created_at,
         n.post_id, p.title AS post_title,
         a.id AS actor_id, a.handle AS actor_handle,
         a.display_name AS actor_display_name,
         a.role AS actor_role, a.faculty_status AS actor_faculty_status
       FROM notifications n
       LEFT JOIN posts p ON p.id = n.post_id
       LEFT JOIN users a ON a.id = n.actor_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [req.auth!.user.id],
    );

    const notifications: Notification[] = result.rows.map((row) => ({
      id: row.id,
      type: row.type,
      message: row.message,
      postId: row.post_id,
      postTitle: row.post_title,
      isRead: Boolean(row.is_read),
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
      actor:
        row.actor_id &&
        row.actor_handle &&
        row.actor_display_name &&
        row.actor_role &&
        row.actor_faculty_status
          ? {
              id: row.actor_id,
              handle: row.actor_handle,
              displayName: row.actor_display_name,
              role: row.actor_role,
              facultyStatus: row.actor_faculty_status,
            }
          : null,
    }));

    const unread = await db.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
      [req.auth!.user.id],
    );

    const page: NotificationPage = {
      notifications,
      unreadCount: Number(unread.rows[0]?.count ?? 0),
    };
    res.json(page);
  }),
);

notificationsRouter.post(
  '/notifications/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [
      req.auth!.user.id,
    ]);
    res.json({ message: 'All notifications marked as read.' });
  }),
);

notificationsRouter.post(
  '/notifications/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    await db.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [req.params.id!, req.auth!.user.id],
    );
    res.json({ message: 'Notification marked as read.' });
  }),
);

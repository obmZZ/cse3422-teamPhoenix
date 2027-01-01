import { Router } from 'express';
import { z } from 'zod';
import { changePasswordSchema, updateProfileSchema } from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import {
  hashPassword,
  requireAuth,
  revokeAllSessions,
  verifyPassword,
} from '../lib/auth.js';
import { mapCurrentUser } from '../lib/identity.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { cancelPendingEmails } from '../services/emailOutbox.js';
import {
  findUserRowById,
  getPublicProfile,
  listProfileAnswers,
  searchPeople,
} from '../services/users.js';

export const usersRouter = Router();

const peopleQuery = z.object({
  q: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});

usersRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    const query = parseQuery(peopleQuery, req.query);
    const db = await getDb();
    res.json({ users: await searchPeople(db, query.q, query.limit) });
  }),
);

/** Own profile updates are account management, available before full activation. */
usersRouter.patch(
  '/users/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = parseBody(updateProfileSchema, req.body);
    const db = await getDb();
    const userId = req.auth!.user.id;

    const department = await db.query(
      `SELECT 1 FROM departments d
       JOIN users u ON u.university_id = d.university_id
       WHERE d.id = $1 AND u.id = $2`,
      [input.departmentId, userId],
    );
    if (department.rows.length === 0) {
      throw ApiError.badRequest('Choose a valid department.', {
        departmentId: 'Choose a valid department.',
      });
    }

    if (input.academicSessionId) {
      const session = await db.query(
        `SELECT 1 FROM academic_sessions s
         JOIN users u ON u.university_id = s.university_id
         WHERE s.id = $1 AND u.id = $2`,
        [input.academicSessionId, userId],
      );
      if (session.rows.length === 0) {
        throw ApiError.badRequest('Choose a valid academic session.', {
          academicSessionId: 'Choose a valid academic session.',
        });
      }
    }

    const handleTaken = await db.query('SELECT 1 FROM users WHERE handle = $1 AND id <> $2', [
      input.handle,
      userId,
    ]);
    if (handleTaken.rows.length > 0) {
      throw ApiError.conflict('That handle is already taken.', {
        handle: 'That handle is already taken.',
      });
    }

    await db.query(
      `UPDATE users SET
         display_name = $1, handle = $2, bio = $3,
         department_id = $4, academic_session_id = $5, updated_at = now()
       WHERE id = $6`,
      [
        input.displayName,
        input.handle,
        input.bio?.trim() || null,
        input.departmentId,
        input.academicSessionId ?? null,
        userId,
      ],
    ).catch((error: unknown) => {
      // The availability check above can race another update. Map the unique
      // constraint to the same field-level conflict instead of a 500.
      if ((error as { code?: string }).code === '23505') {
        throw ApiError.conflict('That handle is already taken.', {
          handle: 'That handle is already taken.',
        });
      }
      throw error;
    });

    const updated = await findUserRowById(db, userId);
    if (!updated) throw ApiError.notFound('Account not found.');
    res.json({ user: mapCurrentUser(updated), message: 'Profile updated.' });
  }),
);

usersRouter.post(
  '/users/me/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = parseBody(changePasswordSchema, req.body);
    const db = await getDb();
    const userId = req.auth!.user.id;
    const result = await db.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId],
    );
    const currentHash = result.rows[0]?.password_hash;
    if (!currentHash || !(await verifyPassword(input.currentPassword, currentHash))) {
      throw ApiError.badRequest('Your current password is incorrect.', {
        currentPassword: 'Your current password is incorrect.',
      });
    }

    const newHash = await hashPassword(input.newPassword);
    await db.transaction(async (tx) => {
      await tx.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [
        newHash,
        userId,
      ]);
      // A password change invalidates every outstanding recovery link too,
      // not only other browser sessions. Otherwise a reset link requested
      // before the change could later replace the new password.
      await tx.query(
        'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
        [userId],
      );
      await cancelPendingEmails(tx, userId, 'password_reset', 'password_changed');
    });
    // Keep this browser signed in, but invalidate every other session.
    await revokeAllSessions(userId, req.auth!.sessionId);

    res.json({ message: 'Password changed. Other sessions have been signed out.' });
  }),
);

usersRouter.post(
  '/users/me/sessions/revoke',
  requireAuth,
  asyncHandler(async (req, res) => {
    await revokeAllSessions(req.auth!.user.id, req.auth!.sessionId);
    res.json({ message: 'All other sessions have been signed out.' });
  }),
);

usersRouter.get(
  '/users/:handle',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const profile = await getPublicProfile(db, req.params.handle!.toLowerCase());
    if (!profile) throw ApiError.notFound('That Qonnect member could not be found.');
    res.json(profile);
  }),
);

usersRouter.get(
  '/users/:handle/answers',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const profile = await getPublicProfile(db, req.params.handle!.toLowerCase());
    if (!profile) throw ApiError.notFound('That Qonnect member could not be found.');
    res.json({ answers: await listProfileAnswers(db, req.params.handle!.toLowerCase()) });
  }),
);

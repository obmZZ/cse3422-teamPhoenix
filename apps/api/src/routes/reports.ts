import { Router } from 'express';
import { reportSchema } from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import { requireParticipant } from '../lib/auth.js';
import { newId } from '../lib/ids.js';
import { parseBody } from '../lib/validate.js';

export const reportsRouter = Router();

interface ReportTarget {
  author_id: string;
  preview: string;
}

/**
 * Resolve a polymorphic report target and confirm it is publicly available.
 * We store a type/id pair because posts, comments, and answers live in
 * separate tables; the resolver keeps that lookup explicit and safe.
 */
async function resolveTarget(
  db: Awaited<ReturnType<typeof getDb>>,
  targetType: 'post' | 'comment' | 'answer',
  targetId: string,
): Promise<ReportTarget | null> {
  if (targetType === 'post') {
    const result = await db.query<{ author_id: string; title: string; status: string }>(
      'SELECT author_id, title, status FROM posts WHERE id = $1',
      [targetId],
    );
    const row = result.rows[0];
    return row && row.status === 'published'
      ? { author_id: row.author_id, preview: row.title }
      : null;
  }

  if (targetType === 'comment') {
    const result = await db.query<{
      author_id: string;
      body: string;
      status: string;
      post_status: string;
    }>(
      `SELECT c.author_id, c.body, c.status, p.status AS post_status
       FROM comments c JOIN posts p ON p.id = c.post_id
       WHERE c.id = $1`,
      [targetId],
    );
    const row = result.rows[0];
    return row && row.status === 'published' && row.post_status === 'published'
      ? { author_id: row.author_id, preview: row.body.slice(0, 160) }
      : null;
  }

  const result = await db.query<{
    author_id: string;
    body: string;
    status: string;
    post_status: string;
  }>(
    `SELECT a.author_id, a.body, a.status, p.status AS post_status
     FROM answers a JOIN posts p ON p.id = a.post_id
     WHERE a.id = $1`,
    [targetId],
  );
  const row = result.rows[0];
  return row && row.status === 'published' && row.post_status === 'published'
    ? { author_id: row.author_id, preview: row.body.slice(0, 160) }
    : null;
}

reportsRouter.post(
  '/reports',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(reportSchema, req.body);
    const db = await getDb();
    const target = await resolveTarget(db, input.targetType, input.targetId);
    if (!target) throw ApiError.notFound('That content is no longer available to report.');
    if (target.author_id === req.auth!.user.id) {
      throw ApiError.badRequest('You cannot report your own content.');
    }

    const existing = await db.query(
      `SELECT 1 FROM reports
       WHERE reporter_id = $1 AND target_type = $2 AND target_id = $3 AND status = 'open'`,
      [req.auth!.user.id, input.targetType, input.targetId],
    );
    if (existing.rows.length > 0) {
      throw ApiError.conflict('You already have an open report for this content.');
    }

    try {
      await db.query(
        `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          newId(),
          req.auth!.user.id,
          input.targetType,
          input.targetId,
          input.reason,
          input.details?.trim() || null,
        ],
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw ApiError.conflict('You already have an open report for this content.');
      }
      throw error;
    }

    res.status(201).json({
      message: 'Report received. A moderator will review it.',
    });
  }),
);

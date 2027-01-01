import { Router } from 'express';
import type { OverviewResponse } from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler } from '../lib/errors.js';
import { listSubjects } from '../services/academic.js';
import { listPosts } from '../services/posts.js';

export const publicRouter = Router();

/** Real, live public metrics for the landing page. No decorative fake counts. */
publicRouter.get(
  '/public/overview',
  asyncHandler(async (_req, res) => {
    const db = await getDb();

    const [counts, subjects, feed] = await Promise.all([
      db.query<{
        members: number;
        posts: number;
        answers: number;
        subjects: number;
        faculty_verified: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM users WHERE account_status = 'active') AS members,
           (SELECT COUNT(*)::int FROM posts WHERE status = 'published') AS posts,
           (SELECT COUNT(*)::int FROM answers a
             JOIN posts p ON p.id = a.post_id
             WHERE a.status = 'published' AND p.status = 'published') AS answers,
           (SELECT COUNT(*)::int FROM subjects) AS subjects,
           (SELECT COUNT(*)::int FROM answers a
             JOIN posts p ON p.id = a.post_id
             WHERE a.is_faculty_verified = TRUE AND a.status = 'published'
               AND p.status = 'published') AS faculty_verified`,
      ),
      listSubjects(db, { limit: 6 }),
      listPosts(
        db,
        {
          sort: 'popular',
          page: 1,
          limit: 3,
        },
        null,
      ),
    ]);

    const stats = counts.rows[0];
    const response: OverviewResponse = {
      stats: {
        members: Number(stats?.members ?? 0),
        posts: Number(stats?.posts ?? 0),
        answers: Number(stats?.answers ?? 0),
        subjects: Number(stats?.subjects ?? 0),
        facultyVerified: Number(stats?.faculty_verified ?? 0),
      },
      featured: feed.posts,
      subjects,
    };

    res.json(response);
  }),
);

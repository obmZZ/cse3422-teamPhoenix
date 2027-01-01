import { Router } from 'express';
import { z } from 'zod';
import {
  createAnswerSchema,
  createCommentSchema,
  createPostSchema,
  evaluateAnswerSchema,
  feedQuerySchema,
  minimumPostBodyLength,
  updatePostSchema,
  type Comment,
} from '@qonnect/shared';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import { requireFaculty, requireParticipant } from '../lib/auth.js';
import { audit, createNotification } from '../lib/activity.js';
import { newId } from '../lib/ids.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { getAnswerView, getPostDetail, listPosts } from '../services/posts.js';
import { syncPostMedia, syncPostTags } from '../services/postMutations.js';

export const postsRouter = Router();

/** Ensure the selected subject and session belong to the viewer's university. */
async function verifyAcademicContext(
  db: Awaited<ReturnType<typeof getDb>>,
  universityId: string,
  subjectId: string,
  sessionId?: string | null,
): Promise<void> {
  const subject = await db.query<{ university_id: string }>(
    `SELECT d.university_id FROM subjects s
     JOIN departments d ON d.id = s.department_id
     WHERE s.id = $1`,
    [subjectId],
  );
  const row = subject.rows[0];
  if (!row || row.university_id !== universityId) {
    throw ApiError.badRequest('Choose a valid subject.', { subjectId: 'Choose a valid subject.' });
  }
  if (sessionId) {
    const session = await db.query(
      'SELECT 1 FROM academic_sessions WHERE id = $1 AND university_id = $2',
      [sessionId, row.university_id],
    );
    if (session.rows.length === 0) {
      throw ApiError.badRequest('Choose a valid academic session.', {
        academicSessionId: 'Choose a valid academic session.',
      });
    }
  }
}

function assertImageLimit(imageIds: string[]): void {
  if (imageIds.length > config.maxImagesPerPost) {
    throw ApiError.badRequest(`You can attach up to ${config.maxImagesPerPost} images.`, {
      imageIds: `You can attach up to ${config.maxImagesPerPost} images.`,
    });
  }
}

postsRouter.get(
  '/posts',
  asyncHandler(async (req, res) => {
    const query = parseQuery(feedQuerySchema, req.query);
    const db = await getDb();
    const feed = await listPosts(
      db,
      {
        sort: query.sort,
        type: query.type,
        subject: query.subject,
        department: query.department,
        session: query.session,
        author: query.author,
        q: query.q,
        page: query.page,
        limit: query.limit,
      },
      req.auth?.user ?? null,
    );
    res.json(feed);
  }),
);

postsRouter.get(
  '/posts/:id',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const post = await getPostDetail(db, req.params.id!, req.auth?.user ?? null);
    if (!post) throw ApiError.notFound('That post could not be found.');
    res.json({ post });
  }),
);

postsRouter.post(
  '/posts',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(createPostSchema, req.body);
    assertImageLimit(input.imageIds);
    const db = await getDb();
    const viewer = req.auth!.user;
    await verifyAcademicContext(
      db,
      viewer.universityId,
      input.subjectId,
      input.academicSessionId,
    );

    const postId = newId();

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO posts (
           id, author_id, subject_id, academic_session_id, type, title, body
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          postId,
          viewer.id,
          input.subjectId,
          input.academicSessionId ?? null,
          input.type,
          input.title,
          input.body,
        ],
      );
      await syncPostMedia(tx, postId, viewer.id, input.imageIds, input.title);
      await syncPostTags(tx, postId, input.tags);
    });

    const post = await getPostDetail(db, postId, viewer);
    if (!post) throw new Error('Post was created but could not be loaded.');
    res.status(201).json({ post, message: 'Published to the Qonnect community.' });
  }),
);

postsRouter.patch(
  '/posts/:id',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(updatePostSchema, req.body);
    assertImageLimit(input.imageIds);
    const db = await getDb();
    const existing = await db.query<{ author_id: string; type: string; status: string }>(
      'SELECT author_id, type, status FROM posts WHERE id = $1',
      [req.params.id!],
    );
    const post = existing.rows[0];
    if (!post) throw ApiError.notFound('That post could not be found.');
    if (post.author_id !== req.auth!.user.id) {
      throw ApiError.forbidden('Only the author can edit this post.');
    }
    if (post.status !== 'published') {
      throw ApiError.forbidden('Hidden or removed posts cannot be edited.');
    }
    if (post.type === 'image' && input.imageIds.length === 0) {
      throw ApiError.badRequest('Image posts need at least one image.', {
        imageIds: 'Keep at least one image on this post.',
      });
    }

    const minimumBody = minimumPostBodyLength(post.type);
    if (input.body.length < minimumBody) {
      throw ApiError.badRequest(
        post.type === 'image'
          ? 'Add a short, meaningful caption for the image.'
          : `Add at least ${minimumBody} characters of academic context.`,
        {
          body:
            post.type === 'image'
              ? 'Add a short, meaningful caption for the image.'
              : `Add at least ${minimumBody} characters of academic context.`,
        },
      );
    }

    await verifyAcademicContext(
      db,
      req.auth!.user.universityId,
      input.subjectId,
      input.academicSessionId,
    );
    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE posts SET
           title = $1, body = $2, subject_id = $3, academic_session_id = $4,
           is_edited = TRUE, updated_at = now()
         WHERE id = $5`,
        [
          input.title,
          input.body,
          input.subjectId,
          input.academicSessionId ?? null,
          req.params.id!,
        ],
      );
      await syncPostMedia(tx, req.params.id!, req.auth!.user.id, input.imageIds, input.title);
      await syncPostTags(tx, req.params.id!, input.tags);
    });

    const updated = await getPostDetail(db, req.params.id!, req.auth!.user);
    if (!updated) throw ApiError.notFound();
    res.json({ post: updated, message: 'Post updated.' });
  }),
);

postsRouter.delete(
  '/posts/:id',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const existing = await db.query<{ author_id: string; status: string }>(
      'SELECT author_id, status FROM posts WHERE id = $1',
      [req.params.id!],
    );
    const post = existing.rows[0];
    if (!post) throw ApiError.notFound('That post could not be found.');
    if (post.author_id !== req.auth!.user.id) {
      throw ApiError.forbidden('Only the author can delete this post.');
    }
    if (post.status !== 'published') throw ApiError.notFound();

    await db.transaction(async (tx) => {
      await tx.query(`UPDATE posts SET status = 'removed', updated_at = now() WHERE id = $1`, [
        req.params.id!,
      ]);
      await audit(tx, {
        actorId: req.auth!.user.id,
        action: 'post.delete',
        entityType: 'post',
        entityId: req.params.id!,
      });
    });
    res.status(204).end();
  }),
);

/** One toggle endpoint; the unique key makes duplicate upvote rows impossible. */
postsRouter.post(
  '/posts/:id/upvote',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const postResult = await db.query<{ author_id: string; title: string; status: string }>(
      'SELECT author_id, title, status FROM posts WHERE id = $1',
      [req.params.id!],
    );
    const post = postResult.rows[0];
    if (!post || post.status !== 'published') throw ApiError.notFound('That post is unavailable.');

    const viewer = req.auth!.user;
    if (post.author_id === viewer.id) {
      throw ApiError.badRequest('You cannot upvote your own post.');
    }
    const outcome = await db.transaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO post_upvotes (post_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (post_id, user_id) DO NOTHING
         RETURNING post_id`,
        [req.params.id!, viewer.id],
      );

      const upvoted = inserted.rows.length > 0;
      if (!upvoted) {
        await tx.query('DELETE FROM post_upvotes WHERE post_id = $1 AND user_id = $2', [
          req.params.id!,
          viewer.id,
        ]);
      } else {
        await createNotification(tx, {
          userId: post.author_id,
          actorId: viewer.id,
          type: 'upvote',
          message: `${viewer.displayName} upvoted your post “${post.title}”.`,
          postId: req.params.id!,
        });
      }

      const count = await tx.query<{ count: number }>(
        'SELECT COUNT(*)::int AS count FROM post_upvotes WHERE post_id = $1',
        [req.params.id!],
      );
      return { upvoted, count: Number(count.rows[0]?.count ?? 0) };
    });

    res.json(outcome);
  }),
);

postsRouter.post(
  '/posts/:id/comments',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(createCommentSchema, req.body);
    const db = await getDb();
    const postResult = await db.query<{ author_id: string; title: string; status: string }>(
      'SELECT author_id, title, status FROM posts WHERE id = $1',
      [req.params.id!],
    );
    const post = postResult.rows[0];
    if (!post || post.status !== 'published') throw ApiError.notFound('That post is unavailable.');

    const viewer = req.auth!.user;
    const commentId = newId();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO comments (id, post_id, author_id, body)
         VALUES ($1, $2, $3, $4)`,
        [commentId, req.params.id!, viewer.id, input.body],
      );
      await createNotification(tx, {
        userId: post.author_id,
        actorId: viewer.id,
        type: 'comment',
        message: `${viewer.displayName} commented on “${post.title}”.`,
        postId: req.params.id!,
      });
    });

    const comment: Comment = {
      id: commentId,
      body: input.body,
      author: {
        id: viewer.id,
        handle: viewer.handle,
        displayName: viewer.displayName,
        role: viewer.role,
        facultyStatus: viewer.facultyStatus,
      },
      status: 'published',
      createdAt: new Date().toISOString(),
      canEdit: false,
      canDelete: true,
    };
    res.status(201).json({ comment, message: 'Comment added.' });
  }),
);

postsRouter.delete(
  '/comments/:id',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const result = await db.query<{
      author_id: string;
      status: string;
      post_id: string;
      post_author_id: string;
    }>(
      `SELECT c.author_id, c.status, c.post_id, p.author_id AS post_author_id
       FROM comments c JOIN posts p ON p.id = c.post_id
       WHERE c.id = $1`,
      [req.params.id!],
    );
    const comment = result.rows[0];
    if (!comment || comment.status !== 'published') throw ApiError.notFound();

    const viewer = req.auth!.user;
    const canDelete = viewer.id === comment.author_id || viewer.permissions.canModerate;
    if (!canDelete) throw ApiError.forbidden('You cannot delete that comment.');

    await db.transaction(async (tx) => {
      await tx.query(`UPDATE comments SET status = 'removed', updated_at = now() WHERE id = $1`, [
        req.params.id!,
      ]);
      if (viewer.id !== comment.author_id) {
        await audit(tx, {
          actorId: viewer.id,
          action: 'comment.moderate_remove',
          entityType: 'comment',
          entityId: req.params.id!,
          metadata: { postId: comment.post_id },
        });
      }
    });
    res.status(204).end();
  }),
);

postsRouter.post(
  '/posts/:id/answers',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(createAnswerSchema, req.body);
    const db = await getDb();
    const postResult = await db.query<{
      author_id: string;
      title: string;
      type: string;
      status: string;
    }>('SELECT author_id, title, type, status FROM posts WHERE id = $1', [req.params.id!]);
    const post = postResult.rows[0];
    if (!post || post.status !== 'published') throw ApiError.notFound('That post is unavailable.');
    if (post.type !== 'question') {
      throw ApiError.badRequest('Only question posts accept structured answers.');
    }

    const viewer = req.auth!.user;
    const answerId = newId();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO answers (id, post_id, author_id, body)
         VALUES ($1, $2, $3, $4)`,
        [answerId, req.params.id!, viewer.id, input.body],
      );
      await createNotification(tx, {
        userId: post.author_id,
        actorId: viewer.id,
        type: 'answer',
        message: `${viewer.displayName} answered your question “${post.title}”.`,
        postId: req.params.id!,
      });
    });

    const answer = await getAnswerView(db, answerId, viewer);
    if (!answer) throw new Error('Answer was created but could not be loaded.');
    res.status(201).json({ answer, message: 'Your answer has been posted.' });
  }),
);

postsRouter.patch(
  '/answers/:id',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(createAnswerSchema, req.body);
    const db = await getDb();
    const result = await db.query<{ author_id: string; status: string }>(
      'SELECT author_id, status FROM answers WHERE id = $1',
      [req.params.id!],
    );
    const answer = result.rows[0];
    if (!answer || answer.status !== 'published') throw ApiError.notFound();
    if (answer.author_id !== req.auth!.user.id) {
      throw ApiError.forbidden('Only the author can edit this answer.');
    }

    await db.query(
      'UPDATE answers SET body = $1, is_edited = TRUE, updated_at = now() WHERE id = $2',
      [input.body, req.params.id!],
    );
    const view = await getAnswerView(db, req.params.id!, req.auth!.user);
    res.json({ answer: view, message: 'Answer updated.' });
  }),
);

postsRouter.delete(
  '/answers/:id',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const result = await db.query<{ author_id: string; status: string; post_id: string }>(
      'SELECT author_id, status, post_id FROM answers WHERE id = $1',
      [req.params.id!],
    );
    const answer = result.rows[0];
    if (!answer || answer.status !== 'published') throw ApiError.notFound();
    if (answer.author_id !== req.auth!.user.id) {
      throw ApiError.forbidden('Only the author can delete this answer.');
    }

    await db.transaction(async (tx) => {
      await tx.query(`UPDATE answers SET status = 'removed', updated_at = now() WHERE id = $1`, [
        req.params.id!,
      ]);
      await tx.query(
        'UPDATE posts SET accepted_answer_id = NULL WHERE id = $1 AND accepted_answer_id = $2',
        [answer.post_id, req.params.id!],
      );
    });
    res.status(204).end();
  }),
);

/** One correctness evaluation per user per answer, updated atomically. */
postsRouter.put(
  '/answers/:id/evaluation',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const input = parseBody(evaluateAnswerSchema, req.body);
    const db = await getDb();
    const result = await db.query<{
      author_id: string;
      post_id: string;
      answer_status: string;
      post_status: string;
      post_title: string;
    }>(
      `SELECT a.author_id, a.post_id, a.status AS answer_status,
              p.status AS post_status, p.title AS post_title
       FROM answers a JOIN posts p ON p.id = a.post_id
       WHERE a.id = $1`,
      [req.params.id!],
    );
    const answer = result.rows[0];
    if (!answer || answer.answer_status !== 'published' || answer.post_status !== 'published') {
      throw ApiError.notFound('That answer is unavailable.');
    }
    if (answer.author_id === req.auth!.user.id) {
      throw ApiError.forbidden('You cannot evaluate your own answer.');
    }

    const viewer = req.auth!.user;
    await db.transaction(async (tx) => {
      const previous = await tx.query<{ verdict: string }>(
        `SELECT verdict FROM answer_evaluations
         WHERE answer_id = $1 AND evaluator_id = $2
         FOR UPDATE`,
        [req.params.id!, viewer.id],
      );

      await tx.query(
        `INSERT INTO answer_evaluations (id, answer_id, evaluator_id, verdict, explanation)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (answer_id, evaluator_id) DO UPDATE SET
           verdict = EXCLUDED.verdict,
           explanation = EXCLUDED.explanation,
           updated_at = now()`,
        [
          newId(),
          req.params.id!,
          viewer.id,
          input.verdict,
          input.verdict === 'incorrect' ? input.explanation?.trim() ?? null : null,
        ],
      );

      if (previous.rows[0]?.verdict !== input.verdict) {
        await createNotification(tx, {
          userId: answer.author_id,
          actorId: viewer.id,
          type: 'evaluation',
          message: `${viewer.displayName} marked your answer ${
            input.verdict === 'correct' ? 'as correct' : 'for correction'
          } on “${answer.post_title}”.`,
          postId: answer.post_id,
        });
      }

      await audit(tx, {
        actorId: viewer.id,
        action: 'answer.evaluate',
        entityType: 'answer',
        entityId: req.params.id!,
        metadata: {
          verdict: input.verdict,
          previousVerdict: previous.rows[0]?.verdict ?? null,
        },
      });
    });

    const view = await getAnswerView(db, req.params.id!, viewer);
    res.json({ answer: view, message: 'Evaluation saved.' });
  }),
);

/** Only the asker can accept an answer, and never their own answer. */
postsRouter.post(
  '/answers/:id/accept',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const result = await db.query<{
      post_id: string;
      author_id: string;
      post_author_id: string;
      answer_status: string;
      post_type: string;
      post_status: string;
      accepted_answer_id: string | null;
    }>(
      `SELECT a.post_id, a.author_id, p.author_id AS post_author_id,
              a.status AS answer_status, p.type AS post_type,
              p.status AS post_status, p.accepted_answer_id
       FROM answers a JOIN posts p ON p.id = a.post_id
       WHERE a.id = $1`,
      [req.params.id!],
    );
    const answer = result.rows[0];
    if (!answer || answer.answer_status !== 'published' || answer.post_status !== 'published') {
      throw ApiError.notFound('That answer is unavailable.');
    }
    if (answer.post_type !== 'question') throw ApiError.badRequest('Only answers to questions can be accepted.');
    if (answer.post_author_id !== req.auth!.user.id) {
      throw ApiError.forbidden('Only the person who asked can accept an answer.');
    }
    if (answer.author_id === req.auth!.user.id) {
      throw ApiError.forbidden('You cannot accept your own answer.');
    }

    const nextAccepted = await db.transaction(async (tx) => {
      const locked = await tx.query<{ accepted_answer_id: string | null }>(
        'SELECT accepted_answer_id FROM posts WHERE id = $1 FOR UPDATE',
        [answer.post_id],
      );
      const next =
        locked.rows[0]?.accepted_answer_id === req.params.id! ? null : req.params.id!;
      await tx.query(
        'UPDATE posts SET accepted_answer_id = $1, updated_at = now() WHERE id = $2',
        [next, answer.post_id],
      );

      if (next) {
        await createNotification(tx, {
          userId: answer.author_id,
          actorId: req.auth!.user.id,
          type: 'accepted',
          message: `${req.auth!.user.displayName} accepted your answer.`,
          postId: answer.post_id,
        });
      }
      return next;
    });

    res.json({
      acceptedAnswerId: nextAccepted,
      message: nextAccepted ? 'Answer accepted.' : 'Answer acceptance removed.',
    });
  }),
);

const facultyNoteSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

postsRouter.post(
  '/answers/:id/faculty-verify',
  requireFaculty,
  asyncHandler(async (req, res) => {
    const { note } = parseBody(facultyNoteSchema, req.body ?? {});
    const db = await getDb();
    const result = await db.query<{
      author_id: string;
      post_id: string;
      status: string;
      post_status: string;
      post_title: string;
    }>(
      `SELECT a.author_id, a.post_id, a.status, p.status AS post_status, p.title AS post_title
       FROM answers a JOIN posts p ON p.id = a.post_id
       WHERE a.id = $1`,
      [req.params.id!],
    );
    const answer = result.rows[0];
    if (!answer || answer.status !== 'published' || answer.post_status !== 'published') {
      throw ApiError.notFound('That answer is unavailable.');
    }

    const viewer = req.auth!.user;
    if (answer.author_id === viewer.id) {
      throw ApiError.forbidden('You cannot verify your own answer.');
    }
    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE answers SET
           is_faculty_verified = TRUE,
           faculty_verified_by = $1,
           faculty_verified_at = now(),
           faculty_verification_note = $3,
           updated_at = now()
         WHERE id = $2`,
        [viewer.id, req.params.id!, note?.trim() || null],
      );
      await audit(tx, {
        actorId: viewer.id,
        action: 'answer.faculty_verify',
        entityType: 'answer',
        entityId: req.params.id!,
        metadata: { postId: answer.post_id, note: note ?? null },
      });
      await createNotification(tx, {
        userId: answer.author_id,
        actorId: viewer.id,
        type: 'faculty_verified',
        message: `Faculty verified your answer on “${answer.post_title}”.`,
        postId: answer.post_id,
      });
    });

    // Reuse the detail view to confirm the public trust badge.
    const post = await getPostDetail(db, answer.post_id, viewer);
    res.json({ answer: post?.answers.find((item) => item.id === req.params.id!) ?? null });
  }),
);

postsRouter.delete(
  '/answers/:id/faculty-verify',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const result = await db.query<{
      post_id: string;
      author_id: string;
      faculty_verified_by: string | null;
      status: string;
    }>('SELECT post_id, author_id, faculty_verified_by, status FROM answers WHERE id = $1', [
      req.params.id!,
    ]);
    const answer = result.rows[0];
    if (!answer || answer.status !== 'published') throw ApiError.notFound();

    const viewer = req.auth!.user;
    const isVerifier = viewer.permissions.canFacultyVerify && answer.faculty_verified_by === viewer.id;
    if (!viewer.permissions.canAdminister && !isVerifier) {
      throw ApiError.forbidden('Only the verifying faculty member or an administrator can remove this status.');
    }

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE answers SET
           is_faculty_verified = FALSE,
           faculty_verified_by = NULL,
           faculty_verified_at = NULL,
           faculty_verification_note = NULL,
           updated_at = now()
         WHERE id = $1`,
        [req.params.id!],
      );
      await audit(tx, {
        actorId: viewer.id,
        action: 'answer.faculty_unverify',
        entityType: 'answer',
        entityId: req.params.id!,
        metadata: { postId: answer.post_id },
      });
    });

    const post = await getPostDetail(db, answer.post_id, viewer);
    res.json({ answer: post?.answers.find((item) => item.id === req.params.id!) ?? null });
  }),
);

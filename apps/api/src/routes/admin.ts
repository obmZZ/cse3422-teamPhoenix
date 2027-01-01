import { Router } from 'express';
import { z } from 'zod';
import {
  adminReviewSchema,
  createAcademicSessionSchema,
  createDepartmentSchema,
  createSubjectSchema,
  facultyApprovalSchema,
  grantFacultySchema,
  moderationActionSchema,
  resolveReportSchema,
  type AdminFaculty,
  type AdminStats,
  type AdminStudent,
  type AuditEntry,
  type Report,
} from '@qonnect/shared';
import { getDb } from '../db/index.js';
import { asyncHandler, ApiError } from '../lib/errors.js';
import { requireAdmin, requireModerator } from '../lib/auth.js';
import { audit, createNotification } from '../lib/activity.js';
import { getMailHealth } from '../lib/mailer.js';
import { getOutboxStats } from '../services/emailOutbox.js';
import { newId, slugify } from '../lib/ids.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { mapAuthor, toIso, type AuthorRow, type DateLike } from '../lib/identity.js';

export const adminRouter = Router();

/** Generate a unique public slug for admin-created academic records. */
async function uniqueSlug(
  db: Awaited<ReturnType<typeof getDb>>,
  table: 'departments' | 'subjects',
  base: string,
): Promise<string> {
  const root = slugify(base) || 'item';
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
    const exists = await db.query(`SELECT 1 FROM ${table} WHERE slug = $1`, [candidate]);
    if (exists.rows.length === 0) return candidate;
  }
  return `${root}-${newId().slice(0, 6)}`;
}

adminRouter.get(
  '/admin/stats',
  requireModerator,
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const result = await db.query<{
      students: number;
      pending_students: number;
      posts: number;
      answers: number;
      open_reports: number;
      faculty: number;
      comments: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE account_status = 'active') AS students,
         (SELECT COUNT(*)::int FROM users
           WHERE account_status = 'pending_student_id_review') AS pending_students,
         (SELECT COUNT(*)::int FROM posts WHERE status = 'published') AS posts,
         (SELECT COUNT(*)::int FROM answers WHERE status = 'published') AS answers,
         (SELECT COUNT(*)::int FROM reports WHERE status = 'open') AS open_reports,
         (SELECT COUNT(*)::int FROM users
           WHERE role = 'faculty' AND faculty_status = 'approved') AS faculty,
         (SELECT COUNT(*)::int FROM comments WHERE status = 'published') AS comments`,
    );
    const row = result.rows[0];
    const stats: AdminStats = {
      students: Number(row?.students ?? 0),
      pendingStudents: Number(row?.pending_students ?? 0),
      posts: Number(row?.posts ?? 0),
      answers: Number(row?.answers ?? 0),
      openReports: Number(row?.open_reports ?? 0),
      faculty: Number(row?.faculty ?? 0),
      comments: Number(row?.comments ?? 0),
    };
    res.json({ stats });
  }),
);

/**
 * Operator diagnostics stay behind admin authentication. Public readiness
 * endpoints expose only aggregate status values, never provider modes, error
 * codes, or queue counts that would reveal delivery activity.
 */
adminRouter.get(
  '/admin/diagnostics',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const [mail, outbox] = await Promise.all([getMailHealth(), getOutboxStats(db)]);
    res.json({
      database: db.kind,
      mail,
      outbox,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    });
  }),
);

type AdminReportRow = {
  id: string;
  target_type: Report['targetType'];
  target_id: string;
  reason: Report['reason'];
  details: string | null;
  status: Report['status'];
  reviewed_at: DateLike;
  resolution_note: string | null;
  created_at: DateLike;
  target_preview: string | null;
  target_status: Report['targetStatus'];
  post_id: string | null;
  reporter_id: string;
  reporter_handle: string;
  reporter_display_name: string;
  reporter_role: Report['reporter']['role'];
  reporter_faculty_status: Report['reporter']['facultyStatus'];
  reviewer_id: string | null;
  reviewer_handle: string | null;
  reviewer_display_name: string | null;
  reviewer_role: Report['reporter']['role'] | null;
  reviewer_faculty_status: Report['reporter']['facultyStatus'] | null;
};

const reportQuery = z.object({
  status: z.enum(['open', 'resolved', 'dismissed', 'all']).default('open'),
});

adminRouter.get(
  '/admin/reports',
  requireModerator,
  asyncHandler(async (req, res) => {
    const { status } = parseQuery(reportQuery, req.query);
    const db = await getDb();
    const result = await db.query<AdminReportRow>(
      `SELECT
         r.id, r.target_type, r.target_id, r.reason, r.details, r.status,
         r.reviewed_at, r.resolution_note, r.created_at,
         COALESCE(tp.title, tc.body, ta.body) AS target_preview,
         COALESCE(tp.status, tc.status, ta.status) AS target_status,
         COALESCE(tp.id, tc.post_id, ta.post_id) AS post_id,
         ru.id AS reporter_id, ru.handle AS reporter_handle,
         ru.display_name AS reporter_display_name, ru.role AS reporter_role,
         ru.faculty_status AS reporter_faculty_status,
         vu.id AS reviewer_id, vu.handle AS reviewer_handle,
         vu.display_name AS reviewer_display_name, vu.role AS reviewer_role,
         vu.faculty_status AS reviewer_faculty_status
       FROM reports r
       JOIN users ru ON ru.id = r.reporter_id
       LEFT JOIN users vu ON vu.id = r.reviewed_by
       LEFT JOIN posts tp ON r.target_type = 'post' AND tp.id = r.target_id
       LEFT JOIN comments tc ON r.target_type = 'comment' AND tc.id = r.target_id
       LEFT JOIN answers ta ON r.target_type = 'answer' AND ta.id = r.target_id
       WHERE ($1 = 'all' OR r.status = $1)
       ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT 100`,
      [status],
    );

    const reports: Report[] = result.rows.map((row) => ({
      id: row.id,
      targetType: row.target_type,
      targetId: row.target_id,
      targetPreview: (row.target_preview ?? '[content removed]').slice(0, 240),
      reason: row.reason,
      details: row.details,
      status: row.status,
      targetStatus: row.target_status,
      postId: row.post_id,
      reporter: {
        id: row.reporter_id,
        handle: row.reporter_handle,
        displayName: row.reporter_display_name,
        role: row.reporter_role,
        facultyStatus: row.reporter_faculty_status,
      },
      reviewedBy:
        row.reviewer_id && row.reviewer_handle && row.reviewer_display_name && row.reviewer_role && row.reviewer_faculty_status
          ? {
              id: row.reviewer_id,
              handle: row.reviewer_handle,
              displayName: row.reviewer_display_name,
              role: row.reviewer_role,
              facultyStatus: row.reviewer_faculty_status,
            }
          : null,
      reviewedAt: toIso(row.reviewed_at),
      resolutionNote: row.resolution_note,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    }));

    res.json({ reports });
  }),
);

adminRouter.post(
  '/admin/reports/:id/resolve',
  requireModerator,
  asyncHandler(async (req, res) => {
    const input = parseBody(resolveReportSchema, req.body);
    const db = await getDb();
    const reportResult = await db.query<{ id: string; reporter_id: string; status: string }>(
      'SELECT id, reporter_id, status FROM reports WHERE id = $1',
      [req.params.id!],
    );
    const report = reportResult.rows[0];
    if (!report) throw ApiError.notFound('That report could not be found.');
    if (report.status !== 'open') throw ApiError.conflict('This report has already been reviewed.');

    const viewer = req.auth!.user;
    await db.transaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE reports SET status = $1, reviewed_by = $2, reviewed_at = now(), resolution_note = $3
         WHERE id = $4 AND status = 'open'
         RETURNING id`,
        [input.status, viewer.id, input.note, req.params.id!],
      );
      if (updated.rows.length === 0) {
        throw ApiError.conflict('This report has already been reviewed.');
      }
      await createNotification(tx, {
        userId: report.reporter_id,
        actorId: viewer.id,
        type: 'report_review',
        message: `Your report was ${input.status}. Moderator note: ${input.note}`,
      });
      await audit(tx, {
        actorId: viewer.id,
        action: 'report.resolve',
        entityType: 'report',
        entityId: req.params.id!,
        metadata: { status: input.status, note: input.note },
      });
    });

    res.json({ message: `Report ${input.status}.` });
  }),
);

const targetTypeSchema = z.enum(['post', 'comment', 'answer']);
const contentTables = {
  post: { table: 'posts', label: 'post' },
  comment: { table: 'comments', label: 'comment' },
  answer: { table: 'answers', label: 'answer' },
} as const;

interface ContentRow {
  status: string;
  author_id: string;
  post_id: string;
  title: string;
}

/** Update a content row and return its context for audit and notifications. */
async function loadContent(
  db: Awaited<ReturnType<typeof getDb>>,
  type: 'post' | 'comment' | 'answer',
  id: string,
): Promise<ContentRow | null> {
  if (type === 'post') {
    const result = await db.query<ContentRow>(
      'SELECT status, author_id, id AS post_id, title FROM posts WHERE id = $1',
      [id],
    );
    return result.rows[0] ?? null;
  }
  const result = await db.query<ContentRow>(
    `SELECT c.status, c.author_id, c.post_id, p.title
     FROM ${contentTables[type].table} c
     JOIN posts p ON p.id = c.post_id
     WHERE c.id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

adminRouter.post(
  '/admin/content/:type/:id',
  requireModerator,
  asyncHandler(async (req, res) => {
    const type = targetTypeSchema.safeParse(req.params.type!);
    if (!type.success) throw ApiError.badRequest('Unknown content type.');
    const input = parseBody(moderationActionSchema, req.body);
    const db = await getDb();
    const content = await loadContent(db, type.data, req.params.id!);
    if (!content) throw ApiError.notFound('That content could not be found.');

    const nextStatus =
      input.action === 'restore' ? 'published' : input.action === 'hide' ? 'hidden' : 'removed';
    if (content.status === nextStatus) {
      throw ApiError.badRequest(`This ${contentTables[type.data].label} is already ${nextStatus}.`);
    }

    const viewer = req.auth!.user;
    await db.transaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE ${contentTables[type.data].table}
         SET status = $1, updated_at = now()
         WHERE id = $2 AND status = $3
         RETURNING id`,
        [nextStatus, req.params.id!, content.status],
      );
      if (updated.rows.length === 0) {
        throw ApiError.conflict('This content changed while you were reviewing it. Refresh and try again.');
      }
      if (type.data === 'answer' && nextStatus !== 'published') {
        // A hidden or removed answer must not remain the accepted answer.
        await tx.query(
          `UPDATE posts SET accepted_answer_id = NULL, updated_at = now()
           WHERE accepted_answer_id = $1`,
          [req.params.id!],
        );
      }
      await tx.query(
        `INSERT INTO moderation_actions (
           id, moderator_id, target_type, target_id, action, note, previous_status, new_status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          newId(),
          viewer.id,
          type.data,
          req.params.id!,
          input.action,
          input.note,
          content.status,
          nextStatus,
        ],
      );

      const reporters = await tx.query<{ id: string; reporter_id: string }>(
        `SELECT id, reporter_id FROM reports
         WHERE target_type = $1 AND target_id = $2 AND status = 'open'`,
        [type.data, req.params.id!],
      );
      await tx.query(
        `UPDATE reports SET status = 'resolved', reviewed_by = $1, reviewed_at = now(),
           resolution_note = $2
         WHERE target_type = $3 AND target_id = $4 AND status = 'open'`,
        [viewer.id, `Content ${nextStatus}: ${input.note}`, type.data, req.params.id!],
      );
      for (const report of reporters.rows) {
        await createNotification(tx, {
          userId: report.reporter_id,
          actorId: viewer.id,
          type: 'report_review',
          message: `The content you reported was reviewed (${nextStatus}). Moderator note: ${input.note}`,
        });
      }

      const actionText =
        nextStatus === 'published'
          ? 'restored'
          : nextStatus === 'hidden'
            ? 'hidden pending review'
            : 'removed';
      await createNotification(tx, {
        userId: content.author_id,
        actorId: viewer.id,
        type: 'moderation',
        message: `Your ${contentTables[type.data].label} on “${content.title}” was ${actionText}. Note: ${input.note}`,
        postId: content.post_id,
      });
      await audit(tx, {
        actorId: viewer.id,
        action: `content.${input.action}`,
        entityType: type.data,
        entityId: req.params.id!,
        metadata: {
          postId: content.post_id,
          note: input.note,
          previousStatus: content.status,
          newStatus: nextStatus,
        },
      });
    });

    res.json({ message: `Content ${nextStatus}.` });
  }),
);

type AdminStudentRow = {
  id: string;
  handle: string;
  display_name: string;
  email: string;
  student_id: string | null;
  account_status: AdminStudent['accountStatus'];
  created_at: DateLike;
  email_verified_at: DateLike;
  department_name: string | null;
};

const studentQuery = z.object({
  status: z
    .enum([
      'pending_email_verification',
      'pending_student_id_review',
      'active',
      'rejected',
      'suspended',
      'all',
    ])
    .default('pending_student_id_review'),
});

adminRouter.get(
  '/admin/students',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { status } = parseQuery(studentQuery, req.query);
    const db = await getDb();
    const result = await db.query<AdminStudentRow>(
      `SELECT u.id, u.handle, u.display_name, u.email, u.student_id,
              u.account_status, u.created_at, u.email_verified_at,
              d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE ($1 = 'all' OR u.account_status = $1)
       ORDER BY CASE u.account_status
         WHEN 'pending_student_id_review' THEN 0
         WHEN 'pending_email_verification' THEN 1
         ELSE 2 END,
         u.created_at ASC
       LIMIT 100`,
      [status],
    );

    const students: AdminStudent[] = result.rows.map((row) => ({
      id: row.id,
      handle: row.handle,
      displayName: row.display_name,
      email: row.email,
      studentId: row.student_id ?? '—',
      accountStatus: row.account_status,
      department: row.department_name,
      createdAt: toIso(row.created_at) ?? '',
      emailVerifiedAt: toIso(row.email_verified_at),
    }));
    res.json({ students });
  }),
);

adminRouter.post(
  '/admin/students/:id/review',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(adminReviewSchema, req.body);
    if (req.params.id! === req.auth!.user.id) {
      throw ApiError.forbidden('Administrators cannot approve their own student verification.');
    }
    const db = await getDb();
    const target = await db.query<{
      id: string;
      display_name: string;
      account_status: string;
      student_id: string | null;
      role: string;
    }>('SELECT id, display_name, account_status, student_id, role FROM users WHERE id = $1', [
      req.params.id!,
    ]);
    const student = target.rows[0];
    if (!student) throw ApiError.notFound('That account could not be found.');
    if (student.account_status !== 'pending_student_id_review') {
      throw ApiError.conflict('This account is not awaiting student ID review.');
    }
    if (!student.student_id) throw ApiError.badRequest('No student ID was submitted.');

    const nextStatus = input.decision === 'approve' ? 'active' : 'rejected';
    const viewer = req.auth!.user;
    await db.transaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE users SET account_status = $1, updated_at = now()
         WHERE id = $2 AND account_status = 'pending_student_id_review'
         RETURNING id`,
        [nextStatus, req.params.id!],
      );
      if (updated.rows.length === 0) {
        throw ApiError.conflict('This account is not awaiting student ID review.');
      }
      await createNotification(tx, {
        userId: req.params.id!,
        actorId: viewer.id,
        type: 'verification',
        message:
          input.decision === 'approve'
            ? 'Your UIU student ID was approved. Welcome to Qonnect.'
            : `Your student verification was not approved.${input.note ? ` Note: ${input.note}` : ''}`,
      });
      await audit(tx, {
        actorId: viewer.id,
        action: `student.verification_${input.decision}`,
        entityType: 'user',
        entityId: req.params.id!,
        metadata: { note: input.note ?? null, previousStatus: student.account_status },
      });
    });

    res.json({
      message: input.decision === 'approve' ? 'Student verified and activated.' : 'Student rejected.',
    });
  }),
);

type FacultyRow = {
  id: string;
  handle: string;
  display_name: string;
  email: string;
  role: AdminFaculty['role'];
  faculty_status: AdminFaculty['facultyStatus'];
  created_at: DateLike;
  department_name: string | null;
  last_review_note: string | null;
};

adminRouter.get(
  '/admin/faculty',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const result = await db.query<FacultyRow>(
      `SELECT u.id, u.handle, u.display_name, u.email, u.role, u.faculty_status,
              u.created_at, d.name AS department_name,
              (SELECT fa.note FROM faculty_approvals fa
               WHERE fa.user_id = u.id ORDER BY fa.created_at DESC LIMIT 1) AS last_review_note
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.role = 'faculty' OR u.faculty_status IN ('pending', 'approved', 'revoked')
       ORDER BY CASE u.faculty_status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                u.display_name ASC`,
    );

    const faculty: AdminFaculty[] = result.rows.map((row) => ({
      id: row.id,
      handle: row.handle,
      displayName: row.display_name,
      email: row.email,
      role: row.role,
      facultyStatus: row.faculty_status,
      department: row.department_name,
      createdAt: toIso(row.created_at) ?? '',
      lastReviewNote: row.last_review_note,
    }));
    res.json({ faculty });
  }),
);

/** Nominate an active student for faculty review. */
adminRouter.post(
  '/admin/faculty/grant',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(grantFacultySchema, req.body);
    const db = await getDb();
    const target = await db.query<{
      id: string;
      display_name: string;
      role: string;
      account_status: string;
      faculty_status: string;
    }>(
      'SELECT id, display_name, role, account_status, faculty_status FROM users WHERE handle = $1',
      [input.handle],
    );
    const user = target.rows[0];
    if (!user) throw ApiError.notFound('No member was found with that handle.');
    if (user.account_status !== 'active') {
      throw ApiError.badRequest('Only an active verified member can be nominated for faculty review.');
    }
    if (user.faculty_status === 'approved' || user.role === 'faculty') {
      throw ApiError.conflict('This member is already a faculty account.');
    }

    const viewer = req.auth!.user;
    if (user.id === viewer.id) {
      throw ApiError.forbidden('You cannot nominate your own account for faculty review.');
    }
    if (user.role !== 'student') {
      throw ApiError.badRequest('Only student accounts can be nominated for faculty review.');
    }
    await db.transaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE users SET role = 'faculty', faculty_status = 'pending', updated_at = now()
         WHERE id = $1 AND role = 'student'
         RETURNING id`,
        [user.id],
      );
      if (updated.rows.length === 0) {
        throw ApiError.conflict('This member changed while you were nominating them. Refresh and try again.');
      }
      await tx.query(
        `INSERT INTO faculty_approvals (id, user_id, status, reviewed_by, note)
         VALUES ($1, $2, 'pending', $3, $4)`,
        [newId(), user.id, viewer.id, input.note ?? null],
      );
      await createNotification(tx, {
        userId: user.id,
        actorId: viewer.id,
        type: 'faculty',
        message: 'Your faculty account was nominated and is awaiting administrator approval.',
      });
      await audit(tx, {
        actorId: viewer.id,
        action: 'faculty.grant_pending',
        entityType: 'user',
        entityId: user.id,
        metadata: { note: input.note ?? null },
      });
    });

    res.json({ message: 'Faculty nomination created and awaiting approval.' });
  }),
);

adminRouter.post(
  '/admin/faculty/:id/review',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(facultyApprovalSchema, req.body);
    if (req.params.id! === req.auth!.user.id) {
      throw ApiError.forbidden('You cannot approve your own faculty status.');
    }
    const db = await getDb();
    const target = await db.query<{ id: string; faculty_status: string; role: string }>(
      'SELECT id, faculty_status, role FROM users WHERE id = $1',
      [req.params.id!],
    );
    const user = target.rows[0];
    if (!user) throw ApiError.notFound('That account could not be found.');

    if (input.decision === 'approve') {
      if (user.faculty_status === 'approved') throw ApiError.conflict('Faculty is already approved.');
      if (user.role !== 'faculty') throw ApiError.badRequest('Nominate this member for faculty review first.');
    } else if (user.faculty_status !== 'approved') {
      throw ApiError.badRequest('This faculty account is not currently approved.');
    }

    const viewer = req.auth!.user;
    const nextStatus = input.decision === 'approve' ? 'approved' : 'revoked';
    await db.transaction(async (tx) => {
      // The decision is guarded by the status the reviewer saw. A second
      // administrator (or a stale tab) cannot approve twice or revoke a
      // nomination that was never approved; the loser gets a conflict.
      const updated =
        input.decision === 'approve'
          ? await tx.query(
              `UPDATE users SET role = 'faculty', faculty_status = 'approved', updated_at = now()
               WHERE id = $1 AND role = 'faculty' AND faculty_status <> 'approved'
               RETURNING id`,
              [req.params.id!],
            )
          : await tx.query(
              `UPDATE users SET role = 'student', faculty_status = 'revoked', updated_at = now()
               WHERE id = $1 AND faculty_status = 'approved'
               RETURNING id`,
              [req.params.id!],
            );
      if (updated.rows.length === 0) {
        throw ApiError.conflict(
          'This faculty account changed while you were reviewing it. Refresh and try again.',
        );
      }
      await tx.query(
        `INSERT INTO faculty_approvals (id, user_id, status, reviewed_by, note)
         VALUES ($1, $2, $3, $4, $5)`,
        [newId(), req.params.id!, nextStatus, viewer.id, input.note ?? null],
      );
      await createNotification(tx, {
        userId: req.params.id!,
        actorId: viewer.id,
        type: 'faculty',
        message:
          input.decision === 'approve'
            ? 'Your faculty account is approved. You can now verify answers.'
            : `Your faculty access was revoked.${input.note ? ` Note: ${input.note}` : ''}`,
      });
      await audit(tx, {
        actorId: viewer.id,
        action: `faculty.review_${input.decision}`,
        entityType: 'user',
        entityId: req.params.id!,
        metadata: { note: input.note ?? null },
      });
    });

    res.json({
      message: input.decision === 'approve' ? 'Faculty approved.' : 'Faculty access revoked.',
    });
  }),
);

adminRouter.post(
  '/admin/departments',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(createDepartmentSchema, req.body);
    const db = await getDb();
    const uni = await db.query<{ id: string }>("SELECT id FROM universities WHERE slug = 'uiu'");
    const universityId = uni.rows[0]?.id;
    if (!universityId) throw new Error('UIU university record is missing.');
    const slug = await uniqueSlug(db, 'departments', `${input.code}-${input.name}`);

    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO departments (id, university_id, name, code, slug, description)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [newId(), universityId, input.name, input.code, slug, input.description ?? null],
        );
        await audit(tx, {
          actorId: req.auth!.user.id,
          action: 'academic.department_create',
          entityType: 'department',
          metadata: { code: input.code, name: input.name },
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw ApiError.conflict('A department with that code already exists.');
      }
      throw error;
    }
    res.status(201).json({ message: 'Department created.' });
  }),
);

adminRouter.post(
  '/admin/sessions',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(createAcademicSessionSchema, req.body);
    const db = await getDb();
    const uni = await db.query<{ id: string }>("SELECT id FROM universities WHERE slug = 'uiu'");
    const universityId = uni.rows[0]?.id;
    if (!universityId) throw new Error('UIU university record is missing.');

    try {
      await db.transaction(async (tx) => {
        if (input.isCurrent) {
          await tx.query(
            'UPDATE academic_sessions SET is_current = FALSE WHERE university_id = $1 AND is_current = TRUE',
            [universityId],
          );
        }
        await tx.query(
          `INSERT INTO academic_sessions (id, university_id, name, term, year, is_current)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [newId(), universityId, input.name, input.term, input.year, input.isCurrent],
        );
        await audit(tx, {
          actorId: req.auth!.user.id,
          action: 'academic.session_create',
          entityType: 'academic_session',
          metadata: { name: input.name },
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw ApiError.conflict('That academic session already exists.');
      }
      throw error;
    }
    res.status(201).json({ message: 'Academic session created.' });
  }),
);

adminRouter.post(
  '/admin/subjects',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(createSubjectSchema, req.body);
    const db = await getDb();
    const department = await db.query('SELECT 1 FROM departments WHERE id = $1', [
      input.departmentId,
    ]);
    if (department.rows.length === 0) throw ApiError.badRequest('Choose a valid department.');
    const slug = await uniqueSlug(db, 'subjects', `${input.code}-${input.name}`);

    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO subjects (id, department_id, code, name, slug, description)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [newId(), input.departmentId, input.code, input.name, slug, input.description ?? null],
        );
        await audit(tx, {
          actorId: req.auth!.user.id,
          action: 'academic.subject_create',
          entityType: 'subject',
          metadata: { code: input.code, name: input.name },
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw ApiError.conflict('That subject code already exists in this department.');
      }
      throw error;
    }
    res.status(201).json({ message: 'Subject created.' });
  }),
);

interface AuditRow extends AuthorRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: unknown;
  created_at: DateLike;
  actor_id: string | null;
}

adminRouter.get(
  '/admin/audit',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    const result = await db.query<AuditRow>(
      `SELECT
         al.id, al.action, al.entity_type, al.entity_id, al.metadata, al.created_at,
         al.actor_id,
         u.handle AS author_handle,
         u.display_name AS author_display_name,
         u.role AS author_role,
         u.faculty_status AS author_faculty_status
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       ORDER BY al.created_at DESC
       LIMIT 100`,
    );

    const entries: AuditEntry[] = result.rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      actor:
        row.actor_id && row.author_handle && row.author_display_name && row.author_role && row.author_faculty_status
          ? mapAuthor(row)
          : null,
      metadata:
        row.metadata && typeof row.metadata === 'object'
          ? (row.metadata as Record<string, unknown>)
          : row.metadata
            ? safeJson(row.metadata)
            : null,
      createdAt: toIso(row.created_at) ?? '',
    }));
    res.json({ entries });
  }),
);

function safeJson(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

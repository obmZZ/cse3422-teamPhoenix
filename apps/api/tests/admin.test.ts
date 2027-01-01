import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { getDb } from '../src/db/index.js';
import {
  app,
  cleanupTestData,
  closeTestDatabase,
  createMember,
  demoAgent,
  expectStatus,
  seedContext,
  type SeedContext,
  type TestAgent,
  type TestMember,
} from './helpers.js';

/**
 * Administration contracts. The suite covers the four separate trust
 * decisions Qonnect makes: member activation, faculty approval, report
 * handling, and content moderation — plus the audit trail they share.
 */
describe('administration and moderation', () => {
  let academic: SeedContext;
  let admin: TestAgent;
  let moderator: TestAgent;
  let student: TestMember;
  let reporter: TestMember;
  let targetAuthor: TestMember;
  let pendingApproval: TestMember;
  let pendingRejection: TestMember;
  let facultyNominee: TestMember;
  let moderatedPostId = '';
  let reportId = '';

  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  const departmentCode = `T${suffix}`;
  const subjectCode = `TS ${suffix}`;
  const sessionName = `Testing Session ${suffix}`;

  beforeAll(async () => {
    academic = await seedContext();
    admin = await demoAgent('admin');
    moderator = await demoAgent('moderator');
    student = await createMember();
    reporter = await createMember();
    targetAuthor = await createMember();
    pendingApproval = await createMember(false);
    pendingRejection = await createMember(false);
    facultyNominee = await createMember();
  });

  afterAll(async () => {
    const db = await getDb();
    await db.query('DELETE FROM subjects WHERE code = $1', [subjectCode]);
    await db.query('DELETE FROM academic_sessions WHERE name = $1', [sessionName]);
    await db.query('DELETE FROM departments WHERE code = $1', [departmentCode]);
    await cleanupTestData();
    await closeTestDatabase();
  });

  it('separates moderator and administrator access', async () => {
    const studentAttempt = await student.agent.get('/api/v1/admin/stats');
    expectStatus(studentAttempt, 403);

    const moderatorStats = await moderator.get('/api/v1/admin/stats');
    expectStatus(moderatorStats, 200);
    expect(moderatorStats.body.stats.posts).toBeGreaterThanOrEqual(13);

    const moderatorStudents = await moderator.get('/api/v1/admin/students');
    expectStatus(moderatorStudents, 403);

    const moderatorAudit = await moderator.get('/api/v1/admin/audit');
    expectStatus(moderatorAudit, 403);

    const studentDiagnostics = await student.agent.get('/api/v1/admin/diagnostics');
    expectStatus(studentDiagnostics, 403);

    const adminDiagnostics = await admin.get('/api/v1/admin/diagnostics');
    expectStatus(adminDiagnostics, 200);
    expect(['postgres', 'pglite']).toContain(adminDiagnostics.body.database);
    expect(typeof adminDiagnostics.body.mail.ok).toBe('boolean');
    expect(typeof adminDiagnostics.body.outbox.queued).toBe('number');

    const adminStudents = await admin.get('/api/v1/admin/students?status=all');
    expectStatus(adminStudents, 200);
    expect(Array.isArray(adminStudents.body.students)).toBe(true);
    expect(adminStudents.body.students[0].studentId).toBeTruthy();
  });

  it('approves a pending student ID and unlocks participation', async () => {
    const queue = await admin.get(
      '/api/v1/admin/students?status=pending_student_id_review',
    );
    expectStatus(queue, 200);
    const queued = queue.body.students.find(
      (entry: { id: string }) => entry.id === pendingApproval.id,
    );
    expect(queued).toBeTruthy();
    expect(queued.studentId).toBe(pendingApproval.studentId);

    const review = await admin
      .post(`/api/v1/admin/students/${pendingApproval.id}/review`)
      .send({ decision: 'approve', note: 'ID matches the university record.' });
    expectStatus(review, 200);

    const me = await pendingApproval.agent.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.accountStatus).toBe('active');
    expect(me.body.user.permissions.canParticipate).toBe(true);

    const post = await pendingApproval.agent.post('/api/v1/posts').send({
      type: 'discussion',
      title: 'Published immediately after approval',
      body: 'A member who has just been verified can take part without signing in again.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(post, 201);

    const duplicate = await admin
      .post(`/api/v1/admin/students/${pendingApproval.id}/review`)
      .send({ decision: 'approve' });
    expectStatus(duplicate, 409);
  });

  it('rejects a student ID with a note and keeps the account inactive', async () => {
    const review = await admin
      .post(`/api/v1/admin/students/${pendingRejection.id}/review`)
      .send({ decision: 'reject', note: 'The student ID could not be matched.' });
    expectStatus(review, 200);

    const me = await pendingRejection.agent.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.accountStatus).toBe('rejected');
    expect(me.body.user.permissions.canParticipate).toBe(false);

    const notifications = await pendingRejection.agent.get('/api/v1/notifications');
    expectStatus(notifications, 200);
    expect(notifications.body.notifications[0].message).toContain('could not be matched');
  });

  it('nominates and then approves a faculty account with a second decision', async () => {
    const nominate = await admin.post('/api/v1/admin/faculty/grant').send({
      handle: facultyNominee.handle,
      note: 'Verified course instructor for the department.',
    });
    expectStatus(nominate, 200);

    const list = await admin.get('/api/v1/admin/faculty');
    expectStatus(list, 200);
    const nominated = list.body.faculty.find(
      (member: { id: string }) => member.id === facultyNominee.id,
    );
    expect(nominated.facultyStatus).toBe('pending');

    const approve = await admin
      .post(`/api/v1/admin/faculty/${facultyNominee.id}/review`)
      .send({ decision: 'approve', note: 'Nomination confirmed.' });
    expectStatus(approve, 200);

    // A stale tab or a second administrator must not append a duplicate
    // approval record after the first decision has landed.
    const duplicate = await admin
      .post(`/api/v1/admin/faculty/${facultyNominee.id}/review`)
      .send({ decision: 'approve', note: 'Nomination confirmed again.' });
    expectStatus(duplicate, 409);

    const me = await facultyNominee.agent.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.role).toBe('faculty');
    expect(me.body.user.facultyStatus).toBe('approved');
    expect(me.body.user.permissions.canFacultyVerify).toBe(true);
  });

  it('records a report and resolves it privately with a note', async () => {
    const post = await targetAuthor.agent.post('/api/v1/posts').send({
      type: 'discussion',
      title: `A reported post for moderation ${Date.now()}`,
      body: 'This post is created only to verify the reporting and resolution workflow.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(post, 201);
    moderatedPostId = post.body.post.id;

    const report = await reporter.agent.post('/api/v1/reports').send({
      targetType: 'post',
      targetId: moderatedPostId,
      reason: 'spam',
      details: 'The post repeats promotional material instead of academic discussion.',
    });
    expectStatus(report, 201);

    const duplicate = await reporter.agent.post('/api/v1/reports').send({
      targetType: 'post',
      targetId: moderatedPostId,
      reason: 'spam',
    });
    expectStatus(duplicate, 409);

    const queue = await moderator.get('/api/v1/admin/reports?status=open');
    expectStatus(queue, 200);
    const queued = queue.body.reports.find(
      (entry: { targetId: string }) => entry.targetId === moderatedPostId,
    );
    expect(queued).toBeTruthy();
    expect(queued.targetStatus).toBe('published');
    expect(queued.reporter.handle).toBe(reporter.handle);
    reportId = queued.id;

    const resolve = await moderator
      .post(`/api/v1/admin/reports/${reportId}/resolve`)
      .send({ status: 'resolved', note: 'Reviewed and handled by the moderation team.' });
    expectStatus(resolve, 200);

    const again = await moderator
      .post(`/api/v1/admin/reports/${reportId}/resolve`)
      .send({ status: 'dismissed', note: 'A second decision should not be possible.' });
    expectStatus(again, 409);

    const notifications = await reporter.agent.get('/api/v1/notifications');
    expectStatus(notifications, 200);
    expect(
      notifications.body.notifications.some((entry: { message: string }) =>
        entry.message.includes('Reviewed and handled'),
      ),
    ).toBe(true);

    const resolved = await moderator.get('/api/v1/admin/reports?status=resolved');
    expectStatus(resolved, 200);
    const entry = resolved.body.reports.find(
      (item: { id: string }) => item.id === reportId,
    );
    expect(entry.reviewedBy.handle).toBe('rafid');
    expect(entry.resolutionNote).toContain('Reviewed and handled');
  });

  it('hides, restores, and audits moderated content', async () => {
    const hidden = await moderator
      .post(`/api/v1/admin/content/post/${moderatedPostId}`)
      .send({ action: 'hide', note: 'Hidden while the report is reviewed.' });
    expectStatus(hidden, 200);

    const publicDetail = await request(app).get(`/api/v1/posts/${moderatedPostId}`);
    expectStatus(publicDetail, 404);

    const authorView = await targetAuthor.agent.get(`/api/v1/posts/${moderatedPostId}`);
    expectStatus(authorView, 200);

    const repeated = await moderator
      .post(`/api/v1/admin/content/post/${moderatedPostId}`)
      .send({ action: 'hide', note: 'Repeating the same action should fail.' });
    expectStatus(repeated, 400);

    const notifications = await targetAuthor.agent.get('/api/v1/notifications');
    expectStatus(notifications, 200);
    expect(
      notifications.body.notifications.some((entry: { message: string }) =>
        entry.message.includes('hidden pending review'),
      ),
    ).toBe(true);

    const restored = await moderator
      .post(`/api/v1/admin/content/post/${moderatedPostId}`)
      .send({ action: 'restore', note: 'The reported concern was addressed.' });
    expectStatus(restored, 200);

    const visibleAgain = await request(app).get(`/api/v1/posts/${moderatedPostId}`);
    expectStatus(visibleAgain, 200);

    const unknownType = await moderator
      .post(`/api/v1/admin/content/unknown/${moderatedPostId}`)
      .send({ action: 'hide', note: 'Unknown target types must be rejected.' });
    expectStatus(unknownType, 400);

    const missing = await moderator
      .post('/api/v1/admin/content/post/00000000-0000-0000-0000-000000000000')
      .send({ action: 'hide', note: 'This target does not exist.' });
    expectStatus(missing, 404);
  });

  it('creates departments, sessions, and subjects that immediately appear publicly', async () => {
    const department = await admin.post('/api/v1/admin/departments').send({
      name: `Testing Department ${suffix}`,
      code: departmentCode,
      description: 'A temporary department created by the integration suite.',
    });
    expectStatus(department, 201);

    const session = await admin.post('/api/v1/admin/sessions').send({
      name: sessionName,
      term: 'Fall',
      year: 2026,
      isCurrent: false,
    });
    expectStatus(session, 201);

    const structure = await request(app).get('/api/v1/academic/structure');
    expectStatus(structure, 200);
    const createdDepartment = structure.body.departments.find(
      (item: { code: string }) => item.code === departmentCode,
    );
    expect(createdDepartment).toBeTruthy();
    expect(createdDepartment.slug).toBeTruthy();
    expect(
      structure.body.sessions.some((item: { name: string }) => item.name === sessionName),
    ).toBe(true);

    const subject = await admin.post('/api/v1/admin/subjects').send({
      departmentId: createdDepartment.id,
      code: subjectCode,
      name: `Testing Subject ${suffix}`,
      description: 'A temporary course created by the integration suite.',
    });
    expectStatus(subject, 201);

    const updated = await request(app).get('/api/v1/academic/structure');
    const createdSubject = updated.body.subjects.find(
      (item: { code: string }) => item.code === subjectCode,
    );
    expect(createdSubject).toBeTruthy();
    expect(createdSubject.department.code).toBe(departmentCode);

    const bySlug = await request(app).get(`/api/v1/subjects/${createdSubject.slug}`);
    expectStatus(bySlug, 200);
    expect(bySlug.body.subject.id).toBe(createdSubject.id);

    const forbidden = await student.agent.post('/api/v1/admin/departments').send({
      name: 'Unauthorized Department',
      code: 'NOPE',
    });
    expectStatus(forbidden, 403);
  });

  it('writes every decision to the administrator audit trail', async () => {
    const response = await admin.get('/api/v1/admin/audit');
    expectStatus(response, 200);
    expect(response.body.entries.length).toBeGreaterThan(0);

    const actions = response.body.entries.map((entry: { action: string }) => entry.action);
    expect(actions).toContain('student.verification_approve');
    expect(actions).toContain('student.verification_reject');
    expect(actions).toContain('faculty.grant_pending');
    expect(actions).toContain('report.resolve');
    expect(actions).toContain('content.hide');
    expect(actions).toContain('content.restore');

    const reportEntry = response.body.entries.find(
      (entry: { action: string; entityId: string | null }) =>
        entry.action === 'report.resolve' && entry.entityId === reportId,
    );
    expect(reportEntry).toBeTruthy();
    expect(reportEntry.actor.handle).toBe('rafid');
    expect(reportEntry.metadata.note).toContain('Reviewed and handled');
  });
});

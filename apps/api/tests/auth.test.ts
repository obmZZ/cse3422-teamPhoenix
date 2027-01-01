import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  cleanupTestData,
  closeTestDatabase,
  createMember,
  DEMO_PASSWORD,
  demoEmails,
  expectStatus,
  login,
  registerPendingMember,
  TEST_PASSWORD,
  type SeedContext,
  seedContext,
} from './helpers.js';
import { getDb } from '../src/db/index.js';

/**
 * Authentication and account-state contracts. These tests exercise the same
 * cookie flow a browser uses: registration, email confirmation, login, session
 * revocation, and password reset.
 */
describe('authentication and account lifecycle', () => {
  let academic: SeedContext;

  beforeAll(async () => {
    academic = await seedContext();
  });

  afterAll(async () => {
    await cleanupTestData();
    await closeTestDatabase();
  });

  it('rejects registration from outside the UIU email domain', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Outside Student',
      email: 'student@gmail.com',
      studentId: 'OUTSIDE-1',
      password: TEST_PASSWORD,
      departmentId: academic.departmentId,
      acceptedGuidelines: true,
    });

    expectStatus(response, 400);
    expect(response.body.error.code).toBe('INVALID_EMAIL_DOMAIN');
    expect(response.body.error.fields.email).toContain('UIU');
  });

  it('applies shared password and student ID validation on the server', async () => {
    const weakPassword = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Weak Password',
      email: `test.validation.${Date.now()}@uiu.ac.bd`,
      studentId: 'VALID-ID-1',
      password: 'short',
      departmentId: academic.departmentId,
      acceptedGuidelines: true,
    });
    expectStatus(weakPassword, 400);
    expect(weakPassword.body.error.code).toBe('BAD_REQUEST');
    expect(weakPassword.body.error.fields.password).toBeTruthy();

    const badId = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Bad Student ID',
      email: `test.validation.${Date.now()}@uiu.ac.bd`,
      studentId: 'not valid!',
      password: TEST_PASSWORD,
      departmentId: academic.departmentId,
      acceptedGuidelines: true,
    });
    expectStatus(badId, 400);
    expect(badId.body.error.fields.studentId).toBeTruthy();
  });

  it('rejects a duplicate student ID even with different capitalization', async () => {
    const member = await createMember(false);
    const response = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Duplicate Student',
      email: `test.duplicate.${Date.now()}@uiu.ac.bd`,
      studentId: member.studentId.toLowerCase(),
      password: TEST_PASSWORD,
      departmentId: academic.departmentId,
      acceptedGuidelines: true,
    });

    expectStatus(response, 409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.fields.studentId).toContain('already');
  });

  it('confirms email, keeps the student ID private, and blocks inactive participation', async () => {
    const member = await createMember(false);

    const me = await member.agent.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.email).toBe(member.email);
    expect(me.body.user.studentId).toBe(member.studentId);
    expect(me.body.user.accountStatus).toBe('pending_student_id_review');
    expect(me.body.user.permissions.canParticipate).toBe(false);

    const blocked = await member.agent.post('/api/v1/posts').send({
      type: 'discussion',
      title: 'A post before verification',
      body: 'This body is long enough to satisfy the validation rules.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(blocked, 403);
    expect(blocked.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rejects an invalid or re-used verification token', async () => {
    const invalid = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'a'.repeat(43) });
    expectStatus(invalid, 400);
    expect(invalid.body.error.message).toContain('invalid or has expired');
  });

  it('consumes a verification token exactly once under concurrent requests', async () => {
    const pending = await registerPendingMember();
    const attempts = await Promise.all([
      request(app).post('/api/v1/auth/verify-email').send({ token: pending.token }),
      request(app).post('/api/v1/auth/verify-email').send({ token: pending.token }),
    ]);

    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([200, 400]);
    const winner = attempts.find((attempt) => attempt.status === 200);
    expect(winner?.body.user.email).toBe(pending.email);

    const db = await getDb();
    const user = await db.query<{ email_verified_at: string | null }>(
      'SELECT email_verified_at FROM users WHERE email = $1',
      [pending.email],
    );
    expect(user.rows[0]?.email_verified_at).toBeTruthy();
    const tokens = await db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM email_verification_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE u.email = $1 AND t.used_at IS NOT NULL`,
      [pending.email],
    );
    expect(Number(tokens.rows[0]?.count)).toBe(1);
  });

  it('consumes a password-reset token exactly once under concurrent requests', async () => {
    const member = await createMember();
    const nextPassword = 'QonnectConcurrent!24';

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: member.email });
    expectStatus(forgot, 202);
    const resetUrl = forgot.body.devResetUrl as string | undefined;
    const token = resetUrl ? new URL(resetUrl).searchParams.get('token') : null;
    expect(token).toBeTruthy();

    const attempts = await Promise.all([
      request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token, password: nextPassword }),
      request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token, password: nextPassword }),
    ]);
    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([200, 400]);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: nextPassword });
    expectStatus(newLogin, 200);
    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: member.password });
    expectStatus(oldLogin, 401);
  });

  it('logs in with generic credential errors and revokes the session on logout', async () => {
    const unknown = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@uiu.ac.bd',
      password: DEMO_PASSWORD,
    });
    expectStatus(unknown, 401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');

    const agent = await login(demoEmails.student, DEMO_PASSWORD);
    const before = await agent.get('/api/v1/auth/me');
    expectStatus(before, 200);
    expect(before.body.user.handle).toBe('nusrat');
    expect(before.body.user.permissions.canParticipate).toBe(true);

    const logout = await agent.post('/api/v1/auth/logout');
    expectStatus(logout, 204);

    const after = await agent.get('/api/v1/auth/me');
    expectStatus(after, 401);
  });

  it('resets a password through the emailed token and invalidates the old one', async () => {
    const member = await createMember();
    const nextPassword = 'QonnectReset!24';

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: member.email });
    expectStatus(forgot, 202);
    const resetUrl = forgot.body.devResetUrl as string | undefined;
    expect(resetUrl).toBeTruthy();
    const token = new URL(resetUrl!).searchParams.get('token');
    expect(token).toBeTruthy();

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: nextPassword });
    expectStatus(reset, 200);

    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: member.password });
    expectStatus(oldLogin, 401);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: nextPassword });
    expectStatus(newLogin, 200);
    expect(newLogin.body.user.handle).toBe(member.handle);
  });

  it('does not reveal whether a forgot-password address exists', async () => {
    const response = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'missing-user@uiu.ac.bd' });
    expectStatus(response, 202);
    expect(response.body.devResetUrl).toBeUndefined();
    expect(response.body.message).toContain('If an account exists');
  });
});

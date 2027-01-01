import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  cleanupTestData,
  closeTestDatabase,
  createMember,
  expectStatus,
  login,
  seedContext,
  type SeedContext,
  type TestMember,
} from './helpers.js';

/**
 * Member profile, notification, and account-security contracts. Private
 * account fields must never leak through the public profile endpoints.
 */
describe('profiles, notifications, and account security', () => {
  let academic: SeedContext;
  let member: TestMember;
  let other: TestMember;
  let handle = '';

  beforeAll(async () => {
    academic = await seedContext();
    member = await createMember();
    other = await createMember();
    handle = member.handle;
  });

  afterAll(async () => {
    await cleanupTestData();
    await closeTestDatabase();
  });

  it('keeps email and student ID private while showing real contribution stats', async () => {
    const response = await request(app).get(`/api/v1/users/${handle}`);
    expectStatus(response, 200);
    expect(response.body.user.handle).toBe(handle);
    expect(response.body.user.displayName).toBe(member.displayName);
    expect(response.body.user.email).toBeUndefined();
    expect(response.body.user.studentId).toBeUndefined();
    expect(response.body.stats).toMatchObject({
      posts: 0,
      answers: 0,
      comments: 0,
      upvotesReceived: 0,
      acceptedAnswers: 0,
      facultyVerifiedAnswers: 0,
    });

    const me = await member.agent.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.email).toBe(member.email);
    expect(me.body.user.studentId).toBe(member.studentId);
  });

  it('updates the profile and rejects reserved, taken, or invalid values', async () => {
    const nextHandle = `member-${handle.slice(-8)}`;
    const update = await member.agent.patch('/api/v1/users/me').send({
      displayName: 'Updated Test Member',
      handle: nextHandle,
      bio: 'Testing the public profile contract.',
      departmentId: academic.departmentId,
      academicSessionId: academic.sessionId,
    });
    expectStatus(update, 200);
    expect(update.body.user.handle).toBe(nextHandle);
    expect(update.body.user.bio).toBe('Testing the public profile contract.');
    handle = nextHandle;

    const publicProfile = await request(app).get(`/api/v1/users/${handle}`);
    expectStatus(publicProfile, 200);
    expect(publicProfile.body.user.displayName).toBe('Updated Test Member');

    const reserved = await member.agent.patch('/api/v1/users/me').send({
      displayName: 'Reserved Handle',
      handle: 'admin',
      departmentId: academic.departmentId,
    });
    expectStatus(reserved, 400);
    expect(reserved.body.error.fields.handle).toBeTruthy();

    const taken = await member.agent.patch('/api/v1/users/me').send({
      displayName: 'Taken Handle',
      handle: 'arif',
      departmentId: academic.departmentId,
    });
    expectStatus(taken, 409);
    expect(taken.body.error.fields.handle).toBeTruthy();

    const invalidDepartment = await member.agent.patch('/api/v1/users/me').send({
      displayName: 'Bad Department',
      handle,
      departmentId: '00000000-0000-0000-0000-000000000000',
    });
    expectStatus(invalidDepartment, 400);
    expect(invalidDepartment.body.error.fields.departmentId).toBeTruthy();
  });

  it('finds active members through people search', async () => {
    const response = await request(app).get(
      `/api/v1/users?q=${encodeURIComponent('Updated Test Member')}&limit=10`,
    );
    expectStatus(response, 200);
    expect(
      response.body.users.some((user: { handle: string }) => user.handle === handle),
    ).toBe(true);
    for (const user of response.body.users) {
      expect(user.email).toBeUndefined();
      expect(user.studentId).toBeUndefined();
    }

    const wildcard = await request(app).get(
      `/api/v1/users?q=${encodeURIComponent('%')}&limit=10`,
    );
    expectStatus(wildcard, 200);
    expect(wildcard.body.users).toEqual([]);
  });

  it('lists a member’s published answers on their public profile', async () => {
    const question = await other.agent.post('/api/v1/posts').send({
      type: 'question',
      title: `Profile answer listing ${Date.now()}?`,
      body: 'A question created to verify that public profile answers are indexed.',
      subjectId: academic.subjectId,
      tags: ['profiles'],
      imageIds: [],
    });
    expectStatus(question, 201);

    const answer = await member.agent
      .post(`/api/v1/posts/${question.body.post.id}/answers`)
      .send({ body: 'A public explanation that should appear on the member profile.' });
    expectStatus(answer, 201);

    const response = await request(app).get(`/api/v1/users/${handle}/answers`);
    expectStatus(response, 200);
    const entry = response.body.answers.find(
      (item: { id: string }) => item.id === answer.body.answer.id,
    );
    expect(entry).toBeTruthy();
    expect(entry.postTitle).toContain('Profile answer listing');
    expect(entry.subject.code).toBeTruthy();
    expect(entry.isAccepted).toBe(false);
  });

  it('creates unread notifications and marks them all as read', async () => {
    const post = await member.agent.post('/api/v1/posts').send({
      type: 'knowledge',
      title: `A note worth an upvote ${Date.now()}`,
      body: 'A short knowledge note created to verify the notification lifecycle.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(post, 201);

    const upvote = await other.agent.post(`/api/v1/posts/${post.body.post.id}/upvote`);
    expectStatus(upvote, 200);

    const inbox = await member.agent.get('/api/v1/notifications');
    expectStatus(inbox, 200);
    expect(inbox.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      inbox.body.notifications.some((entry: { message: string }) =>
        entry.message.includes('upvoted your post'),
      ),
    ).toBe(true);

    const readAll = await member.agent.post('/api/v1/notifications/read-all');
    expectStatus(readAll, 200);

    const cleared = await member.agent.get('/api/v1/notifications');
    expectStatus(cleared, 200);
    expect(cleared.body.unreadCount).toBe(0);
  });

  it('changes a password only with the current password and signs in with the new one', async () => {
    const wrong = await member.agent.post('/api/v1/users/me/password').send({
      currentPassword: 'not-the-password',
      newPassword: 'QonnectChanged!24',
    });
    expectStatus(wrong, 400);
    expect(wrong.body.error.fields.currentPassword).toBeTruthy();

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: member.email });
    expectStatus(forgot, 202);
    const resetUrl = forgot.body.devResetUrl as string | undefined;
    if (!resetUrl) throw new Error('Expected a development password-reset URL.');
    const staleResetToken = new URL(resetUrl).searchParams.get('token');
    if (!staleResetToken) throw new Error('Password-reset URL did not contain a token.');

    const changed = await member.agent.post('/api/v1/users/me/password').send({
      currentPassword: member.password,
      newPassword: 'QonnectChanged!24',
    });
    expectStatus(changed, 200);

    const staleReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: staleResetToken, password: 'QonnectReplay!24' });
    expectStatus(staleReset, 400);

    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: member.password });
    expectStatus(oldLogin, 401);

    const newLogin = await login(member.email, 'QonnectChanged!24');
    const me = await newLogin.get('/api/v1/auth/me');
    expectStatus(me, 200);
    expect(me.body.user.handle).toBe(handle);
  });
});

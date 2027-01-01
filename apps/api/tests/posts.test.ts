import { randomUUID } from 'node:crypto';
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
 * Post, discussion, and structured Q&A contracts. A small cast of real API
 * members is reused so ownership rules can be checked from both sides.
 */
describe('posts, comments, and structured answers', () => {
  let academic: SeedContext;
  let author: TestMember;
  let contributor: TestMember;
  let evaluator: TestMember;
  let faculty: TestAgent;

  const longBody =
    'A detailed explanation with enough academic context to satisfy the validation rules for this post.';

  function createQuestion(agent: TestAgent, title: string) {
    return agent.post('/api/v1/posts').send({
      type: 'question',
      title,
      body: longBody,
      subjectId: academic.subjectId,
      academicSessionId: academic.sessionId,
      tags: ['Testing', 'Algorithms'],
      imageIds: [],
    });
  }

  beforeAll(async () => {
    academic = await seedContext();
    author = await createMember();
    contributor = await createMember();
    evaluator = await createMember();
    faculty = await demoAgent('faculty');
  });

  afterAll(async () => {
    await cleanupTestData();
    await closeTestDatabase();
  });

  it('requires an authenticated participant to publish', async () => {
    const anonymous = await request(app).post('/api/v1/posts').send({
      type: 'discussion',
      title: 'Anonymous attempt',
      body: longBody,
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(anonymous, 401);
  });

  it('creates a question and exposes it in feeds and detail', async () => {
    const title = `How should test cases be structured ${Date.now()}?`;
    const response = await createQuestion(author.agent, title);
    expectStatus(response, 201);

    const post = response.body.post;
    expect(post.title).toBe(title);
    expect(post.type).toBe('question');
    expect(post.author.handle).toBe(author.handle);
    expect(post.tags).toHaveLength(2);
    expect(post.tags).toEqual(expect.arrayContaining(['testing', 'algorithms']));
    expect(post.status).toBe('published');
    expect(post.canEdit).toBe(true);

    const detail = await request(app).get(`/api/v1/posts/${post.id}`);
    expectStatus(detail, 200);
    expect(detail.body.post.body).toContain('detailed explanation');

    const search = await request(app).get(
      `/api/v1/posts?q=${encodeURIComponent('test cases be structured')}&limit=30`,
    );
    expect(search.status).toBe(200);
    expect(search.body.posts.some((item: { id: string }) => item.id === post.id)).toBe(true);

    // Tags are part of discovery, not only decoration.
    const tagSearch = await request(app).get('/api/v1/posts?q=algorithms&limit=30');
    expectStatus(tagSearch, 200);
    expect(tagSearch.body.posts.some((item: { id: string }) => item.id === post.id)).toBe(true);

    const byAuthor = await request(app).get(`/api/v1/posts?author=${author.handle}&limit=30`);
    expectStatus(byAuthor, 200);
    expect(byAuthor.body.posts.some((item: { id: string }) => item.id === post.id)).toBe(true);
  });

  it('rejects invalid post content on the server', async () => {
    const short = await author.agent.post('/api/v1/posts').send({
      type: 'discussion',
      title: 'Too short',
      body: 'brief',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(short, 400);
    expect(short.body.error.code).toBe('BAD_REQUEST');
    expect(short.body.error.fields.body).toBeTruthy();

    const imageWithoutFile = await author.agent.post('/api/v1/posts').send({
      type: 'image',
      title: 'Image post without an image',
      body: 'A caption that is long enough but has no attached media.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(imageWithoutFile, 400);
    expect(imageWithoutFile.body.error.fields.imageIds).toBeTruthy();
  });

  it('allows only the author to edit or delete a post', async () => {
    const created = await createQuestion(author.agent, `Ownership check ${Date.now()}?`);
    expectStatus(created, 201);
    const postId = created.body.post.id as string;

    const edit = await author.agent.patch(`/api/v1/posts/${postId}`).send({
      title: 'Ownership check, edited',
      body: longBody,
      subjectId: academic.alternativeSubjectId,
      academicSessionId: academic.sessionId,
      tags: ['edited'],
      imageIds: [],
    });
    expectStatus(edit, 200);
    expect(edit.body.post.title).toBe('Ownership check, edited');
    expect(edit.body.post.isEdited).toBe(true);
    expect(edit.body.post.tags).toEqual(['edited']);

    const tooShort = await author.agent.patch(`/api/v1/posts/${postId}`).send({
      title: 'Ownership check, edited again',
      body: 'a',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(tooShort, 400);
    expect(tooShort.body.error.fields.body).toBeTruthy();

    const foreignEdit = await contributor.agent.patch(`/api/v1/posts/${postId}`).send({
      title: 'Hijacked title',
      body: longBody,
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(foreignEdit, 403);

    const foreignDelete = await contributor.agent.delete(`/api/v1/posts/${postId}`);
    expectStatus(foreignDelete, 403);

    const removed = await author.agent.delete(`/api/v1/posts/${postId}`);
    expectStatus(removed, 204);

    const missing = await request(app).get(`/api/v1/posts/${postId}`);
    expectStatus(missing, 404);
  });

  it('toggles a single upvote and blocks self-upvotes', async () => {
    const created = await createQuestion(author.agent, `Upvote signal ${Date.now()}?`);
    expectStatus(created, 201);
    const postId = created.body.post.id as string;

    const self = await author.agent.post(`/api/v1/posts/${postId}/upvote`);
    expectStatus(self, 400);
    expect(self.body.error.message).toContain('own post');

    const first = await contributor.agent.post(`/api/v1/posts/${postId}/upvote`);
    expectStatus(first, 200);
    expect(first.body).toMatchObject({ upvoted: true, count: 1 });

    const detail = await contributor.agent.get(`/api/v1/posts/${postId}`);
    expectStatus(detail, 200);
    expect(detail.body.post.hasUpvoted).toBe(true);
    expect(detail.body.post.upvoteCount).toBe(1);

    const toggled = await contributor.agent.post(`/api/v1/posts/${postId}/upvote`);
    expectStatus(toggled, 200);
    expect(toggled.body).toMatchObject({ upvoted: false, count: 0 });
  });

  it('adds comments and lets moderators remove another member’s comment', async () => {
    const created = await createQuestion(author.agent, `Comment thread ${Date.now()}?`);
    expectStatus(created, 201);
    const postId = created.body.post.id as string;

    const comment = await contributor.agent.post(`/api/v1/posts/${postId}/comments`).send({
      body: 'A useful comment that adds context to the question.',
    });
    expectStatus(comment, 201);
    const commentId = comment.body.comment.id as string;
    expect(comment.body.comment.canEdit).toBe(false);

    const detail = await request(app).get(`/api/v1/posts/${postId}`);
    expectStatus(detail, 200);
    expect(detail.body.post.comments).toHaveLength(1);
    expect(detail.body.post.comments[0].canEdit).toBe(false);
    expect(detail.body.post.commentCount).toBe(1);

    const moderator = await demoAgent('moderator');
    const removed = await moderator.delete(`/api/v1/comments/${commentId}`);
    expectStatus(removed, 204);

    const after = await request(app).get(`/api/v1/posts/${postId}`);
    expect(after.body.post.comments).toHaveLength(0);
  });

  it('runs the full answer evaluation, verification, and acceptance flow', async () => {
    const created = await createQuestion(author.agent, `Structured Q&A ${Date.now()}?`);
    expectStatus(created, 201);
    const postId = created.body.post.id as string;

    const answer = await contributor.agent
      .post(`/api/v1/posts/${postId}/answers`)
      .send({ body: 'Use an iterative depth-first search and track colors per vertex.' });
    expectStatus(answer, 201);
    const answerId = answer.body.answer.id as string;

    const ownEvaluation = await contributor.agent
      .put(`/api/v1/answers/${answerId}/evaluation`)
      .send({ verdict: 'correct' });
    expectStatus(ownEvaluation, 403);

    const missingExplanation = await evaluator.agent
      .put(`/api/v1/answers/${answerId}/evaluation`)
      .send({ verdict: 'incorrect' });
    expectStatus(missingExplanation, 400);
    expect(missingExplanation.body.error.fields.explanation).toBeTruthy();

    const incorrect = await evaluator.agent
      .put(`/api/v1/answers/${answerId}/evaluation`)
      .send({ verdict: 'incorrect', explanation: 'The color reset step is missing.' });
    expectStatus(incorrect, 200);
    expect(incorrect.body.answer.evaluation.incorrectCount).toBe(1);
    expect(incorrect.body.answer.evaluation.currentUserVerdict).toBe('incorrect');

    const corrected = await evaluator.agent
      .put(`/api/v1/answers/${answerId}/evaluation`)
      .send({ verdict: 'correct' });
    expectStatus(corrected, 200);
    expect(corrected.body.answer.evaluation.correctCount).toBe(1);
    expect(corrected.body.answer.evaluation.incorrectCount).toBe(0);

    const unverified = await evaluator.agent.post(
      `/api/v1/answers/${answerId}/faculty-verify`,
    );
    expectStatus(unverified, 403);

    const verified = await faculty.post(`/api/v1/answers/${answerId}/faculty-verify`).send({
      note: 'Matches the course proof and handles back edges correctly.',
    });
    expectStatus(verified, 200);
    expect(verified.body.answer.isFacultyVerified).toBe(true);
    expect(verified.body.answer.facultyVerifiedBy.handle).toBe('farhana');

    const foreignAccept = await evaluator.agent.post(`/api/v1/answers/${answerId}/accept`);
    expectStatus(foreignAccept, 403);

    const accepted = await author.agent.post(`/api/v1/answers/${answerId}/accept`);
    expectStatus(accepted, 200);
    expect(accepted.body.acceptedAnswerId).toBe(answerId);

    const detail = await author.agent.get(`/api/v1/posts/${postId}`);
    expectStatus(detail, 200);
    expect(detail.body.post.acceptedAnswerId).toBe(answerId);
    expect(detail.body.post.acceptedAnswer.id).toBe(answerId);
    expect(detail.body.post.isAccepted).toBe(true);

    const unaccepted = await author.agent.post(`/api/v1/answers/${answerId}/accept`);
    expectStatus(unaccepted, 200);
    expect(unaccepted.body.acceptedAnswerId).toBeNull();
  });

  it('edits and removes an answer only for its author', async () => {
    const created = await createQuestion(author.agent, `Answer ownership ${Date.now()}?`);
    const postId = created.body.post.id as string;
    const answer = await contributor.agent
      .post(`/api/v1/posts/${postId}/answers`)
      .send({ body: 'An initial explanation of the approach and its complexity.' });
    expectStatus(answer, 201);
    const answerId = answer.body.answer.id as string;

    const foreignEdit = await evaluator.agent
      .patch(`/api/v1/answers/${answerId}`)
      .send({ body: 'Rewriting somebody else’s explanation without permission.' });
    expectStatus(foreignEdit, 403);

    const ownEdit = await contributor.agent
      .patch(`/api/v1/answers/${answerId}`)
      .send({ body: 'A clarified explanation with the corrected complexity bound.' });
    expectStatus(ownEdit, 200);
    expect(ownEdit.body.answer.isEdited).toBe(true);

    const foreignDelete = await evaluator.agent.delete(`/api/v1/answers/${answerId}`);
    expectStatus(foreignDelete, 403);

    const removed = await contributor.agent.delete(`/api/v1/answers/${answerId}`);
    expectStatus(removed, 204);

    const detail = await request(app).get(`/api/v1/posts/${postId}`);
    expect(detail.body.post.answers).toHaveLength(0);
  });

  it('rejects subjects and sessions from another university', async () => {
    const db = await getDb();
    const universityId = randomUUID();
    const departmentId = randomUUID();
    const subjectId = randomUUID();
    const sessionId = randomUUID();
    const suffix = randomUUID().slice(0, 8);

    await db.query(
      `INSERT INTO universities (id, name, slug, allowed_email_domains)
       VALUES ($1, $2, $3, 'other.edu')`,
      [universityId, `Other University ${suffix}`, `other-${suffix}`],
    );
    await db.query(
      `INSERT INTO departments (id, university_id, name, code, slug)
       VALUES ($1, $2, 'Other Department', $3, $4)`,
      [departmentId, universityId, `OD${suffix}`, `other-dept-${suffix}`],
    );
    await db.query(
      `INSERT INTO subjects (id, department_id, code, name, slug)
       VALUES ($1, $2, $3, 'Other Subject', $4)`,
      [subjectId, departmentId, `OS${suffix}`, `other-subject-${suffix}`],
    );
    await db.query(
      `INSERT INTO academic_sessions (id, university_id, name, term, year)
       VALUES ($1, $2, $3, 'Spring', 2099)`,
      [sessionId, universityId, `Other Session ${suffix}`],
    );

    try {
      const foreignSubject = await author.agent.post('/api/v1/posts').send({
        type: 'discussion',
        title: 'A post that tries to cross tenant boundaries',
        body: longBody,
        subjectId,
        tags: [],
        imageIds: [],
      });
      expectStatus(foreignSubject, 400);
      expect(foreignSubject.body.error.fields.subjectId).toBeTruthy();

      const foreignSession = await author.agent.post('/api/v1/posts').send({
        type: 'discussion',
        title: 'A post that tries to use another tenant session',
        body: longBody,
        subjectId: academic.subjectId,
        academicSessionId: sessionId,
        tags: [],
        imageIds: [],
      });
      expectStatus(foreignSession, 400);
      expect(foreignSession.body.error.fields.academicSessionId).toBeTruthy();
    } finally {
      await db.query('DELETE FROM subjects WHERE id = $1', [subjectId]);
      await db.query('DELETE FROM academic_sessions WHERE id = $1', [sessionId]);
      await db.query('DELETE FROM departments WHERE id = $1', [departmentId]);
      await db.query('DELETE FROM universities WHERE id = $1', [universityId]);
    }
  });

  it('never lets faculty verify their own answer', async () => {
    const created = await createQuestion(faculty, `Faculty self-check ${Date.now()}?`);
    expectStatus(created, 201);
    const postId = created.body.post.id as string;

    // The post belongs to a seeded faculty account, so remove it explicitly to
    // keep the shared seed data read-only across test runs.
    try {
      const answer = await faculty
        .post(`/api/v1/posts/${postId}/answers`)
        .send({ body: 'A faculty-authored explanation that must not self-verify.' });
      expectStatus(answer, 201);
      const answerId = answer.body.answer.id as string;
      expect(answer.body.answer.canFacultyVerify).toBe(false);

      const verify = await faculty
        .post(`/api/v1/answers/${answerId}/faculty-verify`)
        .send({ note: 'Trying to stamp my own answer.' });
      expectStatus(verify, 403);

      const detail = await faculty.get(`/api/v1/posts/${postId}`);
      expectStatus(detail, 200);
      const stored = detail.body.post.answers.find(
        (item: { id: string }) => item.id === answerId,
      );
      expect(stored.isFacultyVerified).toBe(false);
    } finally {
      const db = await getDb();
      await db.query('DELETE FROM posts WHERE id = $1', [postId]);
    }
  });

  it('returns accurate totals on deep empty pages and rejects unbounded paging', async () => {
    const first = await request(app).get('/api/v1/posts?limit=2&page=1');
    expectStatus(first, 200);
    const total = first.body.pagination.total as number;
    expect(total).toBeGreaterThan(0);

    const deep = await request(app).get('/api/v1/posts?limit=2&page=500');
    expectStatus(deep, 200);
    expect(deep.body.posts).toEqual([]);
    expect(deep.body.pagination.total).toBe(total);
    expect(deep.body.pagination.totalPages).toBe(first.body.pagination.totalPages);

    const tooDeep = await request(app).get('/api/v1/posts?page=501');
    expectStatus(tooDeep, 400);
    expect(tooDeep.body.error.fields.page).toBeTruthy();

    const malformed = await request(app).get('/api/v1/posts?page=not-a-number');
    expectStatus(malformed, 400);

    const empty = await request(app).get('/api/v1/posts?q=no-such-post-marker-4f8c2a1b');
    expectStatus(empty, 200);
    expect(empty.body.posts).toEqual([]);
    expect(empty.body.pagination.total).toBe(0);
    expect(empty.body.pagination.totalPages).toBe(1);

    // Unique id tie-breakers must keep paginated windows disjoint.
    const seen = new Set<string>();
    const pages = Math.min(first.body.pagination.totalPages as number, 5);
    for (let page = 1; page <= pages; page += 1) {
      const response = await request(app).get(`/api/v1/posts?limit=2&page=${page}`);
      expectStatus(response, 200);
      for (const post of response.body.posts as Array<{ id: string }>) {
        expect(seen.has(post.id)).toBe(false);
        seen.add(post.id);
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it('only accepts structured answers on question posts', async () => {
    const discussion = await author.agent.post('/api/v1/posts').send({
      type: 'discussion',
      title: `A discussion, not a question ${Date.now()}`,
      body: longBody,
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [],
    });
    expectStatus(discussion, 201);

    const answer = await contributor.agent
      .post(`/api/v1/posts/${discussion.body.post.id}/answers`)
      .send({ body: 'This structured answer should not be accepted on a discussion.' });
    expectStatus(answer, 400);
    expect(answer.body.error.message).toContain('Only question posts');
  });
});

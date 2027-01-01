import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeTestDatabase } from './helpers.js';

/**
 * Public and read-only API contracts. These run without cookies and verify the
 * real seeded data shape used by the landing page, feed, and academic hub.
 */
describe('health and public discovery API', () => {
  afterAll(closeTestDatabase);

  it('reports a live database connection', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(['postgres', 'pglite']).toContain(response.body.database);
    expect(response.body.checks).toMatchObject({
      database: 'ok',
      storage: 'ok',
      mail: expect.any(String),
      outbox: expect.any(String),
    });
    // Provider modes, error codes, and queue counts are operator data and
    // must not be exposed by an unauthenticated readiness probe.
    expect(response.body.mail).toBeUndefined();
    expect(response.body.outbox).toBeUndefined();

    const ready = await request(app).get('/api/health/ready');
    expect(ready.status).toBe(200);
    expect(['ready', 'degraded']).toContain(ready.body.status);
    expect(ready.body.mail).toBeUndefined();
    expect(ready.body.outbox).toBeUndefined();

    const live = await request(app).get('/api/health/live');
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('ok');
  });

  it('returns real overview metrics and featured posts', async () => {
    const response = await request(app).get('/api/v1/public/overview');
    expect(response.status).toBe(200);

    const { stats, featured, subjects } = response.body;
    expect(stats.members).toBeGreaterThanOrEqual(9);
    expect(stats.posts).toBeGreaterThanOrEqual(13);
    expect(stats.subjects).toBeGreaterThanOrEqual(8);
    expect(stats.facultyVerified).toBeGreaterThanOrEqual(2);

    expect(Array.isArray(featured)).toBe(true);
    expect(featured.length).toBeGreaterThan(0);
    expect(featured.length).toBeLessThanOrEqual(3);
    for (const post of featured) {
      expect(typeof post.id).toBe('string');
      expect(typeof post.title).toBe('string');
      expect(post.status).toBe('published');
    }

    expect(Array.isArray(subjects)).toBe(true);
    expect(subjects.length).toBeGreaterThan(0);
    for (const subject of subjects) {
      expect(subject.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('exposes the complete academic structure with public slugs', async () => {
    const response = await request(app).get('/api/v1/academic/structure');
    expect(response.status).toBe(200);

    expect(response.body.university.slug).toBe('uiu');
    expect(response.body.departments.length).toBeGreaterThan(0);
    expect(response.body.sessions.length).toBeGreaterThan(0);
    expect(response.body.subjects.length).toBeGreaterThan(0);

    for (const department of response.body.departments) {
      expect(department.slug).toMatch(/^[a-z0-9-]+$/);
    }
    const currentSession = response.body.sessions.find(
      (session: { isCurrent: boolean }) => session.isCurrent,
    );
    expect(currentSession).toBeTruthy();
  });

  it('lists only published posts and honours filters, search, and pagination', async () => {
    const latest = await request(app).get('/api/v1/posts?limit=5');
    expect(latest.status).toBe(200);
    expect(latest.body.posts).toHaveLength(5);
    expect(latest.body.pagination.page).toBe(1);
    expect(latest.body.pagination.total).toBeGreaterThanOrEqual(13);
    expect(['latest', 'popular']).toContain(latest.body.feed);
    for (const post of latest.body.posts) expect(post.status).toBe('published');

    const questions = await request(app).get('/api/v1/posts?type=question&limit=30');
    expect(questions.status).toBe(200);
    expect(questions.body.posts.length).toBeGreaterThan(0);
    for (const post of questions.body.posts) expect(post.type).toBe('question');

    const searched = await request(app).get('/api/v1/posts?q=cycle&limit=10');
    expect(searched.status).toBe(200);
    expect(searched.body.posts.length).toBeGreaterThan(0);

    const popular = await request(app).get('/api/v1/posts?sort=popular&limit=5');
    expect(popular.status).toBe(200);
    expect(popular.body.feed).toBe('popular');

    // Demo image posts are part of the seeded experience: every referenced
    // full image and thumbnail must be present and served as real WebP files.
    const withImages = await request(app).get('/api/v1/posts?limit=30');
    expect(withImages.status).toBe(200);
    const images = withImages.body.posts.flatMap(
      (post: { images?: Array<{ url: string; thumbUrl: string }> }) => post.images ?? [],
    );
    expect(images.length).toBeGreaterThanOrEqual(7);
    for (const image of images) {
      for (const path of [image.url, image.thumbUrl]) {
        const media = await request(app).get(path);
        expect(media.status, path).toBe(200);
        expect(media.headers['content-type']).toContain('image/webp');
        expect(Number(media.headers['content-length'])).toBeGreaterThan(1000);
      }
    }
  });

  it('treats ILIKE wildcard characters literally in subject search', async () => {
    const wildcard = await request(app).get(`/api/v1/subjects?q=${encodeURIComponent('%')}`);
    expect(wildcard.status).toBe(200);
    expect(wildcard.body.subjects).toEqual([]);

    const underscore = await request(app).get(`/api/v1/subjects?q=${encodeURIComponent('_')}`);
    expect(underscore.status).toBe(200);
    expect(underscore.body.subjects).toEqual([]);
  });

  it('returns subject detail by slug and 404 for unknown slugs', async () => {
    const structure = await request(app).get('/api/v1/academic/structure');
    const subject = structure.body.subjects[0];

    const response = await request(app).get(`/api/v1/subjects/${subject.slug}`);
    expect(response.status).toBe(200);
    expect(response.body.subject.id).toBe(subject.id);

    const missing = await request(app).get('/api/v1/subjects/not-a-real-subject');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('returns structured API errors for unknown endpoints', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(typeof response.body.error.message).toBe('string');
  });
});

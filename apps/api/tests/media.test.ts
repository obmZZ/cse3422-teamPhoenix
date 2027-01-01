import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { removeMediaFiles } from '../src/lib/images.js';
import {
  app,
  cleanupTestData,
  closeTestDatabase,
  createMember,
  demoAgent,
  expectStatus,
  seedContext,
  type SeedContext,
  type TestMember,
} from './helpers.js';

/**
 * Media pipeline contracts: server-side type detection, WebP re-encoding,
 * authorized delivery, and ownership checks when attaching images to a post.
 */
describe('image uploads and authorized delivery', () => {
  let academic: SeedContext;
  let author: TestMember;
  let other: TestMember;

  async function makePng(): Promise<Buffer> {
    return sharp({
      create: {
        width: 48,
        height: 32,
        channels: 3,
        background: { r: 32, g: 92, b: 143 },
      },
    })
      .png()
      .toBuffer();
  }

  async function upload(member: TestMember): Promise<{ id: string; url: string }> {
    const response = await member.agent
      .post('/api/v1/media')
      .attach('image', await makePng(), { filename: 'diagram.png', contentType: 'image/png' })
      .field('altText', 'A test diagram of a graph traversal');
    expectStatus(response, 201);
    return response.body.media;
  }

  beforeAll(async () => {
    academic = await seedContext();
    author = await createMember();
    other = await createMember();
  });

  afterAll(async () => {
    await cleanupTestData();
    await closeTestDatabase();
  });

  it('requires authentication for uploads', async () => {
    const response = await request(app)
      .post('/api/v1/media')
      .attach('image', await makePng(), { filename: 'diagram.png', contentType: 'image/png' });
    expectStatus(response, 401);
  });

  it('rejects files that are not real images', async () => {
    const response = await author.agent
      .post('/api/v1/media')
      .attach('image', Buffer.from('this is not an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expectStatus(response, 400);
    expect(response.body.error.message).toContain('not a readable image');
  });

  it('re-encodes accepted uploads and serves full and thumbnail WebP files', async () => {
    const media = await upload(author);
    expect(media.id).toBeTruthy();
    expect(media.url).toBe(`/api/v1/media/${media.id}`);

    // Unattached uploads are private: only the uploader can preview them.
    const anonymous = await request(app).get(media.url);
    expectStatus(anonymous, 404);

    const full = await author.agent.get(media.url);
    expectStatus(full, 200);
    expect(full.headers['content-type']).toContain('image/webp');

    const thumb = await author.agent.get(`${media.url}/thumb`);
    expectStatus(thumb, 200);
    expect(thumb.headers['content-type']).toContain('image/webp');

    // A missing file is reported as an uncached JSON 404, never as an
    // immutable WebP response with the prepared media headers.
    await removeMediaFiles(`${media.id}.webp`, `${media.id}-thumb.webp`);
    const missing = await author.agent.get(media.url);
    expectStatus(missing, 404);
    expect(missing.headers['content-type']).toContain('application/json');
    expect(missing.headers['cache-control']).toBe('no-store');
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('attaches an owned image to a post and enforces privacy while hidden', async () => {
    const media = await upload(author);

    const created = await author.agent.post('/api/v1/posts').send({
      type: 'image',
      title: `Graph diagram from today’s lab ${Date.now()}`,
      body: 'A quick visual explanation of the directed graph we traced in class.',
      subjectId: academic.subjectId,
      tags: ['graphs'],
      imageIds: [media.id],
    });
    expectStatus(created, 201);
    const postId = created.body.post.id as string;
    expect(created.body.post.images).toHaveLength(1);
    expect(created.body.post.images[0].url).toBe(media.url);

    const anonymous = await request(app).get(media.url);
    expectStatus(anonymous, 200);

    const moderator = await demoAgent('moderator');
    const hidden = await moderator
      .post(`/api/v1/admin/content/post/${postId}`)
      .send({ action: 'hide', note: 'Temporarily hidden during an integration test.' });
    expectStatus(hidden, 200);

    const hiddenAnonymous = await request(app).get(media.url);
    expectStatus(hiddenAnonymous, 404);

    const hiddenOwner = await author.agent.get(media.url);
    expectStatus(hiddenOwner, 200);

    const hiddenModerator = await moderator.get(media.url);
    expectStatus(hiddenModerator, 200);

    const restored = await moderator
      .post(`/api/v1/admin/content/post/${postId}`)
      .send({ action: 'restore', note: 'Restoring the recorded test fixture.' });
    expectStatus(restored, 200);

    const publicAgain = await request(app).get(media.url);
    expectStatus(publicAgain, 200);
  });

  it('refuses to attach another member’s upload', async () => {
    const media = await upload(other);
    const response = await author.agent.post('/api/v1/posts').send({
      type: 'image',
      title: `Another member’s image ${Date.now()}`,
      body: 'This request should fail because the image belongs to somebody else.',
      subjectId: academic.subjectId,
      tags: [],
      imageIds: [media.id],
    });
    expectStatus(response, 400);
    expect(response.body.error.fields?.imageIds).toBeTruthy();
  });
});

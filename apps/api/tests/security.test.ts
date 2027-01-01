import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeTestDatabase, expectStatus } from './helpers.js';

/**
 * Browser-facing CSRF policy. Development/test non-browser clients may omit
 * Origin; production rejects that case in the pure helper test. These requests
 * exercise the actual Express middleware.
 */
describe('CSRF origin policy', () => {
  afterAll(async () => {
    await closeTestDatabase();
  });

  it('rejects a state-changing request from an unknown origin', async () => {
    const response = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('Origin', 'https://evil.example')
      .send({ email: 'nobody@uiu.ac.bd' });
    expectStatus(response, 403);
    expect(response.body.error.message).toContain('origin');
  });

  it('accepts a configured browser origin and an intentional non-browser client', async () => {
    const configured = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'nobody@uiu.ac.bd' });
    expectStatus(configured, 202);

    const nonBrowser = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@uiu.ac.bd' });
    expectStatus(nonBrowser, 202);
  });

  it('leaves safe methods readable while withholding cross-origin CORS access', async () => {
    const response = await request(app)
      .get('/api/v1/posts?limit=1')
      .set('Origin', 'https://evil.example');
    expectStatus(response, 200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects an untrusted write before parsing its body', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expectStatus(response, 403);
  });

  it('prevents API responses from being cached or indexed', async () => {
    for (const path of ['/api/health/live', '/api/v1/posts?limit=1']) {
      const response = await request(app).get(path);
      expectStatus(response, 200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers.pragma).toBe('no-cache');
      expect(response.headers['x-robots-tag']).toBe('noindex');
    }
  });
});

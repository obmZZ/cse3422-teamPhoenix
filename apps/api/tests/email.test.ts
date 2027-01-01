import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  cleanupTestData,
  closeTestDatabase,
  expectStatus,
  registerPendingMember,
  seedContext,
  TEST_PASSWORD,
  testEmailPrefix,
  type SeedContext,
} from './helpers.js';
import { getDb } from '../src/db/index.js';
import { createHash } from 'node:crypto';
import { renderVerificationEmail } from '../src/lib/emailTemplates.js';
import { decryptOutboxPayload, encryptOutboxPayload } from '../src/lib/outboxCrypto.js';
import {
  claimOutboxEvent,
  cleanupExpiredEmailRecords,
  processOutboxEvent,
  retryFailedEvent,
} from '../src/services/emailOutbox.js';
import { buildSmtpTransportOptions } from '../src/lib/mailer.js';
import { resolveSmtpTls } from '../src/config.js';

/**
 * Durable email-delivery contracts. SMTP itself is replaced with an injected
 * delivery function so the retry state machine is deterministic; configuration
 * and TLS unit checks cover the transport mode rules.
 */
describe('durable registration email delivery', () => {
  let academic: SeedContext;
  let sequence = 0;

  beforeAll(async () => {
    academic = await seedContext();
  });

  afterAll(async () => {
    await cleanupTestData();
    await closeTestDatabase();
  });

  async function registerDirect(): Promise<{
    email: string;
    token: string;
    deliveryId: string;
    userId: string;
  }> {
    sequence += 1;
    const email = `${testEmailPrefix}.outbox.${Date.now()}.${sequence}@uiu.ac.bd`;
    const studentId = `OB${Date.now()}${sequence}`.slice(0, 20);
    const response = await request(app).post('/api/v1/auth/register').send({
      displayName: `Outbox Member ${sequence}`,
      email,
      studentId,
      password: TEST_PASSWORD,
      departmentId: academic.departmentId,
      acceptedGuidelines: true,
    });
    expectStatus(response, 201);
    expect(typeof response.body.deliveryId).toBe('string');
    const devUrl = response.body.devVerificationUrl as string;
    const token = new URL(devUrl).searchParams.get('token');
    expect(token).toBeTruthy();

    const db = await getDb();
    const user = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
    return {
      email,
      token: token!,
      deliveryId: response.body.deliveryId as string,
      userId: user.rows[0]!.id,
    };
  }

  async function outboxRow(id: string) {
    const db = await getDb();
    const result = await db.query<{
      status: string;
      attempts: number;
      payload_ciphertext: string | null;
      payload_iv: string | null;
      payload_tag: string | null;
      last_error_class: string | null;
      next_attempt_at: string;
    }>('SELECT * FROM email_outbox WHERE id = $1', [id]);
    return result.rows[0]!;
  }

  it('creates the pending user, hashed token, and encrypted outbox event atomically', async () => {
    const pending = await registerPendingMember();
    const db = await getDb();
    const user = await db.query<{ id: string; account_status: string }>(
      'SELECT id, account_status FROM users WHERE email = $1',
      [pending.email],
    );
    expect(user.rows[0]?.account_status).toBe('pending_email_verification');

    const tokenRow = await db.query<{ token_hash: string; used_at: string | null }>(
      `SELECT token_hash, used_at FROM email_verification_tokens WHERE user_id = $1`,
      [user.rows[0]!.id],
    );
    const expectedHash = createHash('sha256').update(pending.token).digest('hex');
    expect(tokenRow.rows[0]?.token_hash).toBe(expectedHash);
    expect(tokenRow.rows[0]?.token_hash).not.toBe(pending.token);
    expect(tokenRow.rows[0]?.used_at).toBeNull();

    const event = await db.query<{
      id: string;
      status: string;
      recipient: string;
      payload_ciphertext: string;
      payload_iv: string;
      payload_tag: string;
    }>('SELECT * FROM email_outbox WHERE user_id = $1', [user.rows[0]!.id]);
    const row = event.rows[0]!;
    expect(row.status).toBe('pending');
    expect(row.recipient).toBe(pending.email);
    expect(row.payload_ciphertext).toBeTruthy();
    expect(row.payload_iv).toBeTruthy();
    expect(row.payload_tag).toBeTruthy();
    expect(row.payload_ciphertext).not.toContain(pending.token);
    expect(row.payload_ciphertext).not.toContain('verify-email?token=');
  });

  it('stores outbox payloads with authenticated encryption and rejects tampering', () => {
    const eventId = '00000000-0000-4000-8000-000000000001';
    const payload = { kind: 'verify_email', token: 'secret-token', tokenId: 't1' };
    const encrypted = encryptOutboxPayload(eventId, payload);
    expect(encrypted.ciphertext).not.toContain('secret-token');
    expect(decryptOutboxPayload(eventId, encrypted)).toEqual(payload);
    expect(() =>
      decryptOutboxPayload(eventId, { ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -2)}AA` }),
    ).toThrow();
  });

  it('does not consume a token until the explicit confirmation POST', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    const before = await db.query<{ used_at: string | null }>(
      `SELECT t.used_at FROM email_verification_tokens t
       JOIN users u ON u.id = t.user_id WHERE u.email = $1`,
      [pending.email],
    );
    expect(before.rows[0]?.used_at).toBeNull();

    // Opening the frontend route is a client-side navigation. The API has no
    // GET verification action, so no request is made against the token here.
    const state = await request(app).get(`/api/v1/auth/email-delivery/${pending.deliveryId}`);
    expectStatus(state, 200);

    const after = await db.query<{ used_at: string | null }>(
      `SELECT t.used_at FROM email_verification_tokens t
       JOIN users u ON u.id = t.user_id WHERE u.email = $1`,
      [pending.email],
    );
    expect(after.rows[0]?.used_at).toBeNull();
  });

  it('accepts a due event once and wipes the encrypted payload after SMTP acceptance', async () => {
    const pending = await registerDirect();
    const result = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => undefined,
    });
    expect(result?.status).toBe('accepted');
    expect(result?.attempts).toBe(1);

    const row = await outboxRow(pending.deliveryId);
    expect(row.status).toBe('accepted');
    expect(row.payload_ciphertext).toBeNull();
    expect(row.payload_iv).toBeNull();
    expect(row.payload_tag).toBeNull();

    const status = await request(app).get(`/api/v1/auth/email-delivery/${pending.deliveryId}`);
    expectStatus(status, 200);
    expect(status.body.delivery.status).toBe('accepted');
    expect(status.body.delivery).not.toHaveProperty('recipient');
    expect(JSON.stringify(status.body)).not.toContain(pending.token);
  });

  it('retries transient 4xx failures with backoff and then accepts', async () => {
    const pending = await registerDirect();
    const transient = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => {
        throw Object.assign(new Error('temporary'), { responseCode: 421 });
      },
    });
    expect(transient?.status).toBe('retrying');
    expect(transient?.attempts).toBe(1);
    expect(transient?.lastError).toBe('transient');

    const first = await outboxRow(pending.deliveryId);
    expect(first.status).toBe('pending');
    expect(first.payload_ciphertext).toBeTruthy();
    expect(new Date(first.next_attempt_at).getTime()).toBeGreaterThan(Date.now());

    const db = await getDb();
    await db.query('UPDATE email_outbox SET next_attempt_at = now() WHERE id = $1', [
      pending.deliveryId,
    ]);
    const accepted = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => undefined,
    });
    expect(accepted?.status).toBe('accepted');
    expect(accepted?.attempts).toBe(2);
  });

  it('dead-letters permanent 5xx failures and wipes token material', async () => {
    const pending = await registerDirect();
    const failed = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => {
        throw Object.assign(new Error('recipient rejected'), { responseCode: 550 });
      },
    });
    expect(failed?.status).toBe('failed');
    expect(failed?.lastError).toBe('permanent');

    const row = await outboxRow(pending.deliveryId);
    expect(row.payload_ciphertext).toBeNull();
    expect(await retryFailedEvent(pending.deliveryId)).toBe(false);
  });

  it('recovers an expired worker lease without double-sending concurrently', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    const firstClaim = await claimOutboxEvent(db, pending.deliveryId);
    expect(firstClaim?.id).toBe(pending.deliveryId);
    expect(firstClaim?.attempts).toBe(1);

    // A live lease must prevent a second claim.
    expect(await claimOutboxEvent(db, pending.deliveryId)).toBeNull();

    await db.query(
      `UPDATE email_outbox SET lock_expires_at = now() - interval '1 second' WHERE id = $1`,
      [pending.deliveryId],
    );
    const recovered = await claimOutboxEvent(db, pending.deliveryId);
    expect(recovered?.id).toBe(pending.deliveryId);
    expect(recovered?.attempts).toBe(2);
    await db.query(
      `UPDATE email_outbox SET lock_expires_at = now() - interval '1 second' WHERE id = $1`,
      [pending.deliveryId],
    );
    const accepted = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => undefined,
    });
    expect(accepted?.status).toBe('accepted');
    expect(accepted?.attempts).toBe(3);
  });

  it('cancels an expired verification event instead of sending a dead link', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    await db.query(
      `UPDATE email_verification_tokens SET expires_at = now() - interval '1 minute'
       WHERE user_id = $1`,
      [pending.userId],
    );
    const result = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => undefined,
    });
    expect(result?.status).toBe('cancelled');
    const row = await outboxRow(pending.deliveryId);
    expect(row.payload_ciphertext).toBeNull();
  });

  it('fails an expired final-attempt lease instead of leaving it processing forever', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    await db.query(
      `UPDATE email_outbox SET
         status = 'processing',
         attempts = max_attempts,
         locked_at = now() - interval '10 minutes',
         lock_expires_at = now() - interval '1 minute'
       WHERE id = $1`,
      [pending.deliveryId],
    );

    let delivered = false;
    const result = await processOutboxEvent(pending.deliveryId, {
      deliver: async () => {
        delivered = true;
        return undefined;
      },
    });
    expect(delivered).toBe(false);
    expect(result?.status).toBe('failed');
    const row = await outboxRow(pending.deliveryId);
    expect(row.payload_ciphertext).toBeNull();
  });

  it('cleans up tokens only after the retention window', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    await db.query(
      `UPDATE email_verification_tokens SET expires_at = now() - interval '40 days'
       WHERE user_id = $1`,
      [pending.userId],
    );

    const cleaned = await cleanupExpiredEmailRecords(db, 30);
    expect(cleaned.tokensDeleted).toBeGreaterThanOrEqual(1);
    const remaining = await db.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM email_verification_tokens WHERE user_id = $1',
      [pending.userId],
    );
    expect(Number(remaining.rows[0]?.count)).toBe(0);

    // Dead-lettered events are retained for the same window so operators can
    // inspect permanent failures, then removed with the rest of the history.
    const failed = await registerDirect();
    await processOutboxEvent(failed.deliveryId, {
      deliver: async () => {
        throw Object.assign(new Error('permanent rejection'), { responseCode: 550 });
      },
    });
    expect((await outboxRow(failed.deliveryId)).status).toBe('failed');
    await db.query(
      `UPDATE email_outbox SET created_at = now() - interval '40 days' WHERE id = $1`,
      [failed.deliveryId],
    );
    const cleanedHistory = await cleanupExpiredEmailRecords(db, 30);
    expect(cleanedHistory.outboxDeleted).toBeGreaterThanOrEqual(1);
    expect(await outboxRow(failed.deliveryId)).toBeUndefined();
  });

  it('enforces resend cooldown, invalidates the old token, and allows one new link', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    const cooldown = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: pending.email });
    expectStatus(cooldown, 202);
    expect(cooldown.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(cooldown.body.devVerificationUrl).toBeUndefined();

    const countAfterCooldown = await db.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM email_verification_tokens WHERE user_id = $1',
      [pending.userId],
    );
    expect(Number(countAfterCooldown.rows[0]?.count)).toBe(1);

    // Age the latest token past the cooldown while keeping it inside the hour.
    await db.query(
      `UPDATE email_verification_tokens SET created_at = now() - interval '5 minutes'
       WHERE user_id = $1`,
      [pending.userId],
    );
    const resent = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: pending.email });
    expectStatus(resent, 202);
    const freshUrl = resent.body.devVerificationUrl as string | undefined;
    expect(freshUrl).toBeTruthy();
    const freshToken = new URL(freshUrl!).searchParams.get('token');

    const oldAttempt = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: pending.token });
    expectStatus(oldAttempt, 400);
    const freshAttempt = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: freshToken });
    expectStatus(freshAttempt, 200);
  });

  it('applies the hourly account cap without enumerating accounts', async () => {
    const pending = await registerDirect();
    const db = await getDb();
    for (let index = 0; index < 4; index += 1) {
      await db.query(
        `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, now() + interval '1 hour', now())`,
        [`cap-${pending.userId}-${index}`, pending.userId, `hash-${pending.userId}-${index}`],
      );
    }
    await db.query(
      `UPDATE email_verification_tokens SET created_at = now() - interval '5 minutes'
       WHERE user_id = $1`,
      [pending.userId],
    );

    const capped = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: pending.email });
    expectStatus(capped, 202);
    expect(capped.body.devVerificationUrl).toBeUndefined();
    expect(capped.body.message).toContain('If that address needs confirmation');

    const unknown = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'missing.outbox@uiu.ac.bd' });
    expectStatus(unknown, 202);
    expect(unknown.body.message).toBe(capped.body.message);
  });

  it('escapes template values and includes both HTML and plain-text alternatives', () => {
    const rendered = renderVerificationEmail({
      displayName: '<script>alert("x")</script>',
      url: 'https://qonnect.example/verify-email?token=a&b=<c>',
      expiresInMinutes: 1440,
      variant: 'registration',
    });
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.html).toContain('token=a&amp;b=&lt;c&gt;');
    expect(rendered.text).toContain('https://qonnect.example/verify-email?token=a&b=<c>');
    expect(rendered.text).toContain('expires in 24 hours');
    expect(rendered.subject).toBe('Confirm your Qonnect email');
  });

  it('rejects contradictory SMTP TLS modes', () => {
    expect(resolveSmtpTls(465, true, undefined)).toEqual({ secure: true, requireTls: false });
    expect(resolveSmtpTls(587, false, true)).toEqual({ secure: false, requireTls: true });
    expect(resolveSmtpTls(2525, false, true)).toEqual({ secure: false, requireTls: true });
    expect(() => resolveSmtpTls(465, false, undefined)).toThrow(/implicit TLS/);
    expect(() => resolveSmtpTls(587, false, false)).toThrow(/requires SMTP_REQUIRE_TLS/);
    expect(() => resolveSmtpTls(2525, false, undefined)).toThrow(/Encrypted SMTP submission/);
  });

  it('builds TLS-safe Nodemailer options for implicit and STARTTLS submission', () => {
    const base = {
      host: 'smtp.provider.example',
      user: 'smtp-user',
      pass: 'smtp-pass',
    };
    const implicit = buildSmtpTransportOptions({
      ...base,
      port: 465,
      secure: true,
      requireTls: false,
    });
    expect(implicit.secure).toBe(true);
    expect(implicit.requireTLS).toBe(false);
    expect(implicit.tls).toEqual({ minVersion: 'TLSv1.2', rejectUnauthorized: true });
    expect(implicit.auth).toEqual({ user: 'smtp-user', pass: 'smtp-pass' });
    expect(implicit.pool).toBe(true);
    expect(implicit.debug).toBe(false);
    expect(implicit.logger).toBe(false);

    const startTls = buildSmtpTransportOptions({
      ...base,
      port: 587,
      secure: false,
      requireTls: true,
    });
    expect(startTls.secure).toBe(false);
    expect(startTls.requireTLS).toBe(true);
    expect(startTls.connectionTimeout).toBeGreaterThan(0);
    expect(startTls.socketTimeout).toBeGreaterThan(0);
  });

  it('returns a generic not-found for malformed delivery identifiers', async () => {
    const response = await request(app).get('/api/v1/auth/email-delivery/not-a-uuid');
    expectStatus(response, 404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

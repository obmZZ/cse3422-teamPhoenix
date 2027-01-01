import { Router } from 'express';
import { z } from 'zod';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@qonnect/shared';
import { config, isAllowedUniversityEmail } from '../config.js';
import { getDb, type DbClient } from '../db/index.js';
import { asyncHandler } from '../lib/errors.js';
import { ApiError } from '../lib/errors.js';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  revokeAllSessions,
  revokeSession,
  setSessionCookie,
  verifyPassword,
} from '../lib/auth.js';
import { hashToken, newId, newToken, normalizeStudentId, slugify } from '../lib/ids.js';
import { mapCurrentUser } from '../lib/identity.js';
import { parseBody } from '../lib/validate.js';
import { buildPasswordResetUrl, buildVerificationUrl } from '../lib/mailer.js';
import {
  cancelPendingEmails,
  enqueueEmail,
  getDeliveryStatus,
} from '../services/emailOutbox.js';
import { findUserRowByEmail, findUserRowById } from '../services/users.js';

export const authRouter = Router();

const resendSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

const UNIVERSITY_SLUG = 'uiu';
const VERIFICATION_TTL_MS = config.verification.tokenTtlMs;
const VERIFICATION_TTL_MINUTES = config.verification.tokenTtlMinutes;
const RESET_TTL_MS = config.verification.resetTokenTtlMs;
const RESET_TTL_MINUTES = config.verification.resetTokenTtlMinutes;

/**
 * Valid bcrypt hash used only to keep unknown-email logins on the same work
 * path as known-email logins. It is never compared to a stored password.
 */
const DUMMY_PASSWORD_HASH = '$2a$12$Jldk4BjcPNoTtSKXPD327e0YpPaGzfRfhQHsSkIfR0ThTngYU/tJW';

/**
 * Create a memorable, URL-safe handle from the email/name while guaranteeing
 * uniqueness. Reserved words are filtered by the shared schema on profile edit.
 */
async function generateHandle(
  db: Awaited<ReturnType<typeof getDb>>,
  email: string,
  displayName: string,
): Promise<string> {
  const local = email.split('@')[0] ?? displayName;
  let base = slugify(local || displayName).replace(/[-_]/g, '').slice(0, 18);
  if (!base || ['admin', 'moderator', 'qonnect', 'support'].includes(base)) base = 'student';

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffix = attempt === 0 ? '' : String(Math.floor(1000 + Math.random() * 9000));
    const candidate = `${base}${suffix}`.slice(0, 24);
    const exists = await db.query('SELECT 1 FROM users WHERE handle = $1', [candidate]);
    if (exists.rows.length === 0) return candidate;
  }
  return `${base}${newId().slice(0, 6)}`.slice(0, 24);
}

interface IssuedVerification {
  token: string;
  tokenId: string;
  expiresAt: string;
  outboxId: string;
}

/**
 * Issue one active verification link and its durable email event. The caller
 * runs this inside the transaction that creates or updates the account; prior
 * unused tokens are revoked first so only the newest link can succeed.
 */
async function issueVerificationToken(
  db: DbClient,
  user: { id: string; email: string; displayName: string },
  variant: 'registration' | 'resend' = 'registration',
): Promise<IssuedVerification> {
  const token = newToken();
  const tokenId = newId();
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS).toISOString();

  await db.query(
    `UPDATE email_verification_tokens SET used_at = now()
     WHERE user_id = $1 AND used_at IS NULL`,
    [user.id],
  );
  // Any queued message for an older link is now obsolete. Cancelling before
  // the new insert also means the fresh event cannot be caught by this sweep.
  await cancelPendingEmails(db, user.id, 'verify_email', 'token_superseded');
  await db.query(
    `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenId, user.id, hashToken(token), expiresAt],
  );
  const outboxId = await enqueueEmail(db, {
    eventType: 'verify_email',
    userId: user.id,
    recipient: user.email,
    payload: {
      kind: 'verify_email',
      token,
      tokenId,
      displayName: user.displayName,
      expiresAt,
      tokenTtlMinutes: VERIFICATION_TTL_MINUTES,
      variant,
    },
  });

  return { token, tokenId, expiresAt, outboxId };
}

/** Same contract for password resets; the raw token exists only in memory. */
async function issuePasswordResetToken(
  db: DbClient,
  user: { id: string; email: string; displayName: string },
): Promise<{ token: string; tokenId: string; expiresAt: string }> {
  const token = newToken();
  const tokenId = newId();
  const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();

  await db.query(
    `UPDATE password_reset_tokens SET used_at = now()
     WHERE user_id = $1 AND used_at IS NULL`,
    [user.id],
  );
  await cancelPendingEmails(db, user.id, 'password_reset', 'token_superseded');
  await db.query(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenId, user.id, hashToken(token), expiresAt],
  );
  await enqueueEmail(db, {
    eventType: 'password_reset',
    userId: user.id,
    recipient: user.email,
    payload: {
      kind: 'password_reset',
      token,
      tokenId,
      displayName: user.displayName,
      expiresAt,
      tokenTtlMinutes: RESET_TTL_MINUTES,
    },
  });

  return { token, tokenId, expiresAt };
}

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const input = parseBody(registerSchema, req.body);

    if (!isAllowedUniversityEmail(input.email)) {
      throw new ApiError(400, 'INVALID_EMAIL_DOMAIN', 'Registration is currently for UIU students only.', {
        email: `Use your UIU university email (${config.emailDomains.map((domain) => `@${domain}`).join(' or ')}).`,
      });
    }

    const db = await getDb();
    const university = await db.query<{ id: string }>(
      'SELECT id FROM universities WHERE slug = $1',
      [UNIVERSITY_SLUG],
    );
    const universityId = university.rows[0]?.id;
    if (!universityId) throw new Error('UIU university record is missing. Run the seed script.');

    const department = await db.query('SELECT 1 FROM departments WHERE id = $1 AND university_id = $2', [
      input.departmentId,
      universityId,
    ]);
    if (department.rows.length === 0) {
      throw ApiError.badRequest('Choose a valid UIU department.', {
        departmentId: 'Choose a valid UIU department.',
      });
    }

    if (input.academicSessionId) {
      const session = await db.query(
        'SELECT 1 FROM academic_sessions WHERE id = $1 AND university_id = $2',
        [input.academicSessionId, universityId],
      );
      if (session.rows.length === 0) {
        throw ApiError.badRequest('Choose a valid academic session.', {
          academicSessionId: 'Choose a valid academic session.',
        });
      }
    }

    const emailExists = await db.query('SELECT 1 FROM users WHERE email = $1', [input.email]);
    if (emailExists.rows.length > 0) {
      throw ApiError.conflict('An account with this email already exists.', {
        email: 'An account with this email already exists.',
      });
    }

    const normalizedStudentId = normalizeStudentId(input.studentId);
    const idExists = await db.query('SELECT 1 FROM users WHERE student_id = $1', [
      normalizedStudentId,
    ]);
    if (idExists.rows.length > 0) {
      throw ApiError.conflict('That student ID is already associated with an account.', {
        studentId: 'That student ID is already associated with an account.',
      });
    }

    const handle = await generateHandle(db, input.email, input.displayName);
    const passwordHash = await hashPassword(input.password);
    const userId = newId();
    let issued: IssuedVerification | null = null;

    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (
             id, university_id, email, password_hash, display_name, handle, student_id,
             role, account_status, department_id, academic_session_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'student', 'pending_email_verification', $8, $9)`,
          [
            userId,
            universityId,
            input.email,
            passwordHash,
            input.displayName,
            handle,
            normalizedStudentId,
            input.departmentId,
            input.academicSessionId ?? null,
          ],
        );
        // The token and its email event are part of registration. If either
        // cannot be written, the account must not be left behind in a
        // half-created state.
        issued = await issueVerificationToken(tx, {
          id: userId,
          email: input.email,
          displayName: input.displayName,
        });
      });
    } catch (error) {
      // Unique violations can still occur under concurrent registrations.
      const code = (error as { code?: string }).code;
      if (code === '23505') {
        throw ApiError.conflict('This email or student ID is already registered.');
      }
      throw error;
    }

    const devVerificationUrl =
      config.exposeDevEmailLinks && issued
        ? buildVerificationUrl((issued as IssuedVerification).token)
        : undefined;

    res.status(201).json({
      message:
        'Registration received. A confirmation email is queued for delivery to your UIU inbox.',
      email: input.email,
      emailDelivery: 'queued',
      ...(issued ? { deliveryId: (issued as IssuedVerification).outboxId } : {}),
      retryAfterSeconds: config.verification.resendCooldownSeconds,
      ...(devVerificationUrl ? { devVerificationUrl } : {}),
    });
  }),
);

authRouter.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { token } = parseBody(verifyEmailSchema, req.body);
    const db = await getDb();

    // Consume the token inside the same transaction that updates the account.
    // The conditional UPDATE is the concurrency gate: a duplicate request waits
    // for the row lock, then matches zero rows and rolls back cleanly. When no
    // row matches, a read-only follow-up distinguishes invalid, expired, and
    // already-used links without consuming anything.
    const userId = await db.transaction(async (tx) => {
      const tokenHash = hashToken(token);
      const consumed = await tx.query<{ user_id: string }>(
        `UPDATE email_verification_tokens
         SET used_at = now()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         RETURNING user_id`,
        [tokenHash],
      );

      const tokenRow = consumed.rows[0];
      if (!tokenRow) {
        const existing = await tx.query<{
          used_at: string | null;
          expires_at: string;
          email_verified_at: string | null;
        }>(
          `SELECT t.used_at, t.expires_at, u.email_verified_at
           FROM email_verification_tokens t
           JOIN users u ON u.id = t.user_id
           WHERE t.token_hash = $1`,
          [tokenHash],
        );
        const found = existing.rows[0];
        if (!found) {
          throw new ApiError(
            400,
            'TOKEN_INVALID',
            'This verification link is invalid or has expired. Request a new one.',
          );
        }
        if (new Date(found.expires_at).getTime() <= Date.now()) {
          throw new ApiError(
            400,
            'TOKEN_EXPIRED',
            'This verification link has expired. Request a new link.',
          );
        }
        throw new ApiError(
          400,
          'TOKEN_ALREADY_USED',
          found.email_verified_at
            ? 'This email is already confirmed. Sign in to continue.'
            : 'This verification link has already been used. Request a new link if your email is not confirmed.',
        );
      }

      await tx.query(
        `UPDATE email_verification_tokens
         SET used_at = now()
         WHERE user_id = $1 AND used_at IS NULL`,
        [tokenRow.user_id],
      );
      await tx.query(
        `UPDATE users SET
           email_verified_at = COALESCE(email_verified_at, now()),
           account_status = CASE
             WHEN account_status = 'pending_email_verification' THEN 'pending_student_id_review'
             ELSE account_status
           END,
           updated_at = now()
         WHERE id = $1`,
        [tokenRow.user_id],
      );
      // A link that was already used must not be delivered later from the
      // outbox if the worker had not reached it yet.
      await cancelPendingEmails(tx, tokenRow.user_id, 'verify_email', 'link_already_used');
      return tokenRow.user_id;
    });

    const user = await findUserRowById(db, userId);
    if (!user) throw ApiError.notFound('That account no longer exists.');

    const sessionToken = await createSession(user.id, req.get('user-agent'));
    setSessionCookie(res, sessionToken);

    res.json({
      message: 'Email confirmed. Your student ID is now awaiting administrator review.',
      user: mapCurrentUser(user),
    });
  }),
);

authRouter.post(
  '/resend-verification',
  asyncHandler(async (req, res) => {
    const { email } = parseBody(resendSchema, req.body);
    const db = await getDb();
    const user = await findUserRowByEmail(db, email);
    let issued: IssuedVerification | null = null;

    if (user && user.account_status === 'pending_email_verification') {
      issued = await db.transaction(async (tx) => {
        // Serialize resends for this account so two concurrent requests
        // cannot both pass the cooldown/cap check.
        const locked = await tx.query<{ account_status: string }>(
          'SELECT account_status FROM users WHERE id = $1 FOR UPDATE',
          [user.id],
        );
        if (locked.rows[0]?.account_status !== 'pending_email_verification') return null;

        const latest = await tx.query<{ created_at: string }>(
          `SELECT created_at FROM email_verification_tokens
           WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [user.id],
        );
        const latestIssuedAt = latest.rows[0]?.created_at
          ? new Date(latest.rows[0].created_at).getTime()
          : 0;
        if (
          latestIssuedAt &&
          Date.now() - latestIssuedAt < config.verification.resendCooldownSeconds * 1000
        ) {
          return null;
        }

        const hourly = await tx.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM email_verification_tokens
           WHERE user_id = $1 AND created_at > $2`,
          [user.id, new Date(Date.now() - 60 * 60 * 1000).toISOString()],
        );
        if (Number(hourly.rows[0]?.count) >= config.verification.maxSendsPerHour) {
          return null;
        }

        return issueVerificationToken(
          tx,
          {
            id: user.id,
            email: user.email,
            displayName: user.display_name,
          },
          'resend',
        );
      });
    }

    // The response is identical for unknown addresses, known addresses in a
    // cooldown, and accounts at the hourly cap. This prevents enumeration.
    const devVerificationUrl =
      config.exposeDevEmailLinks && issued
        ? buildVerificationUrl((issued as IssuedVerification).token)
        : undefined;

    res.status(202).json({
      message:
        'If that address needs confirmation, a new confirmation email will be queued. Delivery is retried automatically if the mail service is briefly unavailable.',
      retryAfterSeconds: config.verification.resendCooldownSeconds,
      ...(devVerificationUrl ? { devVerificationUrl } : {}),
    });
  }),
);

authRouter.get(
  '/email-delivery/:eventId',
  asyncHandler(async (req, res) => {
    const parsed = z.string().uuid().safeParse(req.params.eventId);
    if (!parsed.success) throw ApiError.notFound('That delivery record could not be found.');
    const delivery = await getDeliveryStatus(parsed.data);
    if (!delivery) throw ApiError.notFound('That delivery record could not be found.');
    res.set('Cache-Control', 'no-store');
    res.json({ delivery });
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const input = parseBody(loginSchema, req.body);
    const db = await getDb();
    const user = await findUserRowByEmail(db, input.email);

    // Generic credential errors avoid confirming which emails have accounts.
    // Unknown emails still pay one bcrypt comparison so response timing does
    // not reveal whether the account exists.
    if (!user) {
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    if (!(await verifyPassword(input.password, user.password_hash))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    const sessionToken = await createSession(user.id, req.get('user-agent'));
    setSessionCookie(res, sessionToken);

    res.json({ user: mapCurrentUser(user) });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.auth) await revokeSession(req.auth.sessionId);
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    // Refresh from the database so status changes made by an admin are
    // reflected without requiring a new login.
    const db = await getDb();
    const user = await findUserRowById(db, req.auth!.user.id);
    if (!user) throw ApiError.unauthorized();
    res.json({ user: mapCurrentUser(user) });
  }),
);

authRouter.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = parseBody(forgotPasswordSchema, req.body);
    const db = await getDb();
    const user = await findUserRowByEmail(db, email);
    let devUrl: string | undefined;

    if (user) {
      const issued = await db.transaction(async (tx) => {
        const locked = await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
        if (locked.rows.length === 0) return null;
        return issuePasswordResetToken(tx, {
          id: user.id,
          email: user.email,
          displayName: user.display_name,
        });
      });
      if (config.exposeDevEmailLinks && issued) {
        devUrl = buildPasswordResetUrl((issued as { token: string }).token);
      }
    }

    res.status(202).json({
      message: 'If an account exists for that email, a password reset link has been queued.',
      ...(devUrl ? { devResetUrl: devUrl } : {}),
    });
  }),
);

authRouter.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const input = parseBody(resetPasswordSchema, req.body);
    const db = await getDb();
    const passwordHash = await hashPassword(input.password);

    // The conditional UPDATE both validates and consumes the token. A second
    // concurrent request cannot update the password after this transaction
    // commits because its token row no longer matches.
    const userId = await db.transaction(async (tx) => {
      const consumed = await tx.query<{ user_id: string }>(
        `UPDATE password_reset_tokens
         SET used_at = now()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         RETURNING user_id`,
        [hashToken(input.token)],
      );

      const tokenRow = consumed.rows[0];
      if (!tokenRow) {
        throw ApiError.badRequest('This password reset link is invalid or has expired.');
      }

      await tx.query(
        `UPDATE password_reset_tokens SET used_at = now()
         WHERE user_id = $1 AND used_at IS NULL`,
        [tokenRow.user_id],
      );
      await tx.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [
        passwordHash,
        tokenRow.user_id,
      ]);
      await cancelPendingEmails(tx, tokenRow.user_id, 'password_reset', 'link_already_used');
      return tokenRow.user_id;
    });

    // A password change invalidates every existing browser session.
    await revokeAllSessions(userId);
    clearSessionCookie(res);

    res.json({ message: 'Your password has been updated. Sign in with the new password.' });
  }),
);

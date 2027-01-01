import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import type { CurrentUser } from '@qonnect/shared';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { ApiError } from './errors.js';
import { hashToken, newId, newToken } from './ids.js';
import { mapCurrentUser, type DateLike, type UserRow } from './identity.js';

type UserSessionRow = UserRow & {
  session_id: string;
  session_last_seen: DateLike;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: {
        user: CurrentUser;
        sessionId: string;
      };
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, config.bcryptRounds);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Session cookies are opaque, HTTP-only, SameSite=Lax, and secure in prod. */
export function setSessionCookie(res: Response, token: string): void {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

/** Create a revocable server-side session and return the raw cookie token. */
export async function createSession(userId: string, userAgent?: string): Promise<string> {
  const db = await getDb();
  const token = newToken();
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  await db.query(
    `INSERT INTO auth_sessions (id, user_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [newId(), userId, hashToken(token), userAgent?.slice(0, 250) ?? null, expiresAt.toISOString()],
  );
  return token;
}

export async function revokeSession(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.query(
    'UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL',
    [sessionId],
  );
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE auth_sessions SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL
       AND ($2::text IS NULL OR id <> $2)`,
    [userId, exceptSessionId ?? null],
  );
}

/**
 * Populate req.auth when a valid session cookie exists. It intentionally
 * never throws for guests: authorization is applied by the guards below.
 */
export async function attachSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const rawToken = req.cookies?.[config.cookieName] as string | undefined;
  if (!rawToken) {
    next();
    return;
  }

  try {
    const db = await getDb();
    // Indexed token lookup joins the user so one round-trip authenticates the
    // request and returns all data needed by the app shell.
    const session = await db.query<UserSessionRow>(
      `SELECT
         u.*,
         d.name AS department_name,
         d.code AS department_code,
         s.name AS session_name,
         s.term AS session_term,
         s.year AS session_year,
         (SELECT COUNT(*)::int FROM notifications n
           WHERE n.user_id = u.id AND n.is_read = FALSE) AS unread_count,
         a.id AS session_id,
         a.last_seen_at AS session_last_seen
       FROM auth_sessions a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN academic_sessions s ON s.id = u.academic_session_id
       WHERE a.token_hash = $1
         AND a.revoked_at IS NULL
         AND a.expires_at > now()
       LIMIT 1`,
      [hashToken(rawToken)],
    );

    const row = session.rows[0];
    if (!row) {
      clearSessionCookie(_res);
      next();
      return;
    }

    req.auth = { user: mapCurrentUser(row), sessionId: row.session_id };

    // Touch activity at most every 15 minutes to avoid a write per request.
    const lastSeen = row.session_last_seen ? new Date(row.session_last_seen).getTime() : 0;
    if (Date.now() - lastSeen > 15 * 60 * 1000) {
      await db.query('UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1', [
        row.session_id,
      ]);
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(ApiError.unauthorized());
    return;
  }
  next();
}

function inactivityMessage(user: CurrentUser): string {
  switch (user.accountStatus) {
    case 'pending_email_verification':
      return 'Confirm your UIU email before taking part.';
    case 'pending_student_id_review':
      return 'Your student ID is still under review. You can browse while you wait.';
    case 'suspended':
      return 'Your account is suspended and cannot post right now.';
    case 'rejected':
      return 'Your student verification was not approved.';
    default:
      return 'Your account is not active.';
  }
}

export function requireParticipant(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(ApiError.unauthorized());
    return;
  }
  if (!req.auth.user.permissions.canParticipate) {
    next(new ApiError(403, 'ACCOUNT_INACTIVE', inactivityMessage(req.auth.user)));
    return;
  }
  next();
}

export function requireModerator(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(ApiError.unauthorized());
    return;
  }
  if (!req.auth.user.permissions.canModerate) {
    next(ApiError.forbidden('Moderator access is required.'));
    return;
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(ApiError.unauthorized());
    return;
  }
  if (!req.auth.user.permissions.canAdminister) {
    next(ApiError.forbidden('Administrator access is required.'));
    return;
  }
  next();
}

export function requireFaculty(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(ApiError.unauthorized());
    return;
  }
  if (!req.auth.user.permissions.canFacultyVerify) {
    next(ApiError.forbidden('Only an approved faculty account can verify answers.'));
    return;
  }
  next();
}

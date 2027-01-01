import crypto from 'node:crypto';

/** Generate opaque IDs for entities (all IDs are stored as PostgreSQL TEXT). */
export function newId(): string {
  return crypto.randomUUID();
}

/** Generate a high-entropy bearer or email token; only its hash is persisted. */
export function newToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Hash tokens before storage so a database leak cannot be replayed. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Build a URL-safe slug without external dependencies. */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Student IDs are private and compared case-insensitively in practice.
 * Normalizing once at the boundary keeps uniqueness reliable.
 */
export function normalizeStudentId(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

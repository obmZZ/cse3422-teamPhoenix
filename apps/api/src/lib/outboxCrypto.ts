import crypto from 'node:crypto';
import { config } from '../config.js';
import { decodeOutboxEncryptionKey } from './secrets.js';

/**
 * Verification and reset tokens are only useful while they are unreadable in
 * the database. The outbox stores the token-bearing payload with AES-256-GCM;
 * every field is authenticated against the outbox row id so ciphertext cannot
 * be moved between events. Production requires an owner-managed 32-byte key.
 */
const DEVELOPMENT_KEY_MATERIAL = 'qonnect-development-outbox-key-not-for-production';

let cachedKey: Buffer | null = null;

function encryptionKey(): Buffer {
  if (cachedKey) return cachedKey;

  const configured = decodeOutboxEncryptionKey(config.outbox.encryptionKey);
  if (configured) {
    cachedKey = configured;
    return configured;
  }

  if (config.isProduction) {
    throw new Error('EMAIL_OUTBOX_ENCRYPTION_KEY must be a valid 32-byte key in production.');
  }

  cachedKey = crypto.createHash('sha256').update(DEVELOPMENT_KEY_MATERIAL).digest();
  return cachedKey;
}

function additionalData(outboxId: string): Buffer {
  return Buffer.from(`qonnect-email-outbox:${outboxId}`, 'utf8');
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  tag: string;
}

export function encryptOutboxPayload(outboxId: string, payload: unknown): EncryptedPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(additionalData(outboxId));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptOutboxPayload<T = unknown>(
  outboxId: string,
  encrypted: EncryptedPayload,
): T {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(encrypted.iv, 'base64'),
  );
  decipher.setAAD(additionalData(outboxId));
  decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

/** Prevent a cached key from surviving a deliberate process-level rotation. */
export function resetOutboxEncryptionKeyCache(): void {
  cachedKey = null;
}

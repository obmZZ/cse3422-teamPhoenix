/**
 * Secret decoding helpers kept free of application imports so both the
 * environment validator and the runtime outbox can share one strict parser.
 */

/**
 * Decode a 32-byte AES key supplied as 64 hex characters or base64. Returns
 * null for malformed values so callers can fail loudly without echoing the
 * secret in an error message.
 */
export function decodeOutboxEncryptionKey(value: string | null | undefined): Buffer | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let decoded: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    decoded = Buffer.from(trimmed, 'hex');
  } else {
    try {
      decoded = Buffer.from(trimmed, 'base64');
    } catch {
      return null;
    }
  }

  return decoded.length === 32 ? decoded : null;
}

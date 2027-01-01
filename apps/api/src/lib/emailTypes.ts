/**
 * Shared mail event contracts. Keeping these free of runtime imports avoids a
 * cycle between the outbox worker, the renderer, and the SMTP adapter.
 */
export const EMAIL_EVENT_TYPES = ['verify_email', 'password_reset'] as const;
export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];

export interface VerificationEmailPayload {
  kind: 'verify_email';
  token: string;
  tokenId: string;
  displayName: string;
  expiresAt: string;
  tokenTtlMinutes: number;
  variant: 'registration' | 'resend';
}

export interface PasswordResetEmailPayload {
  kind: 'password_reset';
  token: string;
  tokenId: string;
  displayName: string;
  expiresAt: string;
  tokenTtlMinutes: number;
}

export type EmailPayload = VerificationEmailPayload | PasswordResetEmailPayload;

/** A row returned after the worker claims an outbox event. */
export interface EmailOutboxRecord {
  id: string;
  event_type: EmailEventType;
  user_id: string;
  recipient: string;
  payload_ciphertext: string | null;
  payload_iv: string | null;
  payload_tag: string | null;
  status: 'pending' | 'processing' | 'accepted' | 'failed' | 'cancelled';
  attempts: number;
  max_attempts: number;
  next_attempt_at: string;
  locked_at: string | null;
  lock_expires_at: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  last_error_class: 'transient' | 'permanent' | null;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
}

export interface DeliveryStatus {
  status: 'queued' | 'sending' | 'retrying' | 'accepted' | 'failed' | 'cancelled';
  attempts: number;
  lastError: 'transient' | 'permanent' | null;
  retryAfterSeconds: number | null;
  updatedAt: string;
}

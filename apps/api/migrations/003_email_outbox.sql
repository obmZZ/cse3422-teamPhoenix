-- Durable transactional email outbox.
-- Token-bearing payloads are AES-256-GCM encrypted by the application. The
-- plaintext token is never stored in this table, only authenticated ciphertext
-- and the matching hash in the verification/reset token table.

CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('verify_email', 'password_reset')),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  payload_ciphertext TEXT,
  payload_iv TEXT,
  payload_tag TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'accepted', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 6 CHECK (max_attempts >= 1),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at TIMESTAMPTZ,
  lock_expires_at TIMESTAMPTZ,
  last_error_code TEXT,
  last_error_message TEXT,
  last_error_class TEXT
    CHECK (last_error_class IS NULL OR last_error_class IN ('transient', 'permanent')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_due
  ON email_outbox (status, next_attempt_at);

CREATE INDEX IF NOT EXISTS idx_email_outbox_user
  ON email_outbox (user_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_outbox_lease
  ON email_outbox (status, lock_expires_at)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS idx_email_outbox_created
  ON email_outbox (created_at);

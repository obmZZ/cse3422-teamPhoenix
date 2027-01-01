-- Additive indexes identified during the 26 December 2026 optimization pass.
-- Everything here is idempotent so a replay on an already-migrated database is
-- safe. No table or query contract changes.

-- Student-ID review queue and account-status counters filter users by status
-- and sort pending reviews by submission time.
CREATE INDEX IF NOT EXISTS idx_users_account_status_created
  ON users (account_status, created_at);

-- Periodic token cleanup deletes rows older than the retention cutoff.
CREATE INDEX IF NOT EXISTS idx_email_tokens_expiry
  ON email_verification_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_reset_tokens_expiry
  ON password_reset_tokens (expires_at);

-- Revoked sessions are retained briefly and then purged by revoked_at age.
CREATE INDEX IF NOT EXISTS idx_auth_sessions_revoked
  ON auth_sessions (revoked_at)
  WHERE revoked_at IS NOT NULL;

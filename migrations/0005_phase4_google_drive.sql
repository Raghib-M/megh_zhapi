-- Additive Phase 4 migration: encrypted app_secrets (e.g. Google OAuth client config)
-- and single-use D1 oauth_states for CSRF-protected Google Drive OAuth callbacks.
-- Never modifies or removes existing tables or rows.

CREATE TABLE IF NOT EXISTS app_secrets (
  key TEXT PRIMARY KEY,
  value_enc TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL,
  action TEXT NOT NULL DEFAULT 'connect',
  account_id TEXT,
  label TEXT,
  origin TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states (expires_at);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
VALUES (5, '0005_phase4_google_drive', datetime('now'));

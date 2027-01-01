-- Additive Phase 2 migration: storage core tables (storage_accounts, upload_sessions,
-- transfer_jobs) and storage_id column on files. Never drops or moves existing data.

ALTER TABLE files ADD COLUMN storage_id TEXT;
CREATE INDEX IF NOT EXISTS idx_files_storage_id ON files (storage_id);

CREATE TABLE IF NOT EXISTS storage_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'backblaze_b2',
  source TEXT NOT NULL DEFAULT 'user',
  endpoint_host TEXT NOT NULL,
  region TEXT NOT NULL,
  bucket TEXT NOT NULL,
  path_prefix TEXT NOT NULL DEFAULT '',
  quota_bytes INTEGER NOT NULL DEFAULT 10737418240,
  enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'untested',
  last_error TEXT,
  last_tested_at TEXT,
  used_bytes_cache INTEGER,
  credentials_enc TEXT,
  has_credentials INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS upload_sessions (
  id TEXT PRIMARY KEY,
  storage_id TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  total_size INTEGER NOT NULL DEFAULT 0,
  part_size INTEGER NOT NULL DEFAULT 16777216,
  total_parts INTEGER NOT NULL DEFAULT 1,
  parts_json TEXT NOT NULL DEFAULT '[]',
  folder_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upload_sessions_status ON upload_sessions (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_upload_sessions_storage ON upload_sessions (storage_id);

CREATE TABLE IF NOT EXISTS transfer_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'copy',
  file_id TEXT NOT NULL,
  source_storage_id TEXT NOT NULL,
  target_storage_id TEXT NOT NULL,
  source_path TEXT NOT NULL,
  target_path TEXT NOT NULL,
  target_upload_id TEXT,
  total_size INTEGER NOT NULL DEFAULT 0,
  part_size INTEGER NOT NULL DEFAULT 16777216,
  transferred_bytes INTEGER NOT NULL DEFAULT 0,
  next_part_number INTEGER NOT NULL DEFAULT 1,
  parts_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transfer_jobs_status ON transfer_jobs (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_jobs_file ON transfer_jobs (file_id);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
VALUES (4, '0004_phase2_storage_core', datetime('now'));

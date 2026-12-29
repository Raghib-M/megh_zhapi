-- MeghJhanpi Cloudflare D1 / SQLite initial schema (idempotent)
-- Replaces vault-db.json and in-memory PIN lockout Maps with atomic relational tables.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pin_lockouts (
  lock_key TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revoked_nonces (
  nonce TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT 'indigo',
  icon TEXT NOT NULL DEFAULT 'folder',
  parent_id TEXT NOT NULL DEFAULT '',
  starred INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0,
  trashed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  extension TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'other',
  size INTEGER NOT NULL DEFAULT 0,
  folder_id TEXT NOT NULL DEFAULT '',
  starred INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  description TEXT,
  checksum TEXT,
  width INTEGER,
  height INTEGER,
  thumb_key TEXT,
  captured_at TEXT,
  offline_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  trashed_at TEXT
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'indigo',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  action TEXT NOT NULL,
  target_name TEXT NOT NULL,
  target_id TEXT,
  target_type TEXT NOT NULL DEFAULT 'file',
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  device_label TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'desktop',
  browser TEXT NOT NULL DEFAULT 'Browser',
  os TEXT NOT NULL DEFAULT 'OS',
  revoked INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS storage_pools (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'backblaze_b2',
  quota_bytes INTEGER NOT NULL DEFAULT 10737418240,
  env_prefix TEXT,
  bucket_name TEXT,
  endpoint_host TEXT,
  external_url TEXT,
  routing_rule TEXT NOT NULL DEFAULT 'backup',
  notes TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS preferences (
  owner_id TEXT PRIMARY KEY,
  theme TEXT NOT NULL DEFAULT 'dark',
  default_view TEXT NOT NULL DEFAULT 'grid',
  storage_quota_bytes INTEGER NOT NULL DEFAULT 10737418240,
  ai_search_consent INTEGER NOT NULL DEFAULT 0,
  auto_lock_minutes INTEGER NOT NULL DEFAULT 15,
  owner_display_name TEXT NOT NULL DEFAULT 'মালিক',
  font_choice TEXT NOT NULL DEFAULT 'shishir',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_files_folder_trashed ON files (folder_id, trashed, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_files_captured_at ON files (captured_at);
CREATE INDEX IF NOT EXISTS idx_files_checksum ON files (checksum);
CREATE INDEX IF NOT EXISTS idx_folders_parent_trashed ON folders (parent_id, trashed);
CREATE INDEX IF NOT EXISTS idx_activities_created ON activities (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_pinned_updated ON notes (pinned DESC, updated_at DESC);

-- Additive Phase 1 migration: real shares, time capsules, constellation lines,
-- PDF bookmarks, and D1-backed text indexing (PDF + Bangla/English OCR).
-- Never drops or alters existing user data.

ALTER TABLE files ADD COLUMN indexed_text TEXT;

CREATE TABLE IF NOT EXISTS file_shares (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  file_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message_bn TEXT NOT NULL DEFAULT '',
  accent_hex TEXT NOT NULL DEFAULT '#5FC9BC',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_file_shares_token ON file_shares (token);
CREATE INDEX IF NOT EXISTS idx_file_shares_file_id ON file_shares (file_id);

CREATE TABLE IF NOT EXISTS time_capsules (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  letter TEXT NOT NULL DEFAULT '',
  file_ids_json TEXT NOT NULL DEFAULT '[]',
  unlock_date_iso TEXT NOT NULL,
  created_at TEXT NOT NULL,
  opened_at TEXT
);

CREATE TABLE IF NOT EXISTS constellation_lines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  from_label TEXT NOT NULL,
  to_label TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pdf_bookmarks (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  note_bn TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(file_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_pdf_bookmarks_file ON pdf_bookmarks (file_id, page_number);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
VALUES (3, '0003_phase1_real_features', datetime('now'));

-- Phase 6 (Management): additive non-sensitive app_settings table
-- Stores upload routing config (auto/manual, priority order, type/size/folder rules)
-- and optional folder backup rules. Zero destructive changes; keeps wrangler.toml untouched.

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at)
VALUES (6, '0006_phase6_management', datetime('now'));

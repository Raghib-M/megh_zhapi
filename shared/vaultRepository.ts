/**
 * Parameterized, atomic SQL repository for MeghJhanpi vault records and PIN lockouts.
 * Works identically on Cloudflare D1 (production) and node:sqlite (Express dev & tests).
 */

import type { SqlDatabase, SqlPreparedStatement, SqlValue } from './sqlAdapter';
import {
  DEFAULT_QUOTA_BYTES,
  generateId,
  normalizeVaultDb,
  type PinLockState,
  type StoredActivity,
  type StoredDevice,
  type StoredFileItem,
  type StoredFolder,
  type StoredPreferences,
  type StoredQuickNote,
  type StoredStoragePool,
  type VaultDb,
} from './vaultCore';

export const SCHEMA_VERSION = 1;

export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS vault_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS pin_lockouts (
    lock_key TEXT PRIMARY KEY,
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS revoked_nonces (
    nonce TEXT PRIMARY KEY,
    revoked_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS folders (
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
  )`,
  `CREATE TABLE IF NOT EXISTS files (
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
    thumb_data_url TEXT,
    dominant_color TEXT,
    captured_at TEXT,
    offline_pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    trashed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT 'indigo',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    action TEXT NOT NULL,
    target_name TEXT NOT NULL,
    target_id TEXT,
    target_type TEXT NOT NULL DEFAULT 'file',
    details TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    device_label TEXT NOT NULL,
    device_type TEXT NOT NULL DEFAULT 'desktop',
    browser TEXT NOT NULL DEFAULT 'Browser',
    os TEXT NOT NULL DEFAULT 'OS',
    revoked INTEGER NOT NULL DEFAULT 0,
    last_seen_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS storage_pools (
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
  )`,
  `CREATE TABLE IF NOT EXISTS preferences (
    owner_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL DEFAULT 'dark',
    default_view TEXT NOT NULL DEFAULT 'grid',
    storage_quota_bytes INTEGER NOT NULL DEFAULT 10737418240,
    ai_search_consent INTEGER NOT NULL DEFAULT 0,
    auto_lock_minutes INTEGER NOT NULL DEFAULT 15,
    owner_display_name TEXT NOT NULL DEFAULT 'মালিক',
    font_choice TEXT NOT NULL DEFAULT 'shishir',
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_files_folder_trashed ON files (folder_id, trashed, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_files_captured_at ON files (captured_at)`,
  `CREATE INDEX IF NOT EXISTS idx_files_checksum ON files (checksum)`,
  `CREATE INDEX IF NOT EXISTS idx_folders_parent_trashed ON folders (parent_id, trashed)`,
  `CREATE INDEX IF NOT EXISTS idx_activities_created ON activities (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_notes_pinned_updated ON notes (pinned DESC, updated_at DESC)`,
];

function safeJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function ensureSchema(sql: SqlDatabase): Promise<void> {
  const stmts = SCHEMA_STATEMENTS.map((q) => sql.prepare(q));
  stmts.push(
    sql
      .prepare(
        `INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`
      )
      .bind(SCHEMA_VERSION, '0001_initial', new Date().toISOString())
  );
  await sql.batch(stmts);

  // Additive Phase 4 columns for existing SQLite / D1 databases
  for (const colSql of [
    `ALTER TABLE files ADD COLUMN thumb_data_url TEXT`,
    `ALTER TABLE files ADD COLUMN dominant_color TEXT`,
  ]) {
    try {
      await sql.prepare(colSql).run();
    } catch {
      // column already exists
    }
  }
  await sql
    .prepare(`INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`)
    .bind(2, '0002_media_metadata', new Date().toISOString())
    .run();
}

// ============================================================
// Row <-> Domain mappers
// ============================================================

function rowToFolder(row: Record<string, unknown>): StoredFolder {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    name: String(row.name || ''),
    ...(row.description != null ? { description: String(row.description) } : {}),
    color: String(row.color || 'indigo'),
    icon: String(row.icon || 'folder'),
    parentId: String(row.parent_id || ''),
    starred: Boolean(Number(row.starred)),
    trashed: Boolean(Number(row.trashed)),
    trashedAt: row.trashed_at != null ? String(row.trashed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToFile(row: Record<string, unknown>): StoredFileItem {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    name: String(row.name || ''),
    originalName: String(row.original_name || row.name || ''),
    storagePath: String(row.storage_path || ''),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    extension: String(row.extension || ''),
    category: String(row.category || 'other'),
    size: Number(row.size || 0),
    folderId: String(row.folder_id || ''),
    starred: Boolean(Number(row.starred)),
    trashed: Boolean(Number(row.trashed)),
    tags: safeJsonArray(row.tags_json),
    ...(row.description != null ? { description: String(row.description) } : {}),
    ...(row.checksum != null ? { checksum: String(row.checksum) } : {}),
    ...(row.width != null ? { width: Number(row.width) } : {}),
    ...(row.height != null ? { height: Number(row.height) } : {}),
    ...(row.thumb_key != null ? { thumbKey: String(row.thumb_key) } : {}),
    ...(row.thumb_data_url != null ? { thumbDataUrl: String(row.thumb_data_url) } : {}),
    ...(row.dominant_color != null ? { dominantColor: String(row.dominant_color) } : {}),
    ...(row.captured_at != null ? { capturedAt: String(row.captured_at) } : {}),
    ...(row.offline_pinned != null ? { offlinePinned: Boolean(Number(row.offline_pinned)) } : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    trashedAt: row.trashed_at != null ? String(row.trashed_at) : null,
  };
}

function rowToNote(row: Record<string, unknown>): StoredQuickNote {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    title: String(row.title || ''),
    content: String(row.content || ''),
    color: String(row.color || 'indigo'),
    pinned: Boolean(Number(row.pinned)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToActivity(row: Record<string, unknown>): StoredActivity {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    action: String(row.action || 'upload'),
    targetName: String(row.target_name || ''),
    ...(row.target_id != null ? { targetId: String(row.target_id) } : {}),
    targetType: (String(row.target_type || 'file') as StoredActivity['targetType']),
    ...(row.details != null ? { details: String(row.details) } : {}),
    createdAt: String(row.created_at),
  };
}

function rowToDevice(row: Record<string, unknown>): StoredDevice {
  const dt = String(row.device_type || 'desktop');
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    deviceLabel: String(row.device_label || 'ব্যক্তিগত ডিভাইস'),
    deviceType: dt === 'mobile' || dt === 'tablet' ? dt : 'desktop',
    browser: String(row.browser || 'Browser'),
    os: String(row.os || 'OS'),
    revoked: Boolean(Number(row.revoked)),
    lastSeenAt: String(row.last_seen_at),
    createdAt: String(row.created_at),
  };
}

function rowToPool(row: Record<string, unknown>): StoredStoragePool {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id || 'owner'),
    name: String(row.name || ''),
    provider: String(row.provider || 'backblaze_b2') as StoredStoragePool['provider'],
    quotaBytes: Number(row.quota_bytes || DEFAULT_QUOTA_BYTES),
    ...(row.env_prefix != null ? { envPrefix: String(row.env_prefix) } : {}),
    ...(row.bucket_name != null ? { bucketName: String(row.bucket_name) } : {}),
    ...(row.endpoint_host != null ? { endpointHost: String(row.endpoint_host) } : {}),
    ...(row.external_url != null ? { externalUrl: String(row.external_url) } : {}),
    routingRule: String(row.routing_rule || 'backup') as StoredStoragePool['routingRule'],
    ...(row.notes != null ? { notes: String(row.notes) } : {}),
    enabled: Boolean(Number(row.enabled)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToPreferences(row: Record<string, unknown> | null, quotaBytes: number): StoredPreferences {
  if (!row) {
    return {
      ownerId: 'owner',
      theme: 'dark',
      defaultView: 'grid',
      storageQuotaBytes: quotaBytes,
      aiSearchConsent: false,
      autoLockMinutes: 15,
      ownerDisplayName: 'মালিক',
      fontChoice: 'shishir',
      updatedAt: new Date().toISOString(),
    };
  }
  const autoLock = Number(row.auto_lock_minutes);
  const validAutoLock: 0 | 5 | 15 | 30 =
    autoLock === 0 || autoLock === 5 || autoLock === 15 || autoLock === 30 ? autoLock : 15;
  const view = String(row.default_view || 'grid');
  return {
    ownerId: String(row.owner_id || 'owner'),
    theme: row.theme === 'light' ? 'light' : 'dark',
    defaultView: view === 'list' || view === 'mosaic' ? view : 'grid',
    storageQuotaBytes: quotaBytes,
    aiSearchConsent: Boolean(Number(row.ai_search_consent)),
    autoLockMinutes: validAutoLock,
    ownerDisplayName: String(row.owner_display_name || 'মালিক'),
    fontChoice: String(row.font_choice || 'shishir'),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

// ============================================================
// Atomic Reads & Writes
// ============================================================

export async function getVaultState(sql: SqlDatabase, quotaBytes = DEFAULT_QUOTA_BYTES): Promise<{
  folders: StoredFolder[];
  files: StoredFileItem[];
  notes: StoredQuickNote[];
  activities: StoredActivity[];
  devices: StoredDevice[];
  preferences: StoredPreferences;
}> {
  const [foldersRes, filesRes, notesRes, activitiesRes, devicesRes, prefRes] = await Promise.all([
    sql.prepare(`SELECT * FROM folders ORDER BY created_at ASC`).all(),
    sql.prepare(`SELECT * FROM files ORDER BY created_at DESC`).all(),
    sql.prepare(`SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC`).all(),
    sql.prepare(`SELECT * FROM activities ORDER BY created_at DESC LIMIT 250`).all(),
    sql.prepare(`SELECT * FROM devices ORDER BY last_seen_at DESC LIMIT 30`).all(),
    sql.prepare(`SELECT * FROM preferences WHERE owner_id = ?`).bind('owner').first(),
  ]);

  return {
    folders: foldersRes.results.map(rowToFolder),
    files: filesRes.results.map(rowToFile),
    notes: notesRes.results.map(rowToNote),
    activities: activitiesRes.results.map(rowToActivity),
    devices: devicesRes.results.map(rowToDevice),
    preferences: rowToPreferences(prefRes, quotaBytes),
  };
}

export async function getVaultEntityCounts(sql: SqlDatabase): Promise<{
  folders: number;
  files: number;
  notes: number;
  storagePools: number;
}> {
  const [foldersRow, filesRow, notesRow, poolsRow] = await Promise.all([
    sql.prepare(`SELECT COUNT(*) AS cnt FROM folders`).first<{ cnt: number }>(),
    sql.prepare(`SELECT COUNT(*) AS cnt FROM files`).first<{ cnt: number }>(),
    sql.prepare(`SELECT COUNT(*) AS cnt FROM notes`).first<{ cnt: number }>(),
    sql.prepare(`SELECT COUNT(*) AS cnt FROM storage_pools`).first<{ cnt: number }>(),
  ]);
  return {
    folders: Number(foldersRow?.cnt ?? 0),
    files: Number(filesRow?.cnt ?? 0),
    notes: Number(notesRow?.cnt ?? 0),
    storagePools: Number(poolsRow?.cnt ?? 0),
  };
}

export async function getPinHash(sql: SqlDatabase): Promise<string | null> {
  const row = await sql.prepare(`SELECT value FROM vault_meta WHERE key = ?`).bind('pin_hash').first<{ value: string }>();
  return row?.value ?? null;
}

export async function setPinHash(sql: SqlDatabase, pinHash: string): Promise<void> {
  await sql
    .prepare(
      `INSERT INTO vault_meta (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind('pin_hash', pinHash, new Date().toISOString())
    .run();
}

export async function isNonceRevoked(sql: SqlDatabase, nonce: string): Promise<boolean> {
  const row = await sql.prepare(`SELECT nonce FROM revoked_nonces WHERE nonce = ?`).bind(nonce).first();
  return Boolean(row);
}

export async function revokeNonce(sql: SqlDatabase, nonce: string): Promise<void> {
  await sql.batch([
    sql
      .prepare(`INSERT OR IGNORE INTO revoked_nonces (nonce, revoked_at) VALUES (?, ?)`)
      .bind(nonce, new Date().toISOString()),
    sql.prepare(
      `DELETE FROM revoked_nonces WHERE nonce NOT IN (
         SELECT nonce FROM revoked_nonces ORDER BY revoked_at DESC LIMIT 200
       )`
    ),
  ]);
}

export async function isDeviceRevoked(sql: SqlDatabase, deviceId: string): Promise<boolean> {
  const row = await sql.prepare(`SELECT revoked FROM devices WHERE id = ?`).bind(deviceId).first<{ revoked: number }>();
  return Boolean(row && Number(row.revoked) === 1);
}

// ============================================================
// Atomic Persistent PIN Lockout Counter
// ============================================================

export async function checkPinLockSql(
  sql: SqlDatabase,
  lockKey: string,
  nowMs = Date.now()
): Promise<{ locked: boolean; minutesLeft: number }> {
  const row = await sql
    .prepare(`SELECT fails, locked_until FROM pin_lockouts WHERE lock_key = ?`)
    .bind(lockKey)
    .first<{ fails: number; locked_until: number }>();
  if (!row) return { locked: false, minutesLeft: 0 };
  const lockedUntil = Number(row.locked_until || 0);
  if (lockedUntil > nowMs) {
    return { locked: true, minutesLeft: Math.ceil((lockedUntil - nowMs) / 60_000) };
  }
  if (lockedUntil > 0 && lockedUntil <= nowMs) {
    await sql.prepare(`DELETE FROM pin_lockouts WHERE lock_key = ?`).bind(lockKey).run();
  }
  return { locked: false, minutesLeft: 0 };
}

export async function recordPinFailSql(
  sql: SqlDatabase,
  lockKey: string,
  maxFails: number,
  lockDurationMs: number,
  nowMs = Date.now()
): Promise<{ fails: number; remaining: number; locked: boolean; lockedUntil: number }> {
  const nowIso = new Date(nowMs).toISOString();
  await sql
    .prepare(
      `INSERT INTO pin_lockouts (lock_key, fails, locked_until, updated_at)
       VALUES (?, 1, 0, ?)
       ON CONFLICT(lock_key) DO UPDATE SET
         fails = CASE
           WHEN pin_lockouts.locked_until > 0 AND pin_lockouts.locked_until <= ? THEN 1
           ELSE pin_lockouts.fails + 1
         END,
         locked_until = CASE
           WHEN pin_lockouts.locked_until > 0 AND pin_lockouts.locked_until <= ? THEN 0
           ELSE pin_lockouts.locked_until
         END,
         updated_at = excluded.updated_at`
    )
    .bind(lockKey, nowIso, nowMs, nowMs)
    .run();

  const row = await sql
    .prepare(`SELECT fails, locked_until FROM pin_lockouts WHERE lock_key = ?`)
    .bind(lockKey)
    .first<{ fails: number; locked_until: number }>();
  const fails = Number(row?.fails || 1);

  if (fails >= maxFails) {
    const lockedUntil = nowMs + lockDurationMs;
    await sql
      .prepare(`UPDATE pin_lockouts SET locked_until = ?, updated_at = ? WHERE lock_key = ?`)
      .bind(lockedUntil, nowIso, lockKey)
      .run();
    return { fails, remaining: 0, locked: true, lockedUntil };
  }

  return { fails, remaining: maxFails - fails, locked: false, lockedUntil: 0 };
}

export async function clearPinLockSql(sql: SqlDatabase, lockKey: string): Promise<void> {
  await sql.prepare(`DELETE FROM pin_lockouts WHERE lock_key = ?`).bind(lockKey).run();
}

// ============================================================
// Files
// ============================================================

export async function insertFileRecord(sql: SqlDatabase, item: StoredFileItem): Promise<void> {
  await sql
    .prepare(
      `INSERT OR REPLACE INTO files (
        id, owner_id, name, original_name, storage_path, mime_type, extension, category,
        size, folder_id, starred, trashed, tags_json, description, checksum,
        width, height, thumb_key, captured_at, offline_pinned, created_at, updated_at, trashed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      item.id,
      item.ownerId || 'owner',
      item.name,
      item.originalName || item.name,
      item.storagePath,
      item.mimeType || 'application/octet-stream',
      item.extension || '',
      item.category || 'other',
      Math.max(0, Number(item.size || 0)),
      item.folderId || '',
      item.starred ? 1 : 0,
      item.trashed ? 1 : 0,
      JSON.stringify(Array.isArray(item.tags) ? item.tags : []),
      item.description ?? null,
      item.checksum ?? null,
      item.width ?? null,
      item.height ?? null,
      item.thumbKey ?? null,
      item.capturedAt ?? null,
      item.offlinePinned ? 1 : 0,
      item.createdAt,
      item.updatedAt,
      item.trashedAt ?? null
    )
    .run();
}

export async function getFileRecord(sql: SqlDatabase, fileId: string): Promise<StoredFileItem | null> {
  const row = await sql.prepare(`SELECT * FROM files WHERE id = ?`).bind(fileId).first();
  return row ? rowToFile(row) : null;
}

export async function updateFileRecord(sql: SqlDatabase, file: StoredFileItem): Promise<void> {
  await sql
    .prepare(
      `UPDATE files SET
        name = ?, folder_id = ?, starred = ?, trashed = ?, tags_json = ?,
        description = ?, width = ?, height = ?, thumb_key = ?, thumb_data_url = ?,
        dominant_color = ?, captured_at = ?, offline_pinned = ?,
        updated_at = ?, trashed_at = ?
       WHERE id = ?`
    )
    .bind(
      file.name,
      file.folderId || '',
      file.starred ? 1 : 0,
      file.trashed ? 1 : 0,
      JSON.stringify(Array.isArray(file.tags) ? file.tags : []),
      file.description ?? null,
      file.width ?? null,
      file.height ?? null,
      file.thumbKey ?? null,
      file.thumbDataUrl ?? null,
      file.dominantColor ?? null,
      file.capturedAt ?? null,
      file.offlinePinned ? 1 : 0,
      file.updatedAt,
      file.trashedAt ?? null,
      file.id
    )
    .run();
}

export async function deleteFileRecord(sql: SqlDatabase, fileId: string): Promise<void> {
  await sql.prepare(`DELETE FROM files WHERE id = ?`).bind(fileId).run();
}

export async function bulkMoveFileRecords(sql: SqlDatabase, fileIds: string[], targetFolderId: string): Promise<number> {
  if (fileIds.length === 0) return 0;
  const now = new Date().toISOString();
  const stmts = fileIds.map((id) =>
    sql.prepare(`UPDATE files SET folder_id = ?, updated_at = ? WHERE id = ?`).bind(targetFolderId, now, id)
  );
  await sql.batch(stmts);
  return fileIds.length;
}

export async function bulkTrashFileRecords(sql: SqlDatabase, fileIds: string[]): Promise<number> {
  if (fileIds.length === 0) return 0;
  const now = new Date().toISOString();
  const stmts = fileIds.map((id) =>
    sql
      .prepare(`UPDATE files SET trashed = 1, trashed_at = ?, updated_at = ? WHERE id = ?`)
      .bind(now, now, id)
  );
  await sql.batch(stmts);
  return fileIds.length;
}

export async function listTrashedFiles(sql: SqlDatabase): Promise<StoredFileItem[]> {
  const res = await sql.prepare(`SELECT * FROM files WHERE trashed = 1`).all();
  return res.results.map(rowToFile);
}

export async function purgeTrashRecords(sql: SqlDatabase): Promise<StoredFileItem[]> {
  const trashedFiles = await listTrashedFiles(sql);
  await sql.batch([
    sql.prepare(`DELETE FROM files WHERE trashed = 1`),
    sql.prepare(`UPDATE files SET folder_id = '' WHERE folder_id IN (SELECT id FROM folders WHERE trashed = 1)`),
    sql.prepare(`UPDATE folders SET parent_id = '' WHERE parent_id IN (SELECT id FROM folders WHERE trashed = 1)`),
    sql.prepare(`DELETE FROM folders WHERE trashed = 1`),
  ]);
  return trashedFiles;
}

export async function purgeExpiredTrashRecords(
  sql: SqlDatabase,
  cutoffIso: string
): Promise<StoredFileItem[]> {
  const expiredFilesRes = await sql
    .prepare(`SELECT * FROM files WHERE trashed = 1 AND trashed_at IS NOT NULL AND trashed_at <= ?`)
    .bind(cutoffIso)
    .all();
  const expiredFiles = expiredFilesRes.results.map(rowToFile);
  await sql.batch([
    sql
      .prepare(`DELETE FROM files WHERE trashed = 1 AND trashed_at IS NOT NULL AND trashed_at <= ?`)
      .bind(cutoffIso),
    sql
      .prepare(
        `UPDATE files SET folder_id = '' WHERE folder_id IN (
          SELECT id FROM folders WHERE trashed = 1 AND trashed_at IS NOT NULL AND trashed_at <= ?
        )`
      )
      .bind(cutoffIso),
    sql
      .prepare(
        `UPDATE folders SET parent_id = '' WHERE parent_id IN (
          SELECT id FROM folders WHERE trashed = 1 AND trashed_at IS NOT NULL AND trashed_at <= ?
        )`
      )
      .bind(cutoffIso),
    sql
      .prepare(`DELETE FROM folders WHERE trashed = 1 AND trashed_at IS NOT NULL AND trashed_at <= ?`)
      .bind(cutoffIso),
  ]);
  return expiredFiles;
}

// ============================================================
// Folders
// ============================================================

export async function insertFolderRecord(sql: SqlDatabase, folder: StoredFolder): Promise<void> {
  await sql
    .prepare(
      `INSERT OR REPLACE INTO folders (
        id, owner_id, name, description, color, icon, parent_id, starred, trashed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      folder.id,
      folder.ownerId || 'owner',
      folder.name,
      folder.description ?? null,
      folder.color || 'indigo',
      folder.icon || 'folder',
      folder.parentId || '',
      folder.starred ? 1 : 0,
      folder.trashed ? 1 : 0,
      folder.createdAt,
      folder.updatedAt
    )
    .run();
}

export async function getFolderRecord(sql: SqlDatabase, folderId: string): Promise<StoredFolder | null> {
  const row = await sql.prepare(`SELECT * FROM folders WHERE id = ?`).bind(folderId).first();
  return row ? rowToFolder(row) : null;
}

export async function listActiveFolders(sql: SqlDatabase): Promise<StoredFolder[]> {
  const res = await sql.prepare(`SELECT * FROM folders WHERE trashed = 0`).all();
  return res.results.map(rowToFolder);
}

export async function folderExists(sql: SqlDatabase, folderId: string): Promise<boolean> {
  if (!folderId) return false;
  const row = await sql.prepare(`SELECT id FROM folders WHERE id = ?`).bind(folderId).first();
  return Boolean(row);
}

export async function updateFolderRecord(sql: SqlDatabase, folder: StoredFolder): Promise<void> {
  await sql
    .prepare(
      `UPDATE folders SET
        name = ?, description = ?, color = ?, icon = ?, parent_id = ?, starred = ?, trashed = ?, trashed_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      folder.name,
      folder.description ?? null,
      folder.color,
      folder.icon,
      folder.parentId || '',
      folder.starred ? 1 : 0,
      folder.trashed ? 1 : 0,
      folder.trashedAt ?? null,
      folder.updatedAt,
      folder.id
    )
    .run();
}

export async function deleteFolderRecord(sql: SqlDatabase, folderId: string): Promise<StoredFolder | null> {
  const existing = await getFolderRecord(sql, folderId);
  if (!existing) return null;
  await sql.batch([
    sql.prepare(`UPDATE files SET folder_id = '' WHERE folder_id = ?`).bind(folderId),
    sql.prepare(`UPDATE folders SET parent_id = '' WHERE parent_id = ?`).bind(folderId),
    sql.prepare(`DELETE FROM folders WHERE id = ?`).bind(folderId),
  ]);
  return existing;
}

// ============================================================
// Notes
// ============================================================

export async function insertNoteRecord(sql: SqlDatabase, note: StoredQuickNote): Promise<void> {
  await sql
    .prepare(
      `INSERT OR REPLACE INTO notes (id, owner_id, title, content, color, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      note.id,
      note.ownerId || 'owner',
      note.title,
      note.content,
      note.color || 'indigo',
      note.pinned ? 1 : 0,
      note.createdAt,
      note.updatedAt
    )
    .run();
}

export async function getNoteRecord(sql: SqlDatabase, noteId: string): Promise<StoredQuickNote | null> {
  const row = await sql.prepare(`SELECT * FROM notes WHERE id = ?`).bind(noteId).first();
  return row ? rowToNote(row) : null;
}

export async function updateNoteRecord(sql: SqlDatabase, note: StoredQuickNote): Promise<void> {
  await sql
    .prepare(`UPDATE notes SET title = ?, content = ?, color = ?, pinned = ?, updated_at = ? WHERE id = ?`)
    .bind(note.title, note.content, note.color, note.pinned ? 1 : 0, note.updatedAt, note.id)
    .run();
}

export async function deleteNoteRecord(sql: SqlDatabase, noteId: string): Promise<StoredQuickNote | null> {
  const existing = await getNoteRecord(sql, noteId);
  if (!existing) return null;
  await sql.prepare(`DELETE FROM notes WHERE id = ?`).bind(noteId).run();
  return existing;
}

// ============================================================
// Activities
// ============================================================

export async function appendActivityRow(
  sql: SqlDatabase,
  entry: {
    id?: string;
    action: string;
    targetName: string;
    targetId?: string;
    targetType: 'file' | 'folder' | 'note' | 'security';
    details?: string;
    createdAt?: string;
  }
): Promise<void> {
  const id = entry.id || generateId('act');
  const createdAt = entry.createdAt || new Date().toISOString();
  await sql.batch([
    sql
      .prepare(
        `INSERT OR REPLACE INTO activities (id, owner_id, action, target_name, target_id, target_type, details, created_at)
         VALUES (?, 'owner', ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        entry.action,
        entry.targetName.slice(0, 255),
        entry.targetId ? entry.targetId.slice(0, 128) : null,
        entry.targetType,
        entry.details ? entry.details.slice(0, 300) : null,
        createdAt
      ),
    sql.prepare(
      `DELETE FROM activities WHERE id NOT IN (
         SELECT id FROM activities ORDER BY created_at DESC LIMIT 250
       )`
    ),
  ]);
}

export async function clearActivitiesRows(sql: SqlDatabase): Promise<void> {
  await sql.prepare(`DELETE FROM activities`).run();
}

// ============================================================
// Devices
// ============================================================

export async function upsertDeviceRecord(sql: SqlDatabase, device: StoredDevice): Promise<void> {
  await sql.batch([
    sql
      .prepare(
        `INSERT INTO devices (id, owner_id, device_label, device_type, browser, os, revoked, last_seen_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           device_label = excluded.device_label,
           device_type = excluded.device_type,
           browser = excluded.browser,
           os = excluded.os,
           revoked = 0,
           last_seen_at = excluded.last_seen_at`
      )
      .bind(
        device.id,
        device.ownerId || 'owner',
        device.deviceLabel.slice(0, 120),
        device.deviceType,
        device.browser.slice(0, 80),
        device.os.slice(0, 80),
        device.revoked ? 1 : 0,
        device.lastSeenAt,
        device.createdAt
      ),
    sql.prepare(
      `DELETE FROM devices WHERE id NOT IN (
         SELECT id FROM devices ORDER BY last_seen_at DESC LIMIT 30
       )`
    ),
  ]);
}

export async function revokeDeviceRecord(sql: SqlDatabase, deviceId: string): Promise<boolean> {
  const res = await sql.prepare(`UPDATE devices SET revoked = 1 WHERE id = ?`).bind(deviceId).run();
  return Number(res.meta?.changes ?? 0) > 0;
}

// ============================================================
// Preferences
// ============================================================

export async function getPreferencesRecord(sql: SqlDatabase, quotaBytes = DEFAULT_QUOTA_BYTES): Promise<StoredPreferences> {
  const row = await sql.prepare(`SELECT * FROM preferences WHERE owner_id = ?`).bind('owner').first();
  return rowToPreferences(row, quotaBytes);
}

export async function savePreferencesRecord(sql: SqlDatabase, prefs: StoredPreferences): Promise<void> {
  await sql
    .prepare(
      `INSERT INTO preferences (
        owner_id, theme, default_view, storage_quota_bytes, ai_search_consent,
        auto_lock_minutes, owner_display_name, font_choice, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_id) DO UPDATE SET
        theme = excluded.theme,
        default_view = excluded.default_view,
        storage_quota_bytes = excluded.storage_quota_bytes,
        ai_search_consent = excluded.ai_search_consent,
        auto_lock_minutes = excluded.auto_lock_minutes,
        owner_display_name = excluded.owner_display_name,
        font_choice = excluded.font_choice,
        updated_at = excluded.updated_at`
    )
    .bind(
      'owner',
      prefs.theme,
      prefs.defaultView,
      prefs.storageQuotaBytes,
      prefs.aiSearchConsent ? 1 : 0,
      prefs.autoLockMinutes,
      prefs.ownerDisplayName,
      prefs.fontChoice || 'shishir',
      prefs.updatedAt
    )
    .run();
}

// ============================================================
// Storage Pools (preserved intact while hidden from UI)
// ============================================================

export async function listStoragePools(sql: SqlDatabase): Promise<StoredStoragePool[]> {
  const res = await sql.prepare(`SELECT * FROM storage_pools ORDER BY created_at DESC`).all();
  return res.results.map(rowToPool);
}

export async function getStoragePoolRecord(sql: SqlDatabase, poolId: string): Promise<StoredStoragePool | null> {
  const row = await sql.prepare(`SELECT * FROM storage_pools WHERE id = ?`).bind(poolId).first();
  return row ? rowToPool(row) : null;
}

export async function insertStoragePoolRecord(sql: SqlDatabase, pool: StoredStoragePool): Promise<void> {
  await sql
    .prepare(
      `INSERT OR REPLACE INTO storage_pools (
        id, owner_id, name, provider, quota_bytes, env_prefix, bucket_name,
        endpoint_host, external_url, routing_rule, notes, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      pool.id,
      pool.ownerId || 'owner',
      pool.name,
      pool.provider,
      pool.quotaBytes,
      pool.envPrefix ?? null,
      pool.bucketName ?? null,
      pool.endpointHost ?? null,
      pool.externalUrl ?? null,
      pool.routingRule,
      pool.notes ?? null,
      pool.enabled ? 1 : 0,
      pool.createdAt,
      pool.updatedAt
    )
    .run();
}

export async function deleteStoragePoolRecord(sql: SqlDatabase, poolId: string): Promise<StoredStoragePool | null> {
  const existing = await getStoragePoolRecord(sql, poolId);
  if (!existing) return null;
  await sql.prepare(`DELETE FROM storage_pools WHERE id = ?`).bind(poolId).run();
  return existing;
}

// ============================================================
// Reversible JSON <-> SQL Migration & Parity Verification
// ============================================================

export interface MigrationSummary {
  folders: number;
  files: number;
  notes: number;
  activities: number;
  devices: number;
  storagePools: number;
  revokedNonces: number;
  hasPinHash: boolean;
  hasLockout: boolean;
}

export async function importVaultJsonToSql(
  sql: SqlDatabase,
  rawJson: Partial<VaultDb> | null | undefined,
  quotaBytes = DEFAULT_QUOTA_BYTES,
  options: { lockoutKey?: string } = {}
): Promise<MigrationSummary> {
  await ensureSchema(sql);
  const db = normalizeVaultDb(rawJson, quotaBytes);
  const nowIso = new Date().toISOString();
  const stmts: SqlPreparedStatement[] = [];

  if (db.pinHash) {
    stmts.push(
      sql
        .prepare(
          `INSERT INTO vault_meta (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .bind('pin_hash', db.pinHash, nowIso)
    );
  }

  if (db.lockout && (db.lockout.fails > 0 || db.lockout.lockedUntil > 0)) {
    stmts.push(
      sql
        .prepare(
          `INSERT INTO pin_lockouts (lock_key, fails, locked_until, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(lock_key) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until, updated_at = excluded.updated_at`
        )
        .bind(options.lockoutKey || 'global:pin', db.lockout.fails, db.lockout.lockedUntil, nowIso)
    );
  }

  for (const nonce of db.revokedNonces || []) {
    if (nonce) {
      stmts.push(sql.prepare(`INSERT OR IGNORE INTO revoked_nonces (nonce, revoked_at) VALUES (?, ?)`).bind(nonce, nowIso));
    }
  }

  for (const f of db.folders) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO folders (id, owner_id, name, description, color, icon, parent_id, starred, trashed, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          f.id, f.ownerId || 'owner', f.name, f.description ?? null, f.color || 'indigo',
          f.icon || 'folder', f.parentId || '', f.starred ? 1 : 0, f.trashed ? 1 : 0, f.createdAt, f.updatedAt
        )
    );
  }

  for (const item of db.files) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO files (
            id, owner_id, name, original_name, storage_path, mime_type, extension, category,
            size, folder_id, starred, trashed, tags_json, description, checksum,
            width, height, thumb_key, captured_at, offline_pinned, created_at, updated_at, trashed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          item.id, item.ownerId || 'owner', item.name, item.originalName || item.name,
          item.storagePath, item.mimeType || 'application/octet-stream', item.extension || '',
          item.category || 'other', Math.max(0, Number(item.size || 0)), item.folderId || '',
          item.starred ? 1 : 0, item.trashed ? 1 : 0, JSON.stringify(Array.isArray(item.tags) ? item.tags : []),
          item.description ?? null, item.checksum ?? null, item.width ?? null, item.height ?? null,
          item.thumbKey ?? null, item.capturedAt ?? null, item.offlinePinned ? 1 : 0,
          item.createdAt, item.updatedAt, item.trashedAt ?? null
        )
    );
  }

  for (const n of db.notes) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO notes (id, owner_id, title, content, color, pinned, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(n.id, n.ownerId || 'owner', n.title, n.content, n.color || 'indigo', n.pinned ? 1 : 0, n.createdAt, n.updatedAt)
    );
  }

  for (const a of db.activities) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO activities (id, owner_id, action, target_name, target_id, target_type, details, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(a.id, a.ownerId || 'owner', a.action, a.targetName, a.targetId ?? null, a.targetType || 'file', a.details ?? null, a.createdAt)
    );
  }

  for (const d of db.devices) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO devices (id, owner_id, device_label, device_type, browser, os, revoked, last_seen_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(d.id, d.ownerId || 'owner', d.deviceLabel, d.deviceType || 'desktop', d.browser, d.os, d.revoked ? 1 : 0, d.lastSeenAt, d.createdAt)
    );
  }

  for (const p of db.storagePools || []) {
    stmts.push(
      sql
        .prepare(
          `INSERT OR REPLACE INTO storage_pools (
            id, owner_id, name, provider, quota_bytes, env_prefix, bucket_name,
            endpoint_host, external_url, routing_rule, notes, enabled, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          p.id, p.ownerId || 'owner', p.name, p.provider, p.quotaBytes, p.envPrefix ?? null,
          p.bucketName ?? null, p.endpointHost ?? null, p.externalUrl ?? null, p.routingRule,
          p.notes ?? null, p.enabled ? 1 : 0, p.createdAt, p.updatedAt
        )
    );
  }

  const prefs = db.preferences;
  stmts.push(
    sql
      .prepare(
        `INSERT OR REPLACE INTO preferences (
          owner_id, theme, default_view, storage_quota_bytes, ai_search_consent,
          auto_lock_minutes, owner_display_name, font_choice, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'owner', prefs.theme, prefs.defaultView, prefs.storageQuotaBytes,
        prefs.aiSearchConsent ? 1 : 0, prefs.autoLockMinutes, prefs.ownerDisplayName,
        prefs.fontChoice || 'shishir', prefs.updatedAt
      )
  );

  // Batch in chunks of 80 statements (safe for D1 limits)
  for (let i = 0; i < stmts.length; i += 80) {
    await sql.batch(stmts.slice(i, i + 80));
  }

  return {
    folders: db.folders.length,
    files: db.files.length,
    notes: db.notes.length,
    activities: db.activities.length,
    devices: db.devices.length,
    storagePools: (db.storagePools || []).length,
    revokedNonces: (db.revokedNonces || []).length,
    hasPinHash: Boolean(db.pinHash),
    hasLockout: Boolean(db.lockout && (db.lockout.fails > 0 || db.lockout.lockedUntil > 0)),
  };
}

export async function exportSqlToVaultJson(
  sql: SqlDatabase,
  quotaBytes = DEFAULT_QUOTA_BYTES,
  options: { lockoutKey?: string } = {}
): Promise<VaultDb> {
  const [state, pinHash, pools, noncesRes, lockRow] = await Promise.all([
    getVaultState(sql, quotaBytes),
    getPinHash(sql),
    listStoragePools(sql),
    sql.prepare(`SELECT nonce FROM revoked_nonces ORDER BY revoked_at ASC`).all<{ nonce: string }>(),
    sql
      .prepare(`SELECT fails, locked_until FROM pin_lockouts WHERE lock_key = ?`)
      .bind(options.lockoutKey || 'global:pin')
      .first<{ fails: number; locked_until: number }>(),
  ]);

  const lockout: PinLockState | undefined = lockRow
    ? { fails: Number(lockRow.fails || 0), lockedUntil: Number(lockRow.locked_until || 0) }
    : undefined;

  return {
    ...(pinHash ? { pinHash } : {}),
    revokedNonces: noncesRes.results.map((r) => String(r.nonce)),
    ...(lockout ? { lockout } : {}),
    folders: state.folders,
    files: state.files,
    notes: state.notes,
    activities: state.activities,
    devices: state.devices,
    storagePools: pools,
    preferences: state.preferences,
  };
}

export function verifyMigrationParity(source: VaultDb, exported: VaultDb): {
  ok: boolean;
  mismatches: string[];
} {
  const mismatches: string[] = [];

  if (source.folders.length !== exported.folders.length) {
    mismatches.push(`folders count: source=${source.folders.length}, sql=${exported.folders.length}`);
  }
  if (source.files.length !== exported.files.length) {
    mismatches.push(`files count: source=${source.files.length}, sql=${exported.files.length}`);
  }
  if (source.notes.length !== exported.notes.length) {
    mismatches.push(`notes count: source=${source.notes.length}, sql=${exported.notes.length}`);
  }
  if (source.activities.length !== exported.activities.length) {
    mismatches.push(`activities count: source=${source.activities.length}, sql=${exported.activities.length}`);
  }
  if (source.devices.length !== exported.devices.length) {
    mismatches.push(`devices count: source=${source.devices.length}, sql=${exported.devices.length}`);
  }
  if ((source.storagePools || []).length !== (exported.storagePools || []).length) {
    mismatches.push(
      `storagePools count: source=${(source.storagePools || []).length}, sql=${(exported.storagePools || []).length}`
    );
  }
  if ((source.pinHash || '') !== (exported.pinHash || '')) {
    mismatches.push('pinHash mismatch');
  }
  const srcFileBytes = source.files.reduce((sum, f) => sum + Number(f.size || 0), 0);
  const expFileBytes = exported.files.reduce((sum, f) => sum + Number(f.size || 0), 0);
  if (srcFileBytes !== expFileBytes) {
    mismatches.push(`total file bytes: source=${srcFileBytes}, sql=${expFileBytes}`);
  }
  const expFileIds = new Set(exported.files.map((f) => f.id));
  for (const f of source.files) {
    if (!expFileIds.has(f.id)) mismatches.push(`missing file id: ${f.id}`);
  }
  const expFolderIds = new Set(exported.folders.map((f) => f.id));
  for (const f of source.folders) {
    if (!expFolderIds.has(f.id)) mismatches.push(`missing folder id: ${f.id}`);
  }
  if (source.preferences.ownerDisplayName !== exported.preferences.ownerDisplayName) {
    mismatches.push('ownerDisplayName mismatch');
  }
  if (source.preferences.theme !== exported.preferences.theme) {
    mismatches.push('theme mismatch');
  }

  return { ok: mismatches.length === 0, mismatches };
}

function sqlLiteral(value: SqlValue): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function buildD1MigrationSql(rawJson: Partial<VaultDb> | null | undefined, quotaBytes = DEFAULT_QUOTA_BYTES): string {
  const db = normalizeVaultDb(rawJson, quotaBytes);
  const nowIso = new Date().toISOString();
  const lines: string[] = [
    '-- MeghJhanpi reversible D1 import script (generated safely with SQL escaping)',
    ...SCHEMA_STATEMENTS.map((s) => `${s.trim()};`),
    `INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (${SCHEMA_VERSION}, '0001_initial', ${sqlLiteral(nowIso)});`,
  ];

  if (db.pinHash) {
    lines.push(
      `INSERT INTO vault_meta (key, value, updated_at) VALUES ('pin_hash', ${sqlLiteral(db.pinHash)}, ${sqlLiteral(nowIso)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`
    );
  }
  if (db.lockout && (db.lockout.fails > 0 || db.lockout.lockedUntil > 0)) {
    lines.push(
      `INSERT INTO pin_lockouts (lock_key, fails, locked_until, updated_at) VALUES ('global:pin', ${sqlLiteral(db.lockout.fails)}, ${sqlLiteral(db.lockout.lockedUntil)}, ${sqlLiteral(nowIso)}) ON CONFLICT(lock_key) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until, updated_at = excluded.updated_at;`
    );
  }
  for (const nonce of db.revokedNonces || []) {
    lines.push(
      `INSERT OR IGNORE INTO revoked_nonces (nonce, revoked_at) VALUES (${sqlLiteral(nonce)}, ${sqlLiteral(nowIso)});`
    );
  }
  for (const f of db.folders) {
    lines.push(
      `INSERT OR REPLACE INTO folders (id, owner_id, name, description, color, icon, parent_id, starred, trashed, created_at, updated_at) VALUES (${[
        f.id, f.ownerId || 'owner', f.name, f.description ?? null, f.color || 'indigo', f.icon || 'folder',
        f.parentId || '', f.starred ? 1 : 0, f.trashed ? 1 : 0, f.createdAt, f.updatedAt,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  for (const item of db.files) {
    lines.push(
      `INSERT OR REPLACE INTO files (id, owner_id, name, original_name, storage_path, mime_type, extension, category, size, folder_id, starred, trashed, tags_json, description, checksum, width, height, thumb_key, captured_at, offline_pinned, created_at, updated_at, trashed_at) VALUES (${[
        item.id, item.ownerId || 'owner', item.name, item.originalName || item.name, item.storagePath,
        item.mimeType || 'application/octet-stream', item.extension || '', item.category || 'other',
        Math.max(0, Number(item.size || 0)), item.folderId || '', item.starred ? 1 : 0, item.trashed ? 1 : 0,
        JSON.stringify(Array.isArray(item.tags) ? item.tags : []), item.description ?? null, item.checksum ?? null,
        item.width ?? null, item.height ?? null, item.thumbKey ?? null, item.capturedAt ?? null,
        item.offlinePinned ? 1 : 0, item.createdAt, item.updatedAt, item.trashedAt ?? null,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  for (const n of db.notes) {
    lines.push(
      `INSERT OR REPLACE INTO notes (id, owner_id, title, content, color, pinned, created_at, updated_at) VALUES (${[
        n.id, n.ownerId || 'owner', n.title, n.content, n.color || 'indigo', n.pinned ? 1 : 0, n.createdAt, n.updatedAt,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  for (const a of db.activities) {
    lines.push(
      `INSERT OR REPLACE INTO activities (id, owner_id, action, target_name, target_id, target_type, details, created_at) VALUES (${[
        a.id, a.ownerId || 'owner', a.action, a.targetName, a.targetId ?? null, a.targetType || 'file', a.details ?? null, a.createdAt,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  for (const d of db.devices) {
    lines.push(
      `INSERT OR REPLACE INTO devices (id, owner_id, device_label, device_type, browser, os, revoked, last_seen_at, created_at) VALUES (${[
        d.id, d.ownerId || 'owner', d.deviceLabel, d.deviceType || 'desktop', d.browser, d.os,
        d.revoked ? 1 : 0, d.lastSeenAt, d.createdAt,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  for (const p of db.storagePools || []) {
    lines.push(
      `INSERT OR REPLACE INTO storage_pools (id, owner_id, name, provider, quota_bytes, env_prefix, bucket_name, endpoint_host, external_url, routing_rule, notes, enabled, created_at, updated_at) VALUES (${[
        p.id, p.ownerId || 'owner', p.name, p.provider, p.quotaBytes, p.envPrefix ?? null, p.bucketName ?? null,
        p.endpointHost ?? null, p.externalUrl ?? null, p.routingRule, p.notes ?? null, p.enabled ? 1 : 0, p.createdAt, p.updatedAt,
      ].map(sqlLiteral).join(', ')});`
    );
  }
  const prefs = db.preferences;
  lines.push(
    `INSERT OR REPLACE INTO preferences (owner_id, theme, default_view, storage_quota_bytes, ai_search_consent, auto_lock_minutes, owner_display_name, font_choice, updated_at) VALUES (${[
      'owner', prefs.theme, prefs.defaultView, prefs.storageQuotaBytes, prefs.aiSearchConsent ? 1 : 0,
      prefs.autoLockMinutes, prefs.ownerDisplayName, prefs.fontChoice || 'shishir', prefs.updatedAt,
    ].map(sqlLiteral).join(', ')});`
  );

  return lines.join('\n') + '\n';
}

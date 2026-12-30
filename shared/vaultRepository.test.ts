import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { createNodeSqliteAdapter } from './sqlAdapter';
import {
  appendActivityRow,
  buildD1MigrationSql,
  bulkMoveFileRecords,
  bulkTrashFileRecords,
  checkPinLockSql,
  clearPinLockSql,
  deleteFolderRecord,
  ensureSchema,
  exportSqlToVaultJson,
  getFileRecord,
  getFolderRecord,
  getVaultEntityCounts,
  getVaultState,
  importVaultJsonToSql,
  insertFileRecord,
  insertFolderRecord,
  isDeviceRevoked,
  isNonceRevoked,
  purgeExpiredTrashRecords,
  purgeTrashRecords,
  recordPinFailSql,
  revokeDeviceRecord,
  revokeNonce,
  upsertDeviceRecord,
  verifyMigrationParity,
} from './vaultRepository';
import {
  detectUnimportedB2Migration,
  hashPinWeb,
  isPbkdf2PinHash,
  normalizeVaultDb,
  verifyEdgePin,
  type StoredFileItem,
  type VaultDb,
} from './vaultCore';

function makeTempDbPath(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-sql-test-'));
  return path.join(dir, name);
}

function cleanupTempFile(filePath: string): void {
  try {
    fs.rmSync(path.dirname(filePath), { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}

function sampleVaultJson(): VaultDb {
  const now = '2026-12-20T09:30:00.000Z';
  return normalizeVaultDb({
    pinHash: 'pbkdf2:25000:abcd:ef01',
    revokedNonces: ['nonce_old_1', "nonce'quoted"],
    lockout: { fails: 3, lockedUntil: 0 },
    folders: [
      {
        id: 'fld_mem',
        ownerId: 'owner',
        name: "বর্ষার স্মৃতি'২৬",
        description: "বৃষ্টির দিন ও ক'টি ছবি",
        color: 'teal',
        icon: 'image',
        parentId: '',
        starred: true,
        trashed: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    files: [
      {
        id: 'fil_bangla_1',
        ownerId: 'owner',
        name: "ছাদের বৃষ্টি'র ছবি.jpg",
        originalName: "ছাদের বৃষ্টি'র ছবি.jpg",
        storagePath: 'files/fil_bangla_1/rain.jpg',
        mimeType: 'image/jpeg',
        extension: 'jpg',
        category: 'image',
        size: 4096,
        folderId: 'fld_mem',
        starred: true,
        trashed: false,
        tags: ['বর্ষা', "মনে'র"],
        description: 'সন্ধ্যার মেঘলা আকাশ',
        checksum: 'abc123',
        width: 1920,
        height: 1080,
        thumbKey: 'thumbs/fil_bangla_1.webp',
        capturedAt: '2026-07-14T12:00:00.000Z',
        offlinePinned: true,
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      },
      {
        id: 'fil_doc_2',
        ownerId: 'owner',
        name: 'হিসাব.pdf',
        originalName: 'হিসাব.pdf',
        storagePath: 'files/fil_doc_2/doc.pdf',
        mimeType: 'application/pdf',
        extension: 'pdf',
        category: 'document',
        size: 8192,
        folderId: '',
        starred: false,
        trashed: false,
        tags: ['অফিস'],
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      },
    ],
    notes: [
      {
        id: 'not_1',
        ownerId: 'owner',
        title: 'বাজার তালিকা',
        content: "চা পাতা, আদা ও ব'ই",
        color: 'amber',
        pinned: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    activities: [
      {
        id: 'act_1',
        ownerId: 'owner',
        action: 'upload',
        targetName: "ছাদের বৃষ্টি'র ছবি.jpg",
        targetId: 'fil_bangla_1',
        targetType: 'file',
        createdAt: now,
      },
    ],
    devices: [
      {
        id: 'dev_phone',
        ownerId: 'owner',
        deviceLabel: 'পিক্সেল ফোন',
        deviceType: 'mobile',
        browser: 'Chrome',
        os: 'Android',
        revoked: false,
        lastSeenAt: now,
        createdAt: now,
      },
    ],
    storagePools: [
      {
        id: 'pool_1',
        ownerId: 'owner',
        name: 'বিকল্প R2',
        provider: 'cloudflare_r2',
        quotaBytes: 10 * 1024 * 1024 * 1024,
        bucketName: 'backup-bucket',
        routingRule: 'backup',
        enabled: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    preferences: {
      ownerId: 'owner',
      theme: 'light',
      defaultView: 'mosaic',
      storageQuotaBytes: 10 * 1024 * 1024 * 1024,
      aiSearchConsent: true,
      autoLockMinutes: 5,
      ownerDisplayName: 'অনিক',
      fontChoice: 'hind',
      updatedAt: now,
    },
  });
}

describe('vaultRepository (D1 / node:sqlite)', () => {
  it('applies schema idempotently', async () => {
    const raw = new DatabaseSync(':memory:');
    const sql = createNodeSqliteAdapter(raw);
    await ensureSchema(sql);
    await ensureSchema(sql);
    const state = await getVaultState(sql);
    assert.equal(state.files.length, 0);
    assert.equal(state.folders.length, 0);
    raw.close();
  });

  it('preserves all entries across 25 concurrent file uploads', async () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec('PRAGMA busy_timeout = 5000;');
    const sql = createNodeSqliteAdapter(raw);
    await ensureSchema(sql);

    const now = new Date().toISOString();
    const count = 25;
    await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const size = (i + 1) * 1024;
        const item: StoredFileItem = {
          id: `fil_concurrent_${i}`,
          ownerId: 'owner',
          name: `ফাইল_${i}.txt`,
          originalName: `ফাইল_${i}.txt`,
          storagePath: `files/fil_concurrent_${i}/f.txt`,
          mimeType: 'text/plain',
          extension: 'txt',
          category: 'document',
          size,
          folderId: '',
          starred: false,
          trashed: false,
          tags: ['parallel'],
          createdAt: now,
          updatedAt: now,
          trashedAt: null,
        };
        await insertFileRecord(sql, item);
        await appendActivityRow(sql, {
          action: 'upload',
          targetName: item.name,
          targetId: item.id,
          targetType: 'file',
        });
      })
    );

    const state = await getVaultState(sql);
    const expectedBytes = (count * (count + 1) * 1024) / 2;
    const actualBytes = state.files.reduce((sum, f) => sum + f.size, 0);

    assert.equal(state.files.length, count);
    assert.equal(actualBytes, expectedBytes);
    assert.equal(state.activities.length, count);
    raw.close();
  });

  it('persists PIN lockout counter across DB reopen and expires cleanly', async () => {
    const dbPath = makeTempDbPath('lockout.sqlite');
    try {
      const t0 = 1_700_000_000_000;
      const lockMs = 15 * 60 * 1000;
      const lockKey = '127.0.0.1:pin';

      const db1 = new DatabaseSync(dbPath);
      const sql1 = createNodeSqliteAdapter(db1);
      await ensureSchema(sql1);

      for (let i = 1; i <= 4; i++) {
        const r = await recordPinFailSql(sql1, lockKey, 5, lockMs, t0 + i * 1000);
        assert.equal(r.locked, false);
        assert.equal(r.remaining, 5 - i);
      }
      const fifth = await recordPinFailSql(sql1, lockKey, 5, lockMs, t0 + 5000);
      assert.equal(fifth.locked, true);
      assert.equal(fifth.remaining, 0);
      db1.close();

      // Reopen a fresh connection simulating server restart / isolate recycle
      const db2 = new DatabaseSync(dbPath);
      const sql2 = createNodeSqliteAdapter(db2);
      const activeLock = await checkPinLockSql(sql2, lockKey, t0 + 60_000);
      assert.equal(activeLock.locked, true);
      assert.ok(activeLock.minutesLeft >= 14);

      const expiredLock = await checkPinLockSql(sql2, lockKey, t0 + lockMs + 10_000);
      assert.equal(expiredLock.locked, false);

      // Re-fail once and clear explicitly
      await recordPinFailSql(sql2, lockKey, 5, lockMs, t0 + lockMs + 20_000);
      await clearPinLockSql(sql2, lockKey);
      const afterClear = await checkPinLockSql(sql2, lockKey, t0 + lockMs + 25_000);
      assert.equal(afterClear.locked, false);
      db2.close();
    } finally {
      cleanupTempFile(dbPath);
    }
  });

  it('round-trips JSON -> SQL -> JSON with full parity and new columns', async () => {
    const raw = new DatabaseSync(':memory:');
    const sql = createNodeSqliteAdapter(raw);
    const source = sampleVaultJson();

    const summary = await importVaultJsonToSql(sql, source);
    assert.equal(summary.folders, 1);
    assert.equal(summary.files, 2);
    assert.equal(summary.notes, 1);
    assert.equal(summary.storagePools, 1);
    assert.equal(summary.hasPinHash, true);
    assert.equal(summary.hasLockout, true);

    const exported = await exportSqlToVaultJson(sql);
    const parity = verifyMigrationParity(source, exported);
    assert.equal(parity.ok, true, parity.mismatches.join('; '));

    const banglaFile = exported.files.find((f) => f.id === 'fil_bangla_1');
    assert.ok(banglaFile);
    assert.equal(banglaFile.thumbKey, 'thumbs/fil_bangla_1.webp');
    assert.equal(banglaFile.capturedAt, '2026-07-14T12:00:00.000Z');
    assert.equal(banglaFile.offlinePinned, true);
    assert.equal(exported.preferences.fontChoice, 'hind');
    assert.equal(exported.lockout?.fails, 3);
    assert.ok(exported.revokedNonces?.includes("nonce'quoted"));
    raw.close();
  });

  it('builds SQL-safe D1 migration script that executes with full parity', async () => {
    const source = sampleVaultJson();
    const script = buildD1MigrationSql(source);
    assert.ok(script.includes("''")); // single quotes escaped

    const raw = new DatabaseSync(':memory:');
    raw.exec(script);
    const sql = createNodeSqliteAdapter(raw);
    const exported = await exportSqlToVaultJson(sql);
    const parity = verifyMigrationParity(source, exported);
    assert.equal(parity.ok, true, parity.mismatches.join('; '));
    raw.close();
  });

  it('handles folder deletion, bulk move/trash, purge, and revocations safely', async () => {
    const raw = new DatabaseSync(':memory:');
    const sql = createNodeSqliteAdapter(raw);
    await ensureSchema(sql);
    const now = new Date().toISOString();

    await insertFolderRecord(sql, {
      id: 'fld_a',
      ownerId: 'owner',
      name: 'ক',
      color: 'indigo',
      icon: 'folder',
      parentId: '',
      starred: false,
      trashed: false,
      createdAt: now,
      updatedAt: now,
    });
    await insertFileRecord(sql, {
      id: 'fil_a',
      ownerId: 'owner',
      name: 'a.txt',
      originalName: 'a.txt',
      storagePath: 'files/fil_a/a.txt',
      mimeType: 'text/plain',
      extension: 'txt',
      category: 'document',
      size: 100,
      folderId: 'fld_a',
      starred: false,
      trashed: false,
      tags: [],
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
    });

    await deleteFolderRecord(sql, 'fld_a');
    const afterFolderDelete = await getFileRecord(sql, 'fil_a');
    assert.equal(afterFolderDelete?.folderId, '');

    await bulkMoveFileRecords(sql, ['fil_a'], 'fld_other');
    assert.equal((await getFileRecord(sql, 'fil_a'))?.folderId, 'fld_other');

    await bulkTrashFileRecords(sql, ['fil_a']);
    assert.equal((await getFileRecord(sql, 'fil_a'))?.trashed, true);

    const purged = await purgeTrashRecords(sql);
    assert.equal(purged.length, 1);
    assert.equal(await getFileRecord(sql, 'fil_a'), null);

    await revokeNonce(sql, 'n123');
    assert.equal(await isNonceRevoked(sql, 'n123'), true);
    assert.equal(await isNonceRevoked(sql, 'n999'), false);

    await upsertDeviceRecord(sql, {
      id: 'dev_1',
      ownerId: 'owner',
      deviceLabel: 'Laptop',
      deviceType: 'desktop',
      browser: 'Chrome',
      os: 'Linux',
      revoked: false,
      lastSeenAt: now,
      createdAt: now,
    });
    assert.equal(await isDeviceRevoked(sql, 'dev_1'), false);
    await revokeDeviceRecord(sql, 'dev_1');
    assert.equal(await isDeviceRevoked(sql, 'dev_1'), true);
    raw.close();
  });

  it('verifies pbkdf2$ hashes from hashPinWeb and legacy pbkdf2: hashes in verifyEdgePin', async () => {
    const modernHash = await hashPinWeb('4927');
    assert.ok(modernHash.startsWith('pbkdf2$'));
    assert.equal(isPbkdf2PinHash(modernHash), true);
    assert.equal(await verifyEdgePin('4927', modernHash), true);
    assert.equal(await verifyEdgePin('8815', modernHash), false);

    // Legacy colon-delimited PBKDF2 format migrated from older JSON backups
    const legacyHash = modernHash.replaceAll('$', ':');
    assert.ok(legacyHash.startsWith('pbkdf2:'));
    assert.equal(isPbkdf2PinHash(legacyHash), true);
    assert.equal(await verifyEdgePin('4927', legacyHash), true);
    assert.equal(await verifyEdgePin('0000', legacyHash), false);

    // Unset hash falls back to boot PIN 8815; non-PBKDF2 hashes fail closed on Edge
    assert.equal(await verifyEdgePin('8815', null), true);
    assert.equal(await verifyEdgePin('1234', null), false);
    assert.equal(isPbkdf2PinHash('deadbeef:cafebabe'), false);
    assert.equal(await verifyEdgePin('8815', 'deadbeef:cafebabe'), false);
  });

  it('moves child files and subfolders to root on single delete, Empty Trash, and auto-purge', async () => {
    const raw = new DatabaseSync(':memory:');
    const sql = createNodeSqliteAdapter(raw);
    await ensureSchema(sql);
    const now = '2026-12-30T10:00:00.000Z';
    const expired = '2026-10-01T10:00:00.000Z';
    const recent = '2026-12-25T10:00:00.000Z';

    const makeFolder = (id: string, parentId: string, trashed: boolean, trashedAt: string | null = null) => ({
      id,
      ownerId: 'owner',
      name: id,
      color: 'indigo',
      icon: 'folder',
      parentId,
      starred: false,
      trashed,
      trashedAt,
      createdAt: now,
      updatedAt: now,
    });
    const makeFile = (id: string, folderId: string, trashed: boolean, trashedAt: string | null = null) => ({
      id,
      ownerId: 'owner',
      name: `${id}.txt`,
      originalName: `${id}.txt`,
      storagePath: `files/${id}/${id}.txt`,
      mimeType: 'text/plain',
      extension: 'txt',
      category: 'document' as const,
      size: 64,
      folderId,
      starred: false,
      trashed,
      tags: [],
      createdAt: now,
      updatedAt: now,
      trashedAt,
    });

    // 1. Single permanent folder delete moves both file and subfolder to root
    await insertFolderRecord(sql, makeFolder('fld_parent', '', false));
    await insertFolderRecord(sql, makeFolder('fld_child', 'fld_parent', false));
    await insertFileRecord(sql, makeFile('fil_child', 'fld_parent', false));
    await deleteFolderRecord(sql, 'fld_parent');
    assert.equal(await getFolderRecord(sql, 'fld_parent'), null);
    assert.equal((await getFolderRecord(sql, 'fld_child'))?.parentId, '');
    assert.equal((await getFileRecord(sql, 'fil_child'))?.folderId, '');

    // 2. Auto-purge (expired trashed folder) reparents active children, leaves non-expired folder intact
    await insertFolderRecord(sql, makeFolder('fld_exp', '', true));
    await sql.prepare(`UPDATE folders SET trashed_at = ? WHERE id = ?`).bind(expired, 'fld_exp').run();
    await insertFolderRecord(sql, makeFolder('fld_exp_sub', 'fld_exp', false));
    await insertFileRecord(sql, makeFile('fil_exp_active', 'fld_exp', false));
    await insertFolderRecord(sql, makeFolder('fld_recent_trash', '', true));
    await sql.prepare(`UPDATE folders SET trashed_at = ? WHERE id = ?`).bind(recent, 'fld_recent_trash').run();
    await insertFolderRecord(sql, makeFolder('fld_recent_sub', 'fld_recent_trash', false));
    await insertFileRecord(sql, makeFile('fil_recent_active', 'fld_recent_trash', false));

    await purgeExpiredTrashRecords(sql, '2026-11-30T00:00:00.000Z');
    assert.equal(await getFolderRecord(sql, 'fld_exp'), null);
    assert.equal((await getFolderRecord(sql, 'fld_exp_sub'))?.parentId, '');
    assert.equal((await getFileRecord(sql, 'fil_exp_active'))?.folderId, '');
    assert.ok(await getFolderRecord(sql, 'fld_recent_trash'));
    assert.equal((await getFolderRecord(sql, 'fld_recent_sub'))?.parentId, 'fld_recent_trash');

    // 3. Empty Trash deletes remaining trashed folder & reparents its active file and subfolder to root
    await purgeTrashRecords(sql);
    assert.equal(await getFolderRecord(sql, 'fld_recent_trash'), null);
    assert.equal((await getFolderRecord(sql, 'fld_recent_sub'))?.parentId, '');
    assert.equal((await getFileRecord(sql, 'fil_recent_active'))?.folderId, '');
    raw.close();
  });

  it('detects unimported B2 _meghjhanpi/vault-db.json records when D1 is empty', async () => {
    const raw = new DatabaseSync(':memory:');
    const sql = createNodeSqliteAdapter(raw);
    await ensureSchema(sql);
    const legacy = sampleVaultJson();

    const emptyCounts = await getVaultEntityCounts(sql);
    assert.deepEqual(emptyCounts, { folders: 0, files: 0, notes: 0, storagePools: 0 });

    // Empty D1 + non-empty B2 backup -> migration needed
    const detected = detectUnimportedB2Migration(emptyCounts, legacy);
    assert.ok(detected);
    assert.equal(detected.needed, true);
    assert.equal(detected.sourceKey, '_meghjhanpi/vault-db.json');
    assert.equal(detected.counts.folders, legacy.folders.length);
    assert.equal(detected.counts.files, legacy.files.length);
    assert.equal(detected.counts.notes, legacy.notes.length);
    assert.equal(detected.counts.storagePools, (legacy.storagePools || []).length);

    // Empty D1 + missing/empty B2 backup -> normal empty vault
    assert.equal(detectUnimportedB2Migration(emptyCounts, null), null);
    assert.equal(detectUnimportedB2Migration(emptyCounts, { folders: [], files: [], notes: [] }), null);

    // Once imported into D1 -> no migration banner shown
    await importVaultJsonToSql(sql, legacy);
    const importedCounts = await getVaultEntityCounts(sql);
    assert.ok(importedCounts.files > 0);
    assert.equal(detectUnimportedB2Migration(importedCounts, legacy), null);
    raw.close();
  });
});

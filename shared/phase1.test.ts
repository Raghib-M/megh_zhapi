import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  b2GetObject,
  b2UploadPartStream,
  computeMultipartPlan,
  DEFAULT_MULTIPART_PART_SIZE,
  MAX_MULTIPART_PART_SIZE,
  MAX_S3_PARTS,
  type B2Config,
} from './b2Storage.ts';
import {
  createEmptyVaultDb,
  isCapsuleUnlockDateReached,
  isValidPinOrPassphrase,
  redactTimeCapsule,
  signDownloadTokenWeb,
  verifyDownloadTokenWeb,
} from './vaultCore.ts';
import { createNodeSqliteAdapter } from './sqlAdapter.ts';
import {
  clearConstellationLines,
  deleteConstellationLine,
  deletePdfBookmark,
  deleteTimeCapsule,
  ensureSchema,
  getFileRecord,
  getFileShareByToken,
  getVaultMetaValue,
  importVaultJsonAdditive,
  insertConstellationLine,
  insertFileRecord,
  insertFileShare,
  insertTimeCapsule,
  listConstellationLines,
  listFileShares,
  listPdfBookmarks,
  listTimeCapsules,
  markTimeCapsuleOpened,
  revokeFileShare,
  updateFileIndexedText,
  upsertPdfBookmark,
} from './vaultRepository.ts';
import { isValidPinOrPassphrase as isValidPinClient } from '../src/utils/phoneHelpers.ts';

const TEST_B2_CFG: B2Config = {
  host: 's3.us-west-004.backblazeb2.com',
  region: 'us-west-004',
  bucket: 'test-bucket',
  keyId: 'test-key-id',
  applicationKey: 'test-secret-key',
};

function createTestSql() {
  const raw = new DatabaseSync(':memory:');
  return createNodeSqliteAdapter(raw);
}

test('computeMultipartPlan enforces 16 MiB default, <= 90 MiB part size, and <= 10,000 parts', () => {
  const kb1 = computeMultipartPlan(1024);
  assert.equal(kb1.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(kb1.totalParts, 1);

  const mb20 = computeMultipartPlan(20 * 1024 * 1024);
  assert.equal(mb20.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(mb20.totalParts, 2);

  const mb50 = computeMultipartPlan(50 * 1024 * 1024);
  assert.equal(mb50.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(mb50.totalParts, 4);

  const gb1 = computeMultipartPlan(1024 * 1024 * 1024);
  assert.equal(gb1.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(gb1.totalParts, 64);

  const gb500 = computeMultipartPlan(500 * 1024 * 1024 * 1024);
  assert.ok(gb500.partSize > DEFAULT_MULTIPART_PART_SIZE);
  assert.ok(gb500.partSize <= MAX_MULTIPART_PART_SIZE);
  assert.ok(gb500.totalParts <= MAX_S3_PARTS);
});

test('b2UploadPartStream signs with UNSIGNED-PAYLOAD and parses ETag', async () => {
  const origFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedSha256: string | null = null;
  let capturedLen: string | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const hdrs = new Headers(init?.headers);
    capturedSha256 = hdrs.get('x-amz-content-sha256');
    capturedLen = hdrs.get('content-length');
    return new Response(null, { status: 200, headers: { ETag: '"abc123etag"' } });
  }) as typeof fetch;

  try {
    const chunk = new Uint8Array(1024);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.close();
      },
    });
    const res = await b2UploadPartStream(TEST_B2_CFG, 'files/sample.bin', 'upload-1', 2, stream, chunk.byteLength);
    assert.equal(res.partNumber, 2);
    assert.equal(res.etag, 'abc123etag');
    assert.ok(capturedUrl.includes('partNumber=2'));
    assert.ok(capturedUrl.includes('uploadId=upload-1'));
    assert.equal(capturedSha256, 'UNSIGNED-PAYLOAD');
    assert.equal(capturedLen, '1024');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('b2GetObject forwards HTTP Range headers cleanly', async () => {
  const origFetch = globalThis.fetch;
  let capturedRange: string | null = null;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedRange = new Headers(init?.headers).get('range');
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: {
        'Content-Range': 'bytes 0-3/100',
        'Accept-Ranges': 'bytes',
      },
    });
  }) as typeof fetch;

  try {
    const res = await b2GetObject(TEST_B2_CFG, 'files/video.mp4', 'bytes=0-3');
    assert.equal(res.status, 206);
    assert.equal(capturedRange, 'bytes=0-3');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('importVaultJsonAdditive adds missing records once, never overwrites existing, and sets meta flag', async () => {
  const sql = createTestSql();
  await ensureSchema(sql);

  // Seed one existing file that must NOT be overwritten
  await insertFileRecord(sql, {
    id: 'file-existing',
    ownerId: 'owner',
    name: 'kept-name.pdf',
    originalName: 'kept-name.pdf',
    storagePath: 'files/file-existing.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 512,
    folderId: '',
    starred: true,
    trashed: false,
    tags: ['orig'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  });

  const legacy = createEmptyVaultDb();
  legacy.folders.push({
    id: 'fld-1',
    ownerId: 'owner',
    name: 'পুরোনো খোপ',
    color: 'teal',
    icon: 'folder',
    parentId: '',
    starred: false,
    trashed: false,
    createdAt: '2025-12-01T00:00:00.000Z',
    updatedAt: '2025-12-01T00:00:00.000Z',
  });
  legacy.files.push(
    {
      id: 'file-existing',
      ownerId: 'owner',
      name: 'should-not-overwrite.pdf',
      originalName: 'should-not-overwrite.pdf',
      storagePath: 'files/file-existing.pdf',
      mimeType: 'application/pdf',
      extension: 'pdf',
      category: 'document',
      size: 999,
      folderId: '',
      starred: false,
      trashed: false,
      tags: [],
      createdAt: '2025-12-01T00:00:00.000Z',
      updatedAt: '2025-12-01T00:00:00.000Z',
    },
    {
      id: 'file-missing',
      ownerId: 'owner',
      name: 'missing.jpg',
      originalName: 'missing.jpg',
      storagePath: 'files/file-missing.jpg',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 2048,
      folderId: 'fld-1',
      starred: false,
      trashed: false,
      tags: [],
      createdAt: '2025-12-01T00:00:00.000Z',
      updatedAt: '2025-12-01T00:00:00.000Z',
    }
  );

  const first = await importVaultJsonAdditive(sql, legacy);
  assert.equal(first.folders, 1);
  assert.equal(first.files, 1);

  const existingAfter = await getFileRecord(sql, 'file-existing');
  assert.equal(existingAfter?.name, 'kept-name.pdf');
  assert.equal(existingAfter?.size, 512);
  assert.ok(await getFileRecord(sql, 'file-missing'));
  assert.ok(await getVaultMetaValue(sql, 'b2_migration_done'));

  // Second run is strictly idempotent
  const second = await importVaultJsonAdditive(sql, legacy);
  assert.equal(second.folders, 0);
  assert.equal(second.files, 0);
});

test('signed download tokens validate signature, expiry, and shareToken binding', async () => {
  const secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const now = Date.now();
  const token = await signDownloadTokenWeb(
    { sub: 'download', fileId: 'file-1', download: true, exp: now + 60_000, shareToken: 'a'.repeat(32) },
    secret
  );

  const ok = await verifyDownloadTokenWeb(token, secret, now);
  assert.ok(ok);
  assert.equal(ok.fileId, 'file-1');
  assert.equal(ok.download, true);
  assert.equal(ok.shareToken, 'a'.repeat(32));

  assert.equal(await verifyDownloadTokenWeb(token, secret, now + 120_000), null);
  assert.equal(await verifyDownloadTokenWeb(token + 'x', secret, now), null);
  assert.equal(await verifyDownloadTokenWeb(token, 'wrong-secret', now), null);
});

test('redactTimeCapsule strictly hides letter and fileIds until unlock date is reached', () => {
  const cap = {
    id: 'cap-1',
    title: 'ভবিষ্যতের চিঠি',
    letter: 'গোপন বার্তা',
    fileIds: ['f1', 'f2'],
    unlockDateIso: '2027-06-01',
    createdAt: '2026-12-31T00:00:00.000Z',
    openedAt: null,
  };

  const beforeMs = new Date('2027-05-31T23:59:59Z').getTime();
  assert.equal(isCapsuleUnlockDateReached(cap.unlockDateIso, beforeMs), false);
  const lockedView = redactTimeCapsule(cap, beforeMs);
  assert.equal(lockedView.unlocked, false);
  assert.equal(lockedView.letter, undefined);
  assert.deepEqual(lockedView.fileIds, []);
  assert.equal(lockedView.fileCount, 2);

  const afterMs = new Date('2027-06-01T00:00:00Z').getTime();
  assert.equal(isCapsuleUnlockDateReached(cap.unlockDateIso, afterMs), true);
  const openView = redactTimeCapsule(cap, afterMs);
  assert.equal(openView.unlocked, true);
  assert.equal(openView.letter, 'গোপন বার্তা');
  assert.deepEqual(openView.fileIds, ['f1', 'f2']);
});

test('D1 CRUD round-trips for shares, capsules, constellations, bookmarks, and indexed text', async () => {
  const sql = createTestSql();
  await ensureSchema(sql);

  await insertFileRecord(sql, {
    id: 'doc-1',
    ownerId: 'owner',
    name: 'notes.pdf',
    originalName: 'notes.pdf',
    storagePath: 'files/doc-1.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 4096,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  });

  // Indexed text
  await updateFileIndexedText(sql, 'doc-1', 'রবীন্দ্রনাথের কবিতা এবং bangla search');
  const updatedDoc = await getFileRecord(sql, 'doc-1');
  assert.equal(updatedDoc?.indexedText, 'রবীন্দ্রনাথের কবিতা এবং bangla search');

  // Shares
  await insertFileShare(sql, {
    id: 'sh-1',
    fileId: 'doc-1',
    token: 'b'.repeat(48),
    title: 'বর্ষার চিঠি',
    messageBn: 'শুভেচ্ছা',
    accentHex: '#5FC9BC',
    expiresAt: '2028-01-01T00:00:00.000Z',
    revoked: false,
    createdAt: '2026-12-31T00:00:00.000Z',
  });
  const byToken = await getFileShareByToken(sql, 'b'.repeat(48));
  assert.equal(byToken?.fileId, 'doc-1');
  assert.equal((await listFileShares(sql)).length, 1);
  assert.equal(await revokeFileShare(sql, 'sh-1'), true);
  assert.equal((await getFileShareByToken(sql, 'b'.repeat(48)))?.revoked, true);

  // Capsules
  await insertTimeCapsule(sql, {
    id: 'tc-1',
    title: 'সিন্দুক',
    letter: 'প্রিয়',
    fileIds: ['doc-1'],
    unlockDateIso: '2026-01-01',
    createdAt: '2025-01-01T00:00:00.000Z',
    openedAt: null,
  });
  await markTimeCapsuleOpened(sql, 'tc-1', '2026-02-01T00:00:00.000Z');
  const caps = await listTimeCapsules(sql);
  assert.equal(caps.length, 1);
  assert.equal(caps[0].openedAt, '2026-02-01T00:00:00.000Z');
  assert.equal(await deleteTimeCapsule(sql, 'tc-1'), true);

  // Constellations
  await insertConstellationLine(sql, {
    id: 'a__b',
    name: 'A — B',
    fromId: 'a',
    toId: 'b',
    fromLabel: 'A',
    toLabel: 'B',
    createdAt: '2026-12-31T00:00:00.000Z',
  });
  assert.equal((await listConstellationLines(sql)).length, 1);
  assert.equal(await deleteConstellationLine(sql, 'a__b'), true);
  await clearConstellationLines(sql);
  assert.equal((await listConstellationLines(sql)).length, 0);

  // PDF bookmarks (upsert same file+page replaces note)
  const bm1 = await upsertPdfBookmark(sql, {
    id: 'bm-1',
    fileId: 'doc-1',
    pageNumber: 12,
    noteBn: 'প্রথম নোট',
    createdAt: '2026-12-31T00:00:00.000Z',
  });
  await upsertPdfBookmark(sql, {
    id: 'bm-2',
    fileId: 'doc-1',
    pageNumber: 12,
    noteBn: 'হালনাগাদ নোট',
    createdAt: '2026-12-31T00:01:00.000Z',
  });
  const bms = await listPdfBookmarks(sql);
  assert.equal(bms.length, 1);
  assert.equal(bms[0].noteBn, 'হালনাগাদ নোট');
  assert.equal(await deletePdfBookmark(sql, bms[0].id || bm1.id), true);
  assert.equal((await listPdfBookmarks(sql)).length, 0);
});

test('isValidPinOrPassphrase accepts 4-64 chars (digits, English, Bengali) and rejects invalid lengths', () => {
  for (const fn of [isValidPinOrPassphrase, isValidPinClient]) {
    assert.equal(fn('1234'), true);
    assert.equal(fn('১২৩৪৫৬'), true);
    assert.equal(fn('আমার-গোপন-মেঘ-২০২৬!'), true);
    assert.equal(fn('a'.repeat(64)), true);
    assert.equal(fn('123'), false);
    assert.equal(fn(''), false);
    assert.equal(fn('a'.repeat(65)), false);
  }
});

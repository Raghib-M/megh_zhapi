import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createNodeSqliteAdapter } from './sqlAdapter';
import { encryptCredentials, type EncryptedS3Credentials } from './credentialCrypto';
import {
  handleEdgeMediaStream,
  openMediaUpstream,
  resolveStreamMimeType,
  sanitizeRangeHeader,
} from './mediaStream';
import type { StoredFileItem, StoredStorageAccount } from './vaultCore';
import { ensureSchema, upsertStorageAccount } from './vaultRepository';

const MASTER_KEY = 'test-master-key-media-stream-1234567890';
const PRIMARY_B2 = {
  keyId: 'primary-key-id',
  applicationKey: 'primary-app-key',
  bucket: 'primary-bucket',
  host: 's3.us-west-004.backblazeb2.com',
  region: 'us-west-004',
};

function makeFile(overrides: Partial<StoredFileItem>): StoredFileItem {
  const now = new Date().toISOString();
  return {
    id: overrides.id || 'file_1',
    ownerId: 'owner',
    name: overrides.name || 'sample.mp4',
    originalName: overrides.originalName || overrides.name || 'sample.mp4',
    storagePath: overrides.storagePath || 'files/sample.mp4',
    mimeType: overrides.mimeType || 'video/mp4',
    extension: overrides.extension || 'mp4',
    category: overrides.category || 'video',
    size: overrides.size ?? 1024,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    checksum: overrides.checksum ?? 'abcdef1234567890abcdef1234567890',
    storageId: overrides.storageId ?? 'acct_primary_b2',
    createdAt: now,
    updatedAt: now,
    trashedAt: null,
  };
}

async function createStreamTestSql() {
  const raw = new DatabaseSync(':memory:');
  const sql = createNodeSqliteAdapter(raw);
  await ensureSchema(sql);
  const now = new Date().toISOString();
  const r2Enc = await encryptCredentials<EncryptedS3Credentials>(
    { keyId: 'r2-key', applicationKey: 'r2-secret' },
    MASTER_KEY
  );
  const pausedR2: StoredStorageAccount = {
    id: 'acct_r2_paused',
    name: 'Paused R2',
    provider: 'cloudflare_r2',
    source: 'user',
    endpointHost: 'demo123.r2.cloudflarestorage.com',
    region: 'auto',
    bucket: 'media-bucket',
    pathPrefix: 'archive',
    quotaBytes: 10 * 1024 * 1024 * 1024,
    enabled: false, // paused! must still allow streaming existing files
    status: 'connected',
    lastError: null,
    lastTestedAt: now,
    usedBytesCache: 0,
    credentialsEnc: r2Enc,
    hasCredentials: true,
    createdAt: now,
    updatedAt: now,
  };
  await upsertStorageAccount(sql, pausedR2);
  return { raw, sql };
}

test('sanitizeRangeHeader accepts single valid ranges and rejects invalid or multi-range values', () => {
  assert.equal(sanitizeRangeHeader('bytes=0-1023'), 'bytes=0-1023');
  assert.equal(sanitizeRangeHeader('bytes=512-'), 'bytes=512-');
  assert.equal(sanitizeRangeHeader('bytes=-500'), 'bytes=-500');
  assert.equal(sanitizeRangeHeader('  BYTES=10-20  '), 'bytes=10-20');
  assert.equal(sanitizeRangeHeader('bytes=0-10, 20-30'), null);
  assert.equal(sanitizeRangeHeader('bytes=100-50'), null);
  assert.equal(sanitizeRangeHeader('bytes=-'), null);
  assert.equal(sanitizeRangeHeader('items=0-5'), null);
  assert.equal(sanitizeRangeHeader(null), null);
});

test('resolveStreamMimeType neutralizes active content and infers missing media MIME types', () => {
  assert.equal(resolveStreamMimeType({ extension: 'html', mimeType: 'text/html' }), 'text/plain; charset=utf-8');
  assert.equal(resolveStreamMimeType({ extension: 'svg', mimeType: 'image/svg+xml' }), 'text/plain; charset=utf-8');
  assert.equal(resolveStreamMimeType({ extension: 'mp4', mimeType: 'application/octet-stream' }), 'video/mp4');
  assert.equal(resolveStreamMimeType({ extension: 'webm', mimeType: '' }), 'video/webm');
  assert.equal(resolveStreamMimeType({ extension: 'mov', mimeType: 'application/octet-stream' }), 'video/quicktime');
  assert.equal(resolveStreamMimeType({ extension: 'flac', mimeType: 'binary/octet-stream' }), 'audio/flac');
  assert.equal(resolveStreamMimeType({ extension: 'webp', mimeType: 'application/octet-stream' }), 'image/webp');
  assert.equal(resolveStreamMimeType({ extension: 'pdf', mimeType: 'application/octet-stream' }), 'application/pdf');
  assert.equal(resolveStreamMimeType({ extension: 'mp4', mimeType: 'video/mp4' }), 'video/mp4');
});

test('openMediaUpstream routes secondary and paused S3 accounts correctly instead of falling back to primary B2', async () => {
  const { raw, sql } = await createStreamTestSql();
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedRange: string | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedRange = new Headers(init?.headers).get('range');
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: {
        'Content-Length': '4',
        'Content-Range': 'bytes 0-3/100',
        ETag: '"etag-123"',
      },
    });
  }) as typeof fetch;

  try {
    const file = makeFile({
      storageId: 'acct_r2_paused',
      storagePath: 'files/clip.mp4',
      size: 100,
    });
    const res = await openMediaUpstream({
      sql,
      primaryB2: PRIMARY_B2,
      masterKey: MASTER_KEY,
      file,
      rangeHeader: 'bytes=0-3',
    });
    assert.equal(res.providerLabel, 'Cloudflare R2');
    assert.match(capturedUrl, /demo123\.r2\.cloudflarestorage\.com\/media-bucket\/archive\/files\/clip\.mp4/);
    assert.equal(capturedRange, 'bytes=0-3');
    assert.equal(res.response.status, 206);
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});

test('handleEdgeMediaStream returns proper 206, 416, and HEAD responses with full streaming headers', async () => {
  const { raw, sql } = await createStreamTestSql();
  const originalFetch = globalThis.fetch;
  let mode: '206' | '416' = '206';
  let capturedRange: string | null = null;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedRange = new Headers(init?.headers).get('range');
    if (mode === '416') {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': 'bytes */2000' },
      });
    }
    return new Response(new Uint8Array([9, 8, 7]), {
      status: 206,
      headers: {
        'Content-Length': '3',
        'Content-Range': 'bytes 0-2/2000',
        ETag: '"vid-etag"',
      },
    });
  }) as typeof fetch;

  try {
    const file = makeFile({
      name: 'monsoon.mp4',
      extension: 'mp4',
      mimeType: 'application/octet-stream',
      storageId: 'acct_primary_b2',
      size: 2000,
    });

    // 206 Partial Content
    const partial = await handleEdgeMediaStream({
      sql,
      primaryB2: PRIMARY_B2,
      masterKey: MASTER_KEY,
      file,
      rangeHeader: 'bytes=0-2',
      forceDownload: false,
    });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('Content-Type'), 'video/mp4');
    assert.equal(partial.headers.get('Accept-Ranges'), 'bytes');
    assert.equal(partial.headers.get('Content-Range'), 'bytes 0-2/2000');
    assert.equal(partial.headers.get('Vary'), 'Range');
    assert.equal(partial.headers.get('ETag'), '"vid-etag"');
    assert.equal(partial.headers.get('X-Content-Type-Options'), 'nosniff');

    // HEAD probe without Range recovers full Content-Length and empty body
    const headRes = await handleEdgeMediaStream({
      sql,
      primaryB2: PRIMARY_B2,
      masterKey: MASTER_KEY,
      file,
      rangeHeader: null,
      forceDownload: false,
      isHead: true,
    });
    assert.equal(capturedRange, 'bytes=0-0');
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('Content-Length'), '2000');
    assert.equal(headRes.headers.get('Content-Range'), null);
    assert.equal(await headRes.text(), '');

    // 416 Range Not Satisfiable preserved (not turned into 404)
    mode = '416';
    const invalidRange = await handleEdgeMediaStream({
      sql,
      primaryB2: PRIMARY_B2,
      masterKey: MASTER_KEY,
      file,
      rangeHeader: 'bytes=9000-9999',
      forceDownload: false,
    });
    assert.equal(invalidRange.status, 416);
    assert.equal(invalidRange.headers.get('Content-Range'), 'bytes */2000');
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});

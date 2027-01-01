import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  GOOGLE_CHUNK_GRANULARITY,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_MAX_CHUNK_SIZE,
  buildGoogleAuthUrl,
  computeGoogleChunkSize,
  computeGoogleContentRange,
  createGoogleDriveProvider,
  isGoogleAuthError,
  isAllowedGoogleUploadUrl,
  parseGoogleResumeNextByte,
} from './googleDriveProvider.ts';
import {
  completeGoogleOAuthCallback,
  getGoogleOAuthSettings,
  saveGoogleOAuthSettings,
  sha256Hex,
  startGoogleOAuthFlow,
  testGoogleDriveAccount,
} from './googleDriveService.ts';
import { createNodeSqliteAdapter } from './sqlAdapter.ts';
import { ensureSchema, listStorageAccounts } from './vaultRepository.ts';

const MASTER_KEY = 'phase4-google-drive-test-master-key-2026!';
const REDIRECT_URI = 'https://meghjhanpi.example/api/google-drive/oauth/callback';

function createTestSql() {
  return createNodeSqliteAdapter(new DatabaseSync(':memory:'));
}

test('Google Drive chunk sizing enforces exact 256 KiB multiples and safe Cloudflare limits', () => {
  assert.equal(computeGoogleChunkSize(100), GOOGLE_CHUNK_GRANULARITY);
  assert.equal(computeGoogleChunkSize(300 * 1024), GOOGLE_CHUNK_GRANULARITY);
  assert.equal(computeGoogleChunkSize(16 * 1024 * 1024), 16 * 1024 * 1024);
  assert.equal(computeGoogleChunkSize(17 * 1024 * 1024 + 1234) % GOOGLE_CHUNK_GRANULARITY, 0);
  assert.equal(computeGoogleChunkSize(200 * 1024 * 1024), GOOGLE_MAX_CHUNK_SIZE);
  assert.equal(GOOGLE_MAX_CHUNK_SIZE % GOOGLE_CHUNK_GRANULARITY, 0);

  assert.equal(computeGoogleContentRange(0, 262144, 1048576), 'bytes 0-262143/1048576');
  assert.equal(computeGoogleContentRange(262144, 262144, 1048576), 'bytes 262144-524287/1048576');
  assert.equal(computeGoogleContentRange(0, 0, 0), 'bytes */0');

  assert.equal(parseGoogleResumeNextByte('bytes=0-262143'), 262144);
  assert.equal(parseGoogleResumeNextByte('bytes=0-16777215'), 16777216);
  assert.equal(parseGoogleResumeNextByte(null), 0);
});

test('Google OAuth URL requests strictly drive.file scope with offline access and consent', () => {
  const raw = buildGoogleAuthUrl({
    clientId: '123456.apps.googleusercontent.com',
    redirectUri: REDIRECT_URI,
    state: 'abc123state',
    loginHint: 'user@example.com',
  });
  const parsed = new URL(raw);
  assert.equal(parsed.origin, 'https://accounts.google.com');
  assert.equal(parsed.searchParams.get('scope'), GOOGLE_DRIVE_SCOPE);
  assert.equal(parsed.searchParams.get('access_type'), 'offline');
  assert.equal(parsed.searchParams.get('prompt'), 'consent');
  assert.equal(parsed.searchParams.get('include_granted_scopes'), 'false');
  assert.equal(parsed.searchParams.get('state'), 'abc123state');
  assert.equal(parsed.searchParams.get('login_hint'), 'user@example.com');
  assert.equal(parsed.searchParams.get('redirect_uri'), REDIRECT_URI);
});

test('isAllowedGoogleUploadUrl blocks non-Google and non-HTTPS session URLs', () => {
  assert.equal(isAllowedGoogleUploadUrl('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc'), true);
  assert.equal(isAllowedGoogleUploadUrl('https://content.googleapis.com/upload/drive/v3/files?upload_id=xyz'), true);
  assert.equal(isAllowedGoogleUploadUrl('http://www.googleapis.com/upload/drive/v3/files'), false);
  assert.equal(isAllowedGoogleUploadUrl('https://evil.example.com/upload'), false);
  assert.equal(isAllowedGoogleUploadUrl('https://169.254.169.254/latest/meta-data'), false);
});

test('encrypted Google OAuth settings hide secrets and enforce single-use CSRF state + nonce cookie', async () => {
  const sql = createTestSql();
  await ensureSchema(sql);

  const initial = await getGoogleOAuthSettings(sql, MASTER_KEY, REDIRECT_URI);
  assert.equal(initial.configured, false);
  assert.equal(initial.redirectUri, REDIRECT_URI);
  assert.equal(initial.scope, GOOGLE_DRIVE_SCOPE);

  const saved = await saveGoogleOAuthSettings(
    sql,
    MASTER_KEY,
    {
      clientId: '987654321-demo.apps.googleusercontent.com',
      clientSecret: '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osed',
    },
    REDIRECT_URI
  );
  assert.ok(!('error' in saved));
  assert.equal(saved.configured, true);
  assert.equal(saved.hasClientSecret, true);
  assert.ok(!JSON.stringify(saved).includes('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osed'));

  const start = await startGoogleOAuthFlow(sql, MASTER_KEY, {
    redirectUri: REDIRECT_URI,
    origin: 'https://meghjhanpi.example',
    label: 'My Drive 1',
  });
  assert.ok(!('error' in start));
  const authUrl = new URL(start.url);
  const state = authUrl.searchParams.get('state') || '';
  assert.ok(state.length >= 20);

  // Wrong nonce must fail AND consume state (single-use)
  const badNonceRes = await completeGoogleOAuthCallback(sql, MASTER_KEY, {
    code: 'fake_code',
    state,
    cookieNonce: 'wrong-nonce',
    redirectUri: REDIRECT_URI,
  });
  assert.equal(badNonceRes.ok, false);

  // Replaying same state must fail even with the real nonce
  const replayRes = await completeGoogleOAuthCallback(sql, MASTER_KEY, {
    code: 'fake_code',
    state,
    cookieNonce: start.nonce,
    redirectUri: REDIRECT_URI,
  });
  assert.equal(replayRes.ok, false);

  // Full successful connect + reconnect flow with mocked Google token + Drive /about
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'access-tok-1',
          refresh_token: 'refresh-tok-1',
          expires_in: 3600,
          scope: GOOGLE_DRIVE_SCOPE,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/drive/v3/about')) {
      return new Response(
        JSON.stringify({
          storageQuota: { limit: '16106127360', usage: '1073741824' },
          user: { emailAddress: 'owner@gmail.com', displayName: 'Owner' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('not mocked', { status: 404 });
  }) as typeof fetch;

  try {
    const start2 = await startGoogleOAuthFlow(sql, MASTER_KEY, {
      redirectUri: REDIRECT_URI,
      origin: 'https://meghjhanpi.example',
      label: 'Primary Drive',
    });
    assert.ok(!('error' in start2));
    const st2 = new URL(start2.url).searchParams.get('state') || '';

    const okRes = await completeGoogleOAuthCallback(sql, MASTER_KEY, {
      code: 'valid_code_1',
      state: st2,
      cookieNonce: start2.nonce,
      redirectUri: REDIRECT_URI,
    });
    assert.equal(okRes.ok, true);
    if (!okRes.ok) return;
    assert.equal(okRes.account.provider, 'google_drive');
    assert.equal(okRes.account.bucket, 'owner@gmail.com');
    assert.equal(okRes.account.status, 'connected');
    assert.equal(okRes.account.quotaBytes, 16106127360);
    assert.equal(okRes.account.usedBytesCache, 1073741824);
    assert.ok(!JSON.stringify(okRes.account).includes('refresh-tok-1'));
    assert.ok(!JSON.stringify(okRes.account).includes('access-tok-1'));

    const all = await listStorageAccounts(sql);
    assert.equal(all.length, 1);

    // Reconnect preserves account id
    const startReconnect = await startGoogleOAuthFlow(sql, MASTER_KEY, {
      redirectUri: REDIRECT_URI,
      origin: 'https://meghjhanpi.example',
      reconnectAccountId: okRes.account.id,
    });
    assert.ok(!('error' in startReconnect));
    const st3 = new URL(startReconnect.url).searchParams.get('state') || '';
    const reRes = await completeGoogleOAuthCallback(sql, MASTER_KEY, {
      code: 'valid_code_2',
      state: st3,
      cookieNonce: startReconnect.nonce,
      redirectUri: REDIRECT_URI,
    });
    assert.equal(reRes.ok, true);
    if (reRes.ok) assert.equal(reRes.account.id, okRes.account.id);

    // Verify hash helper output length (SHA-256 hex = 64 chars)
    assert.equal((await sha256Hex('nonce')).length, 64);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Google Drive provider performs real-contract test (write/read/delete), 308->200 chunk upload, Range read, and invalid_grant reconnect detection', async () => {
  const origFetch = globalThis.fetch;
  const files = new Map<string, Uint8Array>();
  let chunkCalls = 0;
  let lastRange: string | null = null;
  let failRefresh = false;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers);

    if (url.includes('oauth2.googleapis.com/token')) {
      if (failRefresh) {
        return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Token revoked' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ access_token: 'refreshed-tok', expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/upload/drive/v3/files') && method === 'POST') {
      return new Response('', {
        status: 200,
        headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=mock1' },
      });
    }

    if (url.includes('upload_id=mock1') && method === 'PUT') {
      chunkCalls += 1;
      const bodyBytes =
        init?.body instanceof Uint8Array
          ? init.body
          : new Uint8Array(await new Response(init?.body as BodyInit).arrayBuffer());
      const contentRange = headers.get('content-range') || '';
      const m = contentRange.match(/bytes\s+(\d+)-(\d+)\/(\d+)/i);
      const start = m ? Number(m[1]) : 0;
      const total = m ? Number(m[3]) : bodyBytes.byteLength;
      const existing = files.get('gd_file_1') || new Uint8Array(total);
      existing.set(bodyBytes, start);
      files.set('gd_file_1', existing);
      const end = start + bodyBytes.byteLength;
      if (end < total) {
        return new Response('', { status: 308, headers: { Range: `bytes=0-${end - 1}` } });
      }
      return new Response(
        JSON.stringify({ id: 'gd_file_1', name: 'test.bin', size: String(total), mimeType: 'application/octet-stream' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/drive/v3/files/gd_file_1?alt=media') && method === 'GET') {
      const data = files.get('gd_file_1');
      if (!data) return new Response('missing', { status: 404 });
      lastRange = headers.get('range');
      if (lastRange) {
        const rm = lastRange.match(/bytes=(\d+)-(\d+)/i);
        const s = rm ? Number(rm[1]) : 0;
        const e = rm ? Number(rm[2]) : data.byteLength - 1;
        return new Response(data.slice(s, e + 1) as BodyInit, {
          status: 206,
          headers: { 'Content-Range': `bytes ${s}-${e}/${data.byteLength}` },
        });
      }
      return new Response(data as BodyInit, { status: 200 });
    }

    if (url.includes('/drive/v3/files/gd_file_1') && method === 'DELETE') {
      files.delete('gd_file_1');
      return new Response(null, { status: 204 });
    }

    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    let refreshedCount = 0;
    const provider = createGoogleDriveProvider({
      id: 'gdv_1',
      clientId: 'cid.apps.googleusercontent.com',
      clientSecret: 'secret',
      refreshToken: 'rtok',
      onTokenRefreshed: async () => {
        refreshedCount += 1;
      },
    });

    // Real-contract healthcheck (write -> read -> verify -> delete)
    const health = await provider.test();
    assert.equal(health.ok, true);
    assert.deepEqual(health.steps, { write: true, read: true, delete: true });
    assert.equal(refreshedCount, 1);

    // Sequential 2-chunk resumable upload (308 -> 200)
    chunkCalls = 0;
    const chunkSize = GOOGLE_CHUNK_GRANULARITY;
    const full = new Uint8Array(chunkSize + 100);
    full.fill(42);
    const { sessionUrl } = await provider.startResumableUpload({
      name: 'two-chunks.bin',
      mimeType: 'application/octet-stream',
      totalSize: full.byteLength,
    });
    const part1 = await provider.uploadResumableChunk({
      sessionUrl,
      start: 0,
      totalSize: full.byteLength,
      chunkLength: chunkSize,
      body: full.slice(0, chunkSize),
    });
    assert.equal(part1.done, false);
    if (!part1.done) assert.equal(part1.nextByte, chunkSize);

    const part2 = await provider.uploadResumableChunk({
      sessionUrl,
      start: chunkSize,
      totalSize: full.byteLength,
      chunkLength: 100,
      body: full.slice(chunkSize),
    });
    assert.equal(part2.done, true);
    assert.equal(chunkCalls, 2);

    // Range read (206 Partial Content)
    const rangeRes = await provider.read('gd_file_1', 'bytes=10-19');
    assert.equal(rangeRes.status, 206);
    assert.equal(lastRange, 'bytes=10-19');
    assert.equal((await rangeRes.arrayBuffer()).byteLength, 10);

    // Revoked token triggers GoogleAuthError / needsReconnect
    failRefresh = true;
    const expiredProvider = createGoogleDriveProvider({
      id: 'gdv_2',
      clientId: 'cid.apps.googleusercontent.com',
      clientSecret: 'secret',
      refreshToken: 'revoked',
    });
    await assert.rejects(() => expiredProvider.getQuota(), (err) => isGoogleAuthError(err));

    const testFail = await expiredProvider.test();
    assert.equal(testFail.ok, false);
    assert.equal(testFail.needsReconnect, true);
  } finally {
    globalThis.fetch = origFetch;
  }

  // Ensure testGoogleDriveAccount returns 404 for unknown account
  const sql = createTestSql();
  await ensureSchema(sql);
  const missing = await testGoogleDriveAccount(sql, MASTER_KEY, 'does-not-exist');
  assert.ok('status' in missing && missing.status === 404);
});

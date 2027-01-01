import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  decryptCredentials,
  encryptCredentials,
  getMasterKeyStatus,
  validateStorageEndpointHost,
  type S3ProviderKind,
} from './credentialCrypto.ts';
import { computeMultipartPlan, DEFAULT_MULTIPART_PART_SIZE } from './b2Storage.ts';
import { PRIMARY_STORAGE_ID, createS3CompatibleProvider } from './storageProvider.ts';
import { createNodeSqliteAdapter } from './sqlAdapter.ts';
import {
  ensureSchema,
  getFileRecord,
  getStorageAccountById,
  insertFileRecord,
  listTransferJobs,
  listUploadSessions,
  upsertTransferJob,
  upsertUploadSession,
} from './vaultRepository.ts';
import {
  createEncryptedStorageAccount,
  isServiceError,
  listPublicStorageAccounts,
  removeStorageAccountSafe,
} from './storageAccountService.ts';

const MASTER_KEY = 'super-strong-test-master-key-2026-meghjhanpi!';

function createTestSql() {
  const raw = new DatabaseSync(':memory:');
  return createNodeSqliteAdapter(raw);
}

test('AES-256-GCM credential crypto round-trips, uses random IVs, and rejects tampering or wrong keys', async () => {
  assert.equal(getMasterKeyStatus('').configured, false);
  assert.equal(getMasterKeyStatus('').status, 'missing');
  assert.equal(getMasterKeyStatus('short').configured, false);
  assert.equal(getMasterKeyStatus('short').status, 'too_short');
  assert.equal(getMasterKeyStatus(MASTER_KEY).configured, true);

  const secret = { keyId: 'AKIAEXAMPLE123', applicationKey: 'secret-value-xyz' };
  const enc1 = await encryptCredentials(secret, MASTER_KEY);
  const enc2 = await encryptCredentials(secret, MASTER_KEY);
  assert.notEqual(enc1, enc2, 'Each encryption must use a fresh random 12-byte IV');
  assert.ok(enc1.startsWith('v1.'));
  assert.ok(!enc1.includes('AKIAEXAMPLE123'));
  assert.ok(!enc1.includes('secret-value-xyz'));

  const dec = await decryptCredentials(enc1, MASTER_KEY);
  assert.deepEqual(dec, secret);

  // Wrong key must fail
  await assert.rejects(() => decryptCredentials(enc1, 'completely-different-master-key-99999!'));

  // Tampered ciphertext must fail GCM auth tag verification
  const parts = enc1.split('.');
  const flippedChar = parts[2][0] === 'A' ? 'B' : 'A';
  const tampered = `${parts[0]}.${parts[1]}.${flippedChar}${parts[2].slice(1)}`;
  await assert.rejects(() => decryptCredentials(tampered, MASTER_KEY));
});

test('validateStorageEndpointHost enforces SSRF guards and detects provider regions', () => {
  // Valid providers
  const b2 = validateStorageEndpointHost('https://s3.us-west-004.backblazeb2.com/', 'backblaze_b2');
  assert.equal(b2.ok, true);
  if (b2.ok) {
    assert.equal(b2.value.host, 's3.us-west-004.backblazeb2.com');
    assert.equal(b2.value.region, 'us-west-004');
  }

  const r2 = validateStorageEndpointHost('abc123def.r2.cloudflarestorage.com', 'cloudflare_r2');
  assert.equal(r2.ok, true);
  if (r2.ok) assert.equal(r2.value.region, 'auto');

  const mega = validateStorageEndpointHost('s3.eu-central-1.s4.mega.io', 'mega_s4');
  assert.equal(mega.ok, true);
  if (mega.ok) assert.equal(mega.value.region, 'eu-central-1');

  const custom = validateStorageEndpointHost('storage.example.org', 'custom_s3', 'ap-southeast-1');
  assert.equal(custom.ok, true);
  if (custom.ok) {
    assert.equal(custom.value.host, 'storage.example.org');
    assert.equal(custom.value.region, 'ap-southeast-1');
  }

  // Blocked SSRF / unsafe inputs
  for (const bad of [
    'http://s3.us-west-004.backblazeb2.com',
    'localhost',
    'https://localhost:3000',
    '127.0.0.1',
    '169.254.169.254',
    '10.0.0.5',
    '192.168.1.10',
    '172.16.0.1',
    'user:pass@s3.example.com',
    'https://s3.example.com:8443',
    'internal.local',
    '[::1]',
  ]) {
    const res = validateStorageEndpointHost(bad, 'custom_s3');
    assert.equal(res.ok, false, `Expected "${bad}" to be rejected`);
  }
});

test('unified S3 adapter passes full interface contract (test, usage, 1KB/20MB/1GB plans, range, list, delete) for all 4 providers', async () => {
  const providers: Array<{ kind: S3ProviderKind; host: string; region: string }> = [
    { kind: 'backblaze_b2', host: 's3.us-west-004.backblazeb2.com', region: 'us-west-004' },
    { kind: 'cloudflare_r2', host: 'acct123.r2.cloudflarestorage.com', region: 'auto' },
    { kind: 'mega_s4', host: 's3.eu-central-1.s4.mega.io', region: 'eu-central-1' },
    { kind: 'custom_s3', host: 's3.example-cloud.com', region: 'us-east-1' },
  ];

  const origFetch = globalThis.fetch;
  const store = new Map<string, Uint8Array>();
  let lastRange: string | null = null;
  let lastSha256: string | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method || 'GET').toUpperCase();
    const hdrs = new Headers(init?.headers);
    const key = url.pathname;

    if (method === 'PUT' && url.searchParams.has('uploadId')) {
      lastSha256 = hdrs.get('x-amz-content-sha256');
      return new Response(null, { status: 200, headers: { ETag: '"part-etag-1"' } });
    }
    if (method === 'POST' && url.searchParams.has('uploads')) {
      return new Response(
        `<InitiateMultipartUploadResult><UploadId>up-${key.length}</UploadId></InitiateMultipartUploadResult>`,
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }
    if (method === 'POST' && url.searchParams.has('uploadId')) {
      return new Response('<CompleteMultipartUploadResult/>', { status: 200 });
    }
    if (method === 'DELETE' && url.searchParams.has('uploadId')) {
      return new Response(null, { status: 204 });
    }
    if (method === 'PUT') {
      const bodyBytes =
        init?.body instanceof Uint8Array
          ? new Uint8Array(init.body)
          : init?.body instanceof ReadableStream
          ? new Uint8Array(await new Response(init.body).arrayBuffer())
          : new Uint8Array();
      store.set(key, bodyBytes);
      return new Response(null, { status: 200, headers: { ETag: '"put-etag"' } });
    }
    if (method === 'GET' && url.searchParams.get('list-type') === '2') {
      return new Response(
        `<ListBucketResult>
          <IsTruncated>false</IsTruncated>
          <Contents><Key>vault/files/a.bin</Key><Size>1024</Size><ETag>"e1"</ETag></Contents>
          <Contents><Key>vault/files/b.bin</Key><Size>20971520</Size><ETag>"e2"</ETag></Contents>
        </ListBucketResult>`,
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }
    if (method === 'HEAD') {
      const data = store.get(key);
      if (!data) return new Response(null, { status: 404 });
      return new Response(null, { status: 200, headers: { 'Content-Length': String(data.byteLength) } });
    }
    if (method === 'GET') {
      const data = store.get(key);
      if (!data) return new Response(null, { status: 404 });
      lastRange = hdrs.get('range');
      if (lastRange === 'bytes=0-3') {
        return new Response(data.slice(0, 4), {
          status: 206,
          headers: { 'Content-Range': `bytes 0-3/${data.byteLength}` },
        });
      }
      return new Response(data as BodyInit, { status: 200 });
    }
    if (method === 'DELETE') {
      store.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response('Unhandled', { status: 500 });
  }) as typeof fetch;

  try {
    for (const p of providers) {
      store.clear();
      const adapter = createS3CompatibleProvider({
        id: `test-${p.kind}`,
        provider: p.kind,
        host: p.host,
        region: p.region,
        bucket: 'demo-bucket',
        keyId: 'kid',
        applicationKey: 'ksec',
        pathPrefix: 'vault',
      });

      // Real write -> read -> verify -> delete health check
      const health = await adapter.test();
      assert.equal(health.ok, true, `${p.kind} health test failed: ${health.error}`);
      assert.deepEqual(health.steps, { write: true, read: true, delete: true });
      assert.equal(store.size, 0, 'Health check must delete its temporary object');

      // List + prefix stripping + usage
      const listed = await adapter.list('files/');
      assert.equal(listed.objects.length, 2);
      assert.equal(listed.objects[0].key, 'files/a.bin');
      const usage = await adapter.usage(1);
      assert.equal(usage.usedBytes, 1024 + 20971520);
      assert.equal(usage.objectCount, 2);

      // Simulate 1 KB, 20 MB, and 1 GB multipart plans + upload/range/delete lifecycle
      for (const sizeBytes of [1024, 20 * 1024 * 1024, 1024 * 1024 * 1024]) {
        const plan = computeMultipartPlan(sizeBytes);
        assert.ok(plan.partSize >= DEFAULT_MULTIPART_PART_SIZE);
        assert.ok(plan.totalParts >= 1);

        const started = await adapter.startUpload(`files/${sizeBytes}.bin`, 'application/octet-stream');
        assert.ok(started.uploadId);
        const part = await adapter.uploadPart(
          `files/${sizeBytes}.bin`,
          started.uploadId,
          1,
          new Uint8Array(64),
          64
        );
        assert.equal(lastSha256, 'UNSIGNED-PAYLOAD');
        assert.equal(part.partNumber, 1);
        await adapter.completeUpload(`files/${sizeBytes}.bin`, started.uploadId, [part]);
        await adapter.abortUpload(`files/${sizeBytes}.bin`, started.uploadId);
      }

      // Single put + read + Range + head + delete
      await adapter.putObjectStream('files/range.bin', new Uint8Array([10, 20, 30, 40, 50]), 'application/octet-stream', 5);
      const head = await adapter.head('files/range.bin');
      assert.equal(head.exists, true);
      assert.equal(head.size, 5);
      const ranged = await adapter.read('files/range.bin', 'bytes=0-3');
      assert.equal(ranged.status, 206);
      assert.deepEqual(new Uint8Array(await ranged.arrayBuffer()), new Uint8Array([10, 20, 30, 40]));
      assert.equal(lastRange, 'bytes=0-3');
      await adapter.delete('files/range.bin');
      assert.equal((await adapter.head('files/range.bin')).exists, false);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('storageAccountService enforces master key, never leaks secrets, assigns legacy files without moving, and unlinks safely', async () => {
  const sql = createTestSql();
  await ensureSchema(sql);

  // Seed legacy file with NO storage_id
  await insertFileRecord(sql, {
    id: 'legacy-1',
    ownerId: 'owner',
    name: 'old.pdf',
    originalName: 'old.pdf',
    storagePath: 'files/legacy-1.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 4096,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  // Missing master key blocks creating encrypted account
  const missingRes = await createEncryptedStorageAccount(sql, undefined, {
    name: 'B2 #2',
    provider: 'backblaze_b2',
    endpointHost: 's3.us-west-004.backblazeb2.com',
    bucket: 'second-bucket',
    keyId: 'kid',
    applicationKey: 'ksec',
    runTest: false,
  });
  assert.equal(isServiceError(missingRes), true);

  // Listing auto-seeds primary B2 and assigns legacy-1 WITHOUT changing its storagePath
  const listed = await listPublicStorageAccounts(
    sql,
    {
      host: 's3.us-west-004.backblazeb2.com',
      region: 'us-west-004',
      bucket: 'primary-bucket',
      keyId: 'pk',
      applicationKey: 'ps',
    },
    MASTER_KEY,
    10 * 1024 * 1024 * 1024
  );
  assert.equal(listed.masterKeyConfigured, true);
  assert.equal(listed.assignedLegacyFiles, 1);
  assert.equal(listed.accounts.length, 1);
  assert.equal(listed.accounts[0].id, PRIMARY_STORAGE_ID);
  assert.equal(listed.accounts[0].fileCount, 1);

  const legacyAfter = await getFileRecord(sql, 'legacy-1');
  assert.equal(legacyAfter?.storageId, PRIMARY_STORAGE_ID);
  assert.equal(legacyAfter?.storagePath, 'files/legacy-1.pdf');

  // Create encrypted user account (skip live fetch test here)
  const created = await createEncryptedStorageAccount(sql, MASTER_KEY, {
    name: 'My R2 Backup',
    provider: 'cloudflare_r2',
    endpointHost: 'acct999.r2.cloudflarestorage.com',
    bucket: 'backup-r2',
    keyId: 'secret-key-id-never-leak',
    applicationKey: 'secret-app-key-never-leak',
    quotaBytes: 10 * 1024 * 1024 * 1024,
    runTest: false,
  });
  assert.equal(isServiceError(created), false);
  if (isServiceError(created)) return;

  assert.equal(created.account.status, 'untested', 'Must not show connected until real test passes');
  const rawPublic = JSON.stringify(created.account);
  assert.ok(!rawPublic.includes('secret-key-id-never-leak'));
  assert.ok(!rawPublic.includes('secret-app-key-never-leak'));
  assert.ok(!rawPublic.includes('credentialsEnc'));

  const storedRow = await getStorageAccountById(sql, created.account.id);
  assert.ok(storedRow?.credentialsEnc?.startsWith('v1.'));
  assert.equal(storedRow?.hasCredentials, true);

  // Assign a file to the new account and confirm safe unlink-only removal
  await insertFileRecord(sql, {
    id: 'r2-file-1',
    ownerId: 'owner',
    name: 'archive.zip',
    originalName: 'archive.zip',
    storagePath: 'files/r2-file-1.zip',
    mimeType: 'application/zip',
    extension: 'zip',
    category: 'archive',
    size: 8192,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    storageId: created.account.id,
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
  });

  // Cannot remove primary account
  const primaryDel = await removeStorageAccountSafe(sql, PRIMARY_STORAGE_ID, true);
  assert.equal(isServiceError(primaryDel), true);

  // Cannot remove non-empty account without explicit confirmation
  const needConfirm = await removeStorageAccountSafe(sql, created.account.id, false);
  assert.equal(isServiceError(needConfirm), true);
  if (isServiceError(needConfirm)) {
    assert.equal(needConfirm.status, 409);
    assert.equal(needConfirm.requiresConfirmation, true);
    assert.equal(needConfirm.fileCount, 1);
  }

  // Confirmed unlink removes account row and unlinks file WITHOUT deleting the file record
  const unlinked = await removeStorageAccountSafe(sql, created.account.id, true);
  assert.equal(isServiceError(unlinked), false);
  if (!isServiceError(unlinked)) assert.equal(unlinked.unlinkedFiles, 1);
  assert.equal(await getStorageAccountById(sql, created.account.id), null);
  const stillThere = await getFileRecord(sql, 'r2-file-1');
  assert.ok(stillThere);
  assert.equal(stillThere?.storageId, undefined);

  // upload_sessions & transfer_jobs persistence check
  await upsertUploadSession(sql, {
    id: 'us-1',
    storageId: PRIMARY_STORAGE_ID,
    storagePath: 'files/big.mp4',
    uploadId: 'up-1',
    fileName: 'big.mp4',
    mimeType: 'video/mp4',
    totalSize: 50 * 1024 * 1024,
    partSize: 16 * 1024 * 1024,
    totalParts: 4,
    partsJson: '[]',
    folderId: '',
    status: 'active',
    errorMessage: null,
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
  });
  assert.equal((await listUploadSessions(sql)).length, 1);

  await upsertTransferJob(sql, {
    id: 'tj-1',
    kind: 'copy',
    fileId: 'legacy-1',
    sourceStorageId: PRIMARY_STORAGE_ID,
    targetStorageId: 'acct-other',
    sourcePath: 'files/legacy-1.pdf',
    targetPath: 'files/legacy-1.pdf',
    targetUploadId: null,
    totalSize: 4096,
    partSize: 16 * 1024 * 1024,
    transferredBytes: 0,
    nextPartNumber: 1,
    partsJson: '[]',
    status: 'pending',
    errorMessage: null,
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
  });
  assert.equal((await listTransferJobs(sql)).length, 1);
});

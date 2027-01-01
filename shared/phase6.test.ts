import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createNodeSqliteAdapter } from './sqlAdapter';
import {
  DEFAULT_ROUTING_CONFIG,
  sanitizeRoutingConfig,
  selectUploadDestination,
} from './storageRouting';
import {
  cancelTransferJob,
  createTransferJob,
  stepTransferJob,
} from './transferJobService';
import { importOrphanObjects, scanStorageAccount } from './storageScanService';
import { encryptCredentials, type EncryptedS3Credentials } from './credentialCrypto';
import type { PublicStorageAccount, StoredFileItem, StoredStorageAccount } from './vaultCore';
import {
  ensureSchema,
  getFileRecord,
  insertFileRecord,
  listAllFileRecords,
  upsertStorageAccount,
} from './vaultRepository';

const MASTER_KEY = 'test-master-key-phase6-very-secret-12345';
const PRIMARY_B2 = {
  keyId: 'primary-key-id',
  applicationKey: 'primary-app-key',
  bucket: 'primary-bucket',
  host: 's3.us-west-004.backblazeb2.com',
  region: 'us-west-004',
};

function makePublicAccount(overrides: Partial<PublicStorageAccount>): PublicStorageAccount {
  const now = new Date().toISOString();
  return {
    id: overrides.id || 'acct_1',
    name: overrides.name || 'Account 1',
    provider: overrides.provider || 'backblaze_b2',
    source: overrides.source || 'user',
    endpointHost: overrides.endpointHost || 's3.us-west-004.backblazeb2.com',
    region: overrides.region || 'us-west-004',
    bucket: overrides.bucket || 'bucket-1',
    pathPrefix: '',
    quotaBytes: overrides.quotaBytes ?? 10 * 1024 * 1024 * 1024,
    enabled: overrides.enabled ?? true,
    status: overrides.status ?? 'connected',
    lastError: null,
    lastTestedAt: now,
    usedBytesCache: overrides.usedBytesCache ?? 0,
    hasCredentials: true,
    fileCount: overrides.fileCount ?? 0,
    usedBytesByFiles: overrides.usedBytesByFiles ?? 0,
    createdAt: now,
    updatedAt: now,
  };
}

async function createTestSql() {
  const raw = new DatabaseSync(':memory:');
  const sql = createNodeSqliteAdapter(raw);
  await ensureSchema(sql);
  const now = new Date().toISOString();
  const primary: StoredStorageAccount = {
    id: 'acct_primary_b2',
    name: 'Primary B2',
    provider: 'backblaze_b2',
    source: 'env_primary',
    endpointHost: PRIMARY_B2.host,
    region: PRIMARY_B2.region,
    bucket: PRIMARY_B2.bucket,
    pathPrefix: '',
    quotaBytes: 10 * 1024 * 1024 * 1024,
    enabled: true,
    status: 'connected',
    lastError: null,
    lastTestedAt: now,
    usedBytesCache: 0,
    credentialsEnc: null,
    hasCredentials: false,
    createdAt: now,
    updatedAt: now,
  };
  const r2Enc = await encryptCredentials<EncryptedS3Credentials>(
    { keyId: 'r2-key', applicationKey: 'r2-secret' },
    MASTER_KEY
  );
  const secondary: StoredStorageAccount = {
    id: 'acct_r2_2',
    name: 'Cloudflare R2',
    provider: 'cloudflare_r2',
    source: 'user',
    endpointHost: 'abc123.r2.cloudflarestorage.com',
    region: 'auto',
    bucket: 'r2-bucket',
    pathPrefix: '',
    quotaBytes: 10 * 1024 * 1024 * 1024,
    enabled: true,
    status: 'connected',
    lastError: null,
    lastTestedAt: now,
    usedBytesCache: 0,
    credentialsEnc: r2Enc,
    hasCredentials: true,
    createdAt: now,
    updatedAt: now,
  };
  await upsertStorageAccount(sql, primary);
  await upsertStorageAccount(sql, secondary);
  return { raw, sql };
}

test('sanitizeRoutingConfig enforces enums and drops invalid rules', () => {
  const cfg = sanitizeRoutingConfig({
    mode: 'bogus',
    autoStrategy: 'priority_order',
    priorityOrder: ['acct_a', 'acct_a', '../bad', 'acct_b'],
    rules: [
      { id: 'r1', label: 'Videos', category: 'video', minSizeBytes: 500, maxSizeBytes: 100, targetStorageId: 'acct_b' },
      { id: 'r2', category: 'image', targetStorageId: 'bad/id' },
    ],
    folderBackups: [
      { id: 'b1', folderId: 'fld_1', targetStorageId: 'acct_b', enabled: true },
    ],
  });
  assert.equal(cfg.mode, 'auto');
  assert.equal(cfg.autoStrategy, 'priority_order');
  assert.deepEqual(cfg.priorityOrder, ['acct_a', 'acct_b']);
  assert.equal(cfg.rules.length, 1);
  assert.equal(cfg.rules[0].maxSizeBytes, 0);
  assert.equal(cfg.folderBackups.length, 1);
});

test('selectUploadDestination skips paused, unhealthy, and full accounts', () => {
  const accounts = [
    makePublicAccount({ id: 'acct_paused', name: 'Paused', enabled: false, status: 'paused' }),
    makePublicAccount({ id: 'acct_err', name: 'Broken', enabled: true, status: 'error' }),
    makePublicAccount({
      id: 'acct_full',
      name: 'Almost Full',
      quotaBytes: 1000,
      usedBytesByFiles: 950,
      status: 'connected',
    }),
    makePublicAccount({
      id: 'acct_ok_small',
      name: 'Small Free',
      quotaBytes: 1000,
      usedBytesByFiles: 700,
      status: 'connected',
    }),
    makePublicAccount({
      id: 'acct_ok_big',
      name: 'Big Free',
      quotaBytes: 5000,
      usedBytesByFiles: 100,
      status: 'connected',
    }),
  ];

  const res = selectUploadDestination({
    config: DEFAULT_ROUTING_CONFIG,
    accounts,
    file: { category: 'document', size: 200 },
  });
  assert.equal(res.selectedAccount?.id, 'acct_ok_big');
  assert.equal(res.matchedBy, 'most_free');
  assert.equal(res.skippedAccounts.length, 3);
});

test('selectUploadDestination respects type/size/folder rules and priority order and backup targets', () => {
  const accounts = [
    makePublicAccount({ id: 'acct_b2', name: 'B2', quotaBytes: 10_000, usedBytesByFiles: 100 }),
    makePublicAccount({ id: 'acct_r2', name: 'R2', quotaBytes: 10_000, usedBytesByFiles: 2000 }),
  ];

  const byRule = selectUploadDestination({
    config: {
      mode: 'auto',
      manualStorageId: '',
      autoStrategy: 'priority_order',
      priorityOrder: ['acct_b2', 'acct_r2'],
      rules: [
        {
          id: 'r_vid',
          label: 'বড় ভিডিও',
          enabled: true,
          category: 'video',
          folderId: 'fld_movies',
          minSizeBytes: 500,
          maxSizeBytes: 0,
          targetStorageId: 'acct_r2',
        },
      ],
      folderBackups: [
        { id: 'b1', folderId: 'fld_movies', targetStorageId: 'acct_b2', enabled: true },
        { id: 'b2', folderId: 'fld_movies', targetStorageId: 'acct_r2', enabled: true }, // same as primary -> excluded
      ],
    },
    accounts,
    file: { category: 'video', size: 800, folderId: 'fld_movies' },
  });

  assert.equal(byRule.selectedAccount?.id, 'acct_r2');
  assert.equal(byRule.matchedBy, 'rule');
  assert.deepEqual(byRule.backupTargetIds, ['acct_b2']);

  const byPriority = selectUploadDestination({
    config: {
      mode: 'auto',
      manualStorageId: '',
      autoStrategy: 'priority_order',
      priorityOrder: ['acct_r2', 'acct_b2'],
      rules: [],
      folderBackups: [],
    },
    accounts,
    file: { category: 'document', size: 100 },
  });
  assert.equal(byPriority.selectedAccount?.id, 'acct_r2');
  assert.equal(byPriority.matchedBy, 'priority_order');
});

test('transfer job copies file safely without deleting source and verifies target size', async () => {
  const { raw, sql } = await createTestSql();
  const content = new TextEncoder().encode('hello-phase6-transfer-payload');
  const sourceFile: StoredFileItem = {
    id: 'fil_src1',
    ownerId: 'owner',
    name: 'memo.txt',
    originalName: 'memo.txt',
    storagePath: 'files/memo.txt',
    storageId: 'acct_primary_b2',
    mimeType: 'text/plain',
    extension: 'txt',
    category: 'document',
    size: content.byteLength,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await insertFileRecord(sql, sourceFile);

  const calls: Array<{ method: string; url: string }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ method, url });

    if (method === 'GET' && url.includes('backblazeb2.com')) {
      return new Response(content, { status: 206, headers: { 'Content-Length': String(content.byteLength) } });
    }
    if (method === 'PUT' && url.includes('r2.cloudflarestorage.com')) {
      return new Response(null, { status: 200, headers: { ETag: '"etag1"' } });
    }
    if (method === 'HEAD' && url.includes('r2.cloudflarestorage.com')) {
      return new Response(null, { status: 200, headers: { 'Content-Length': String(content.byteLength) } });
    }
    return new Response(null, { status: 404 });
  };

  try {
    const created = await createTransferJob(sql, {
      kind: 'copy',
      fileId: sourceFile.id,
      targetStorageId: 'acct_r2_2',
    });
    assert.ok('job' in created);

    const stepRes = await stepTransferJob(sql, PRIMARY_B2, MASTER_KEY, created.job.id);
    assert.ok('done' in stepRes);
    assert.equal(stepRes.done, true);
    assert.equal(stepRes.verifiedSize, content.byteLength);
    assert.ok(stepRes.copiedFile);
    assert.equal(stepRes.copiedFile.storageId, 'acct_r2_2');
    assert.equal(calls.some((c) => c.method === 'DELETE'), false);
  } finally {
    globalThis.fetch = origFetch;
    raw.close();
  }
});

test('transfer job move deletes source ONLY after verified size match, blocks delete on mismatch', async () => {
  const { raw, sql } = await createTestSql();
  const payload = new TextEncoder().encode('phase6-move-verification-test');
  const file: StoredFileItem = {
    id: 'fil_mv1',
    ownerId: 'owner',
    name: 'doc.txt',
    originalName: 'doc.txt',
    storagePath: 'files/doc.txt',
    storageId: 'acct_primary_b2',
    mimeType: 'text/plain',
    extension: 'txt',
    category: 'document',
    size: payload.byteLength,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await insertFileRecord(sql, file);

  let reportedHeadSize = payload.byteLength + 1; // force mismatch first!
  let sourceDeleted = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    if (method === 'GET' && url.includes('backblazeb2.com')) {
      return new Response(payload, { status: 206 });
    }
    if (method === 'PUT' && url.includes('r2.cloudflarestorage.com')) {
      return new Response(null, { status: 200, headers: { ETag: '"etag"' } });
    }
    if (method === 'HEAD' && url.includes('r2.cloudflarestorage.com')) {
      return new Response(null, { status: 200, headers: { 'Content-Length': String(reportedHeadSize) } });
    }
    if (method === 'DELETE' && url.includes('backblazeb2.com')) {
      sourceDeleted = true;
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  try {
    // 1) Mismatch -> must NOT delete source or change DB pointer
    const job1 = await createTransferJob(sql, { kind: 'move', fileId: file.id, targetStorageId: 'acct_r2_2' });
    assert.ok('job' in job1);
    const mismatchRes = await stepTransferJob(sql, PRIMARY_B2, MASTER_KEY, job1.job.id);
    assert.ok('status' in mismatchRes && mismatchRes.status === 409);
    assert.equal(sourceDeleted, false);
    assert.equal((await getFileRecord(sql, file.id))?.storageId, 'acct_primary_b2');

    // 2) Matching size -> updates pointer and deletes source
    reportedHeadSize = payload.byteLength;
    const job2 = await createTransferJob(sql, { kind: 'move', fileId: file.id, targetStorageId: 'acct_r2_2' });
    assert.ok('job' in job2);
    const okRes = await stepTransferJob(sql, PRIMARY_B2, MASTER_KEY, job2.job.id);
    assert.ok('done' in okRes && okRes.done);
    assert.equal(sourceDeleted, true);
    assert.equal((await getFileRecord(sql, file.id))?.storageId, 'acct_r2_2');

    // 3) Cancel leaves job cancelled
    const job3 = await createTransferJob(sql, { kind: 'copy', fileId: file.id, targetStorageId: 'acct_primary_b2' });
    assert.ok('job' in job3);
    const cancelled = await cancelTransferJob(sql, PRIMARY_B2, MASTER_KEY, job3.job.id);
    assert.ok('job' in cancelled && cancelled.job.status === 'cancelled');
  } finally {
    globalThis.fetch = origFetch;
    raw.close();
  }
});

test('storage scan finds orphans, detects missing DB records, and imports orphans idempotently', async () => {
  const { raw, sql } = await createTestSql();
  const now = new Date().toISOString();
  await insertFileRecord(sql, {
    id: 'fil_known',
    ownerId: 'owner',
    name: 'known.jpg',
    originalName: 'known.jpg',
    storagePath: 'files/known.jpg',
    storageId: 'acct_primary_b2',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 1234,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
  });
  await insertFileRecord(sql, {
    id: 'fil_gone',
    ownerId: 'owner',
    name: 'gone.pdf',
    originalName: 'gone.pdf',
    storagePath: 'files/gone.pdf',
    storageId: 'acct_primary_b2',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 4321,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      `<?xml version="1.0" encoding="UTF-8"?>
      <ListBucketResult>
        <IsTruncated>false</IsTruncated>
        <Contents><Key>files/known.jpg</Key><Size>1234</Size><LastModified>${now}</LastModified></Contents>
        <Contents><Key>files/orphan-video.mp4</Key><Size>9999</Size><LastModified>${now}</LastModified></Contents>
        <Contents><Key>_meghjhanpi/vault-db.json</Key><Size>555</Size><LastModified>${now}</LastModified></Contents>
      </ListBucketResult>`,
      { status: 200, headers: { 'Content-Type': 'application/xml' } }
    );

  try {
    const scan = await scanStorageAccount(sql, PRIMARY_B2, MASTER_KEY, 'acct_primary_b2');
    assert.ok('orphans' in scan);
    assert.equal(scan.orphans.length, 1);
    assert.equal(scan.orphans[0].storagePath, 'files/orphan-video.mp4');
    assert.equal(scan.orphans[0].category, 'video');
    assert.equal(scan.missingFromStorage.length, 1);
    assert.equal(scan.missingFromStorage[0].id, 'fil_gone');

    const imp1 = await importOrphanObjects(sql, 'acct_primary_b2', [
      { storagePath: 'files/orphan-video.mp4', name: 'orphan-video.mp4', size: 9999 },
      { storagePath: '../etc/passwd', name: 'evil.txt', size: 10 },
    ]);
    assert.ok('imported' in imp1);
    assert.equal(imp1.imported.length, 1);
    assert.equal(imp1.skipped, 1);

    // Re-importing same path is skipped (idempotent)
    const imp2 = await importOrphanObjects(sql, 'acct_primary_b2', [
      { storagePath: 'files/orphan-video.mp4', name: 'orphan-video.mp4', size: 9999 },
    ]);
    assert.ok('imported' in imp2);
    assert.equal(imp2.imported.length, 0);
    assert.equal(imp2.skipped, 1);

    const all = await listAllFileRecords(sql, 'acct_primary_b2');
    assert.equal(all.length, 3);
  } finally {
    globalThis.fetch = origFetch;
    raw.close();
  }
});

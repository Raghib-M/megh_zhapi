import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  RESUME_TTL_MS,
  computeRetryBackoffMs,
  formatEtaBn,
  isRetryableUploadError,
  parsePendingResumeEntries,
} from './uploadResilience.ts';
import { MAX_UPLOAD_SIZE_BYTES, validateUploadFile } from './fileHelpers.ts';
import {
  computeMultipartPlan,
  DEFAULT_MULTIPART_PART_SIZE,
  MAX_MULTIPART_PART_SIZE,
} from '../../shared/b2Storage.ts';
import { createNodeSqliteAdapter } from '../../shared/sqlAdapter.ts';
import {
  ensureSchema,
  listUploadSessions,
  updateUploadSessionStatusByUploadId,
  upsertUploadSession,
} from '../../shared/vaultRepository.ts';

test('formatEtaBn renders Bengali seconds, minutes, hours, and fallback cleanly', () => {
  assert.equal(formatEtaBn(null), 'গতি পরিমাপ হচ্ছে…');
  assert.equal(formatEtaBn(0), 'গতি পরিমাপ হচ্ছে…');
  assert.equal(formatEtaBn(-5), 'গতি পরিমাপ হচ্ছে…');
  assert.equal(formatEtaBn(Number.NaN), 'গতি পরিমাপ হচ্ছে…');
  assert.equal(formatEtaBn(12), 'আনুমানিক বাকি ১২ সেকেন্ড');
  assert.equal(formatEtaBn(60), 'আনুমানিক বাকি ১ মিনিট');
  assert.equal(formatEtaBn(125), 'আনুমানিক বাকি ২ মিনিট ৫ সেকেন্ড');
  assert.equal(formatEtaBn(3600), 'আনুমানিক বাকি ১ ঘণ্টা');
  assert.equal(formatEtaBn(5400), 'আনুমানিক বাকি ১ ঘণ্টা ৩০ মিনিট');
});

test('computeRetryBackoffMs grows exponentially and respects maxMs cap', () => {
  assert.equal(computeRetryBackoffMs(1, 600, 5000), 600);
  assert.equal(computeRetryBackoffMs(2, 600, 5000), 1200);
  assert.equal(computeRetryBackoffMs(3, 600, 5000), 2400);
  assert.equal(computeRetryBackoffMs(4, 600, 5000), 4800);
  assert.equal(computeRetryBackoffMs(5, 600, 5000), 5000);
  assert.equal(computeRetryBackoffMs(0, 600, 5000), 600);
});

test('isRetryableUploadError skips user pause, cancel, and auth errors only', () => {
  const paused = Object.assign(new Error('paused'), { code: 'upload/paused' });
  const canceled = Object.assign(new Error('canceled'), { code: 'upload/canceled' });
  const unauth = Object.assign(new Error('expired'), { name: 'UnauthorizedError' });
  const netErr = new Error('network timeout');

  assert.equal(isRetryableUploadError(paused), false);
  assert.equal(isRetryableUploadError(canceled), false);
  assert.equal(isRetryableUploadError(unauth), false);
  assert.equal(isRetryableUploadError(netErr), true);
  assert.equal(isRetryableUploadError(null), true);
});

test('parsePendingResumeEntries filters expired/malformed records and sorts newest first', () => {
  const now = 1_750_000_000_000;
  const freshNew = {
    fileId: 'fil_2',
    uploadId: 'upl_new',
    storagePath: 'files/video-new.mp4',
    partSize: 16 * 1024 * 1024,
    totalParts: 4,
    name: 'video-new.mp4',
    size: 60 * 1024 * 1024,
    lastModified: now - 1000,
    folderId: 'fld_1',
    updatedAt: now - 5_000,
  };
  const freshOld = {
    fileId: 'fil_1',
    uploadId: 'upl_old',
    storagePath: 'files/archive.zip',
    partSize: 16 * 1024 * 1024,
    totalParts: 2,
    name: 'archive.zip',
    size: 30 * 1024 * 1024,
    lastModified: now - 2000,
    folderId: '',
    updatedAt: now - 50_000,
  };
  const expired = {
    ...freshOld,
    uploadId: 'upl_expired',
    updatedAt: now - RESUME_TTL_MS - 1,
  };

  const raw = JSON.stringify({
    k_old: freshOld,
    k_new: freshNew,
    k_exp: expired,
    k_bad: { name: 'missing-upload-id.bin' },
  });

  const parsed = parsePendingResumeEntries(raw, now);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].resumeKey, 'k_new');
  assert.equal(parsed[0].folderId, 'fld_1');
  assert.equal(parsed[1].resumeKey, 'k_old');
  assert.deepEqual(parsePendingResumeEntries('not-json{', now), []);
  assert.deepEqual(parsePendingResumeEntries(null, now), []);
});

test('validateUploadFile removes 90/500 MB caps while still rejecting empty files', () => {
  assert.equal(MAX_UPLOAD_SIZE_BYTES, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(validateUploadFile({ name: 'empty.bin', size: 0 }), {
    valid: false,
    reasonBn: 'খালি ফাইল আপলোড করা যাবে না।',
  });
  assert.equal(validateUploadFile({ name: '100mb.iso', size: 100 * 1024 * 1024 }).valid, true);
  assert.equal(validateUploadFile({ name: '1gb.mp4', size: 1024 * 1024 * 1024 }).valid, true);
  assert.equal(validateUploadFile({ name: '5gb.tar', size: 5 * 1024 * 1024 * 1024 }).valid, true);
});

test('computeMultipartPlan uses 16 MiB parts and caps chunk size at 90 MiB and parts at 10,000', () => {
  const mb50 = computeMultipartPlan(50 * 1024 * 1024);
  assert.equal(mb50.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(mb50.totalParts, 4);

  const gb1 = computeMultipartPlan(1024 * 1024 * 1024);
  assert.equal(gb1.partSize, DEFAULT_MULTIPART_PART_SIZE);
  assert.equal(gb1.totalParts, 64);

  const gb250 = computeMultipartPlan(250 * 1024 * 1024 * 1024);
  assert.ok(gb250.partSize > DEFAULT_MULTIPART_PART_SIZE);
  assert.ok(gb250.partSize <= MAX_MULTIPART_PART_SIZE);
  assert.ok(gb250.totalParts <= 10_000);
});

test('updateUploadSessionStatusByUploadId persists session lifecycle transitions in SQLite', async () => {
  const sql = createNodeSqliteAdapter(new DatabaseSync(':memory:'));
  await ensureSchema(sql);

  const now = new Date().toISOString();
  await upsertUploadSession(sql, {
    id: 'ses_test_1',
    storageId: 'primary-b2',
    storagePath: 'files/large-1gb.mp4',
    uploadId: 'b2_upload_abc',
    fileName: 'large-1gb.mp4',
    mimeType: 'video/mp4',
    totalSize: 1024 * 1024 * 1024,
    partSize: 16 * 1024 * 1024,
    totalParts: 64,
    partsJson: '[]',
    folderId: 'fld_movies',
    status: 'active',
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  });

  const pausedOk = await updateUploadSessionStatusByUploadId(sql, 'b2_upload_abc', 'paused');
  assert.equal(pausedOk, true);

  let sessions = await listUploadSessions(sql);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].status, 'paused');
  assert.equal(sessions[0].folderId, 'fld_movies');

  const doneOk = await updateUploadSessionStatusByUploadId(sql, 'b2_upload_abc', 'completed');
  assert.equal(doneOk, true);

  sessions = await listUploadSessions(sql);
  assert.equal(sessions[0].status, 'completed');

  const missingOk = await updateUploadSessionStatusByUploadId(sql, 'nonexistent_id', 'aborted');
  assert.equal(missingOk, false);
});

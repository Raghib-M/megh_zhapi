/**
 * Phase 6: Resumable cross-account transfer jobs (copy / move / backup).
 *
 * Cloudflare Free plan guarantees:
 *   - Strictly ONE chunk transferred per HTTP request (`stepTransferJob`).
 *   - Chunk bytes are read via HTTP Range and streamed directly to the target provider.
 *   - Default chunk size: 16 MiB (exact multiple of 256 KiB for Google Drive, capped <= 80 MiB).
 *   - For `move`: target byte size is verified via provider metadata/HEAD BEFORE updating
 *     the database pointer and deleting the source object.
 *   - Cancelling or failing NEVER deletes the source object.
 */

import type { B2Config, B2MultipartPart } from './b2Storage';
import { computeGoogleChunkSize } from './googleDriveProvider';
import { readGoogleDriveFile, resolveGoogleDriveProvider } from './googleDriveService';
import type { SqlDatabase } from './sqlAdapter';
import {
  isServiceError,
  resolveStorageProvider,
  type StorageServiceError,
} from './storageAccountService';
import { PRIMARY_STORAGE_ID } from './storageProvider';
import {
  B2_FILES_PREFIX,
  generateId,
  safeFileName,
  type StoredFileItem,
  type StoredTransferJob,
} from './vaultCore';
import {
  getFileRecord,
  getStorageAccountById,
  getTransferJobById,
  insertFileRecord,
  listTransferJobs,
  updateFileStorageLocation,
  upsertTransferJob,
} from './vaultRepository';

const DEFAULT_TRANSFER_PART_SIZE = 16 * 1024 * 1024; // 16 MiB (also 64 × 256 KiB)
const MAX_TRANSFER_PART_SIZE = 80 * 1024 * 1024; // 80 MiB (safe under 100 MB Worker body limit)
const MAX_PARTS = 10_000;

function computeTransferPartSize(totalSize: number): number {
  const safeTotal = Math.max(0, Math.floor(totalSize || 0));
  if (safeTotal <= DEFAULT_TRANSFER_PART_SIZE) {
    return computeGoogleChunkSize(DEFAULT_TRANSFER_PART_SIZE);
  }
  const minForParts = Math.ceil(safeTotal / MAX_PARTS);
  const preferred = Math.max(DEFAULT_TRANSFER_PART_SIZE, minForParts);
  return computeGoogleChunkSize(Math.min(MAX_TRANSFER_PART_SIZE, preferred));
}

function parseParts(raw: string): B2MultipartPart[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.partNumber === 'number' && typeof p.etag === 'string')
      .map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) }));
  } catch {
    return [];
  }
}

export async function listPublicTransferJobs(sql: SqlDatabase): Promise<StoredTransferJob[]> {
  return listTransferJobs(sql);
}

export async function createTransferJob(
  sql: SqlDatabase,
  input: {
    kind: 'copy' | 'move' | 'backup';
    fileId: string;
    targetStorageId: string;
  }
): Promise<{ job: StoredTransferJob } | StorageServiceError> {
  const kind = input.kind === 'move' || input.kind === 'backup' ? input.kind : 'copy';
  const file = await getFileRecord(sql, input.fileId);
  if (!file) {
    return { status: 404, error: 'ফাইলটি পাওয়া যায়নি।' };
  }
  if (file.trashed) {
    return { status: 400, error: 'ট্র্যাশে থাকা ফাইল স্থানান্তর করা যাবে না।' };
  }

  const sourceStorageId = file.storageId && file.storageId.trim() ? file.storageId.trim() : PRIMARY_STORAGE_ID;
  const targetStorageId = input.targetStorageId.trim();
  if (!targetStorageId) {
    return { status: 400, error: 'গন্তব্য স্টোরেজ অ্যাকাউন্ট নির্বাচন করুন।' };
  }
  if (sourceStorageId === targetStorageId) {
    return { status: 400, error: 'উৎস এবং গন্তব্য স্টোরেজ একই হতে পারবে না।' };
  }

  const targetAccount = await getStorageAccountById(sql, targetStorageId);
  if (!targetAccount) {
    return { status: 404, error: 'গন্তব্য স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }
  if (!targetAccount.enabled) {
    return { status: 400, error: 'গন্তব্য স্টোরেজ অ্যাকাউন্টটি বিরত (paused) আছে।' };
  }

  const totalSize = Math.max(0, Math.floor(file.size || 0));
  const partSize = computeTransferPartSize(totalSize);
  const targetKey =
    targetAccount.provider === 'google_drive'
      ? `gdrive:pending:${generateId('tmp')}`
      : `${B2_FILES_PREFIX}${generateId('tr')}-${safeFileName(file.name)}`;

  const now = new Date().toISOString();
  const job: StoredTransferJob = {
    id: generateId('job'),
    kind,
    fileId: file.id,
    sourceStorageId,
    targetStorageId,
    sourcePath: file.storagePath,
    targetPath: targetKey,
    targetUploadId: null,
    totalSize,
    partSize,
    transferredBytes: 0,
    nextPartNumber: 1,
    partsJson: '[]',
    status: 'pending',
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
  };

  await upsertTransferJob(sql, job);
  return { job };
}

async function readSourceRange(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  sourceStorageId: string,
  sourcePath: string,
  start: number,
  end: number,
  totalSize: number
): Promise<{ body: Uint8Array; length: number }> {
  const isSourceGdrive = sourcePath.startsWith('gdrive:');
  const rangeHeader = totalSize > 0 ? `bytes=${start}-${end}` : undefined;

  const res = isSourceGdrive
    ? await readGoogleDriveFile(sql, masterKey, sourceStorageId, sourcePath, rangeHeader)
    : await (await resolveStorageProvider(sql, primaryB2, masterKey, sourceStorageId)).read(
        sourcePath,
        rangeHeader
      );

  if (!res.ok && res.status !== 206) {
    throw new Error(`উৎস স্টোরেজ থেকে খণ্ড পড়া যায়নি (${res.status})।`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (totalSize > 0 && buf.byteLength === 0) {
    throw new Error('উৎস ফাইল থেকে খণ্ডটি খালি এসেছে।');
  }
  return { body: buf, length: buf.byteLength };
}

async function deleteSourceObjectBestEffort(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  sourceStorageId: string,
  sourcePath: string
): Promise<{ deleted: boolean; warning?: string }> {
  try {
    if (sourcePath.startsWith('gdrive:')) {
      const driveId = sourcePath.slice('gdrive:'.length);
      const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, sourceStorageId);
      await adapter.delete(driveId);
    } else {
      const provider = await resolveStorageProvider(sql, primaryB2, masterKey, sourceStorageId);
      await provider.delete(sourcePath);
    }
    return { deleted: true };
  } catch (err) {
    return {
      deleted: false,
      warning: `নতুন কপি যাচাই হয়েছে, কিন্তু পুরোনো ফাইল মুছতে সমস্যা হয়েছে: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export interface StepTransferResult {
  job: StoredTransferJob;
  done: boolean;
  verifiedSize?: number;
  copiedFile?: StoredFileItem;
  warning?: string;
}

/**
 * Advances a transfer job by strictly ONE chunk so each invocation stays well inside
 * Cloudflare Free plan CPU/memory/body/subrequest budgets.
 */
export async function stepTransferJob(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  jobId: string
): Promise<StepTransferResult | StorageServiceError> {
  const job = await getTransferJobById(sql, jobId);
  if (!job) {
    return { status: 404, error: 'ট্রান্সফার কাজটি পাওয়া যায়নি।' };
  }
  if (job.status === 'completed') {
    return { job, done: true, verifiedSize: job.totalSize };
  }
  if (job.status === 'cancelled') {
    return { status: 400, error: 'এই ট্রান্সফার কাজটি বাতিল করা হয়েছে।' };
  }

  const file = await getFileRecord(sql, job.fileId);
  if (!file) {
    const failed: StoredTransferJob = {
      ...job,
      status: 'failed',
      errorMessage: 'মূল ফাইল রেকর্ডটি ডেটাবেসে পাওয়া যায়নি।',
      updatedAt: new Date().toISOString(),
    };
    await upsertTransferJob(sql, failed);
    return { status: 404, error: failed.errorMessage! };
  }

  const targetAccount = await getStorageAccountById(sql, job.targetStorageId);
  if (!targetAccount || !targetAccount.enabled) {
    const failed: StoredTransferJob = {
      ...job,
      status: 'paused',
      errorMessage: 'গন্তব্য স্টোরেজ অ্যাকাউন্টটি অনুপলব্ধ বা বিরত আছে।',
      updatedAt: new Date().toISOString(),
    };
    await upsertTransferJob(sql, failed);
    return { status: 400, error: failed.errorMessage! };
  }

  const isTargetGdrive = targetAccount.provider === 'google_drive';
  const totalSize = job.totalSize;
  const partSize = job.partSize > 0 ? job.partSize : computeTransferPartSize(totalSize);
  const start = Math.max(0, job.transferredBytes);
  const end = totalSize > 0 ? Math.min(totalSize - 1, start + partSize - 1) : 0;

  try {
    let targetUploadId = job.targetUploadId || null;
    let targetPath = job.targetPath;
    let verifiedSize = -1;
    let completedRemote = false;

    if (isTargetGdrive) {
      const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, targetAccount.id);
      if (!targetUploadId) {
        const started = await adapter.startResumableUpload({
          name: file.name,
          mimeType: file.mimeType || 'application/octet-stream',
          totalSize,
        });
        targetUploadId = started.sessionUrl;
      }

      const chunk = await readSourceRange(
        sql,
        primaryB2,
        masterKey,
        job.sourceStorageId,
        job.sourcePath,
        start,
        end,
        totalSize
      );

      const uploaded = await adapter.uploadResumableChunk({
        sessionUrl: targetUploadId,
        start,
        totalSize,
        chunkLength: chunk.length,
        body: chunk.body,
        mimeType: file.mimeType || 'application/octet-stream',
      });

      if (!uploaded.done) {
        const nextJob: StoredTransferJob = {
          ...job,
          targetUploadId,
          transferredBytes: Math.min(totalSize, Math.max(uploaded.nextByte, start + chunk.length)),
          nextPartNumber: job.nextPartNumber + 1,
          status: 'running',
          errorMessage: null,
          updatedAt: new Date().toISOString(),
        };
        await upsertTransferJob(sql, nextJob);
        return { job: nextJob, done: false };
      }

      targetPath = `gdrive:${uploaded.file.id}`;
      // Verify exact byte size from Google Drive metadata before allowing move cleanup
      const headRes = await adapter.head(uploaded.file.id).catch(() => ({ exists: false, file: undefined }));
      verifiedSize = headRes.exists && headRes.file ? headRes.file.size : uploaded.file.size;
      completedRemote = true;
    } else {
      const targetProvider = await resolveStorageProvider(sql, primaryB2, masterKey, targetAccount.id);

      // Single-PUT optimization for tiny files <= partSize and not yet started
      if (totalSize <= partSize && !targetUploadId && start === 0) {
        const chunk = await readSourceRange(
          sql,
          primaryB2,
          masterKey,
          job.sourceStorageId,
          job.sourcePath,
          0,
          Math.max(0, totalSize - 1),
          totalSize
        );
        await targetProvider.putObjectStream(
          targetPath,
          chunk.body,
          file.mimeType || 'application/octet-stream',
          chunk.length
        );
        const head = await targetProvider.head(targetPath);
        verifiedSize = head.exists ? head.size : -1;
        completedRemote = true;
      } else {
        if (!targetUploadId) {
          const started = await targetProvider.startUpload(
            targetPath,
            file.mimeType || 'application/octet-stream'
          );
          targetUploadId = started.uploadId;
        }

        const chunk = await readSourceRange(
          sql,
          primaryB2,
          masterKey,
          job.sourceStorageId,
          job.sourcePath,
          start,
          end,
          totalSize
        );

        const part = await targetProvider.uploadPart(
          targetPath,
          targetUploadId,
          job.nextPartNumber,
          chunk.body,
          chunk.length
        );
        const parts = [...parseParts(job.partsJson), part].sort(
          (a, b) => a.partNumber - b.partNumber
        );
        const nextBytes = Math.min(totalSize, start + chunk.length);

        if (nextBytes < totalSize) {
          const nextJob: StoredTransferJob = {
            ...job,
            targetUploadId,
            transferredBytes: nextBytes,
            nextPartNumber: job.nextPartNumber + 1,
            partsJson: JSON.stringify(parts),
            status: 'running',
            errorMessage: null,
            updatedAt: new Date().toISOString(),
          };
          await upsertTransferJob(sql, nextJob);
          return { job: nextJob, done: false };
        }

        await targetProvider.completeUpload(targetPath, targetUploadId, parts);
        const head = await targetProvider.head(targetPath);
        verifiedSize = head.exists ? head.size : -1;
        completedRemote = true;
      }
    }

    if (!completedRemote) {
      throw new Error('ট্রান্সফার অসম্পূর্ণ অবস্থায় শেষ হয়েছে।');
    }

    // Strict size verification gate BEFORE updating pointer or deleting source on move
    if (verifiedSize !== totalSize) {
      const mismatchMsg = `সাইজ যাচাই ব্যর্থ হয়েছে (প্রত্যাশিত: ${totalSize} বাইট, প্রাপ্ত: ${verifiedSize} বাইট)। মূল ফাইলটি নিরাপদে রাখা হয়েছে।`;
      const failedJob: StoredTransferJob = {
        ...job,
        targetPath,
        targetUploadId,
        status: 'failed',
        errorMessage: mismatchMsg,
        updatedAt: new Date().toISOString(),
      };
      await upsertTransferJob(sql, failedJob);
      return { status: 409, error: mismatchMsg };
    }

    let copiedFile: StoredFileItem | undefined;
    let warning: string | undefined;

    if (job.kind === 'move') {
      await updateFileStorageLocation(sql, file.id, targetAccount.id, targetPath);
      const delRes = await deleteSourceObjectBestEffort(
        sql,
        primaryB2,
        masterKey,
        job.sourceStorageId,
        job.sourcePath
      );
      if (!delRes.deleted && delRes.warning) {
        warning = delRes.warning;
      }
    } else {
      const now = new Date().toISOString();
      copiedFile = {
        ...file,
        id: generateId('fil'),
        storageId: targetAccount.id,
        storagePath: targetPath,
        name: job.kind === 'backup' ? file.name : file.name,
        description:
          job.kind === 'backup'
            ? `${file.description ? `${file.description} · ` : ''}ব্যাকআপ কপি`
            : file.description,
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      await insertFileRecord(sql, copiedFile);
    }

    const doneJob: StoredTransferJob = {
      ...job,
      targetPath,
      targetUploadId: null,
      transferredBytes: totalSize,
      status: 'completed',
      errorMessage: warning || null,
      updatedAt: new Date().toISOString(),
    };
    await upsertTransferJob(sql, doneJob);

    return {
      job: doneJob,
      done: true,
      verifiedSize,
      ...(copiedFile ? { copiedFile } : {}),
      ...(warning ? { warning } : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const failedJob: StoredTransferJob = {
      ...job,
      status: 'failed',
      errorMessage: msg.slice(0, 260),
      updatedAt: new Date().toISOString(),
    };
    await upsertTransferJob(sql, failedJob);
    return { status: 500, error: msg };
  }
}

export async function pauseTransferJob(
  sql: SqlDatabase,
  jobId: string
): Promise<{ job: StoredTransferJob } | StorageServiceError> {
  const job = await getTransferJobById(sql, jobId);
  if (!job) return { status: 404, error: 'ট্রান্সফার কাজটি পাওয়া যায়নি।' };
  if (job.status === 'completed' || job.status === 'cancelled') return { job };
  const next: StoredTransferJob = {
    ...job,
    status: 'paused',
    updatedAt: new Date().toISOString(),
  };
  await upsertTransferJob(sql, next);
  return { job: next };
}

export async function cancelTransferJob(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  jobId: string
): Promise<{ job: StoredTransferJob } | StorageServiceError> {
  const job = await getTransferJobById(sql, jobId);
  if (!job) return { status: 404, error: 'ট্রান্সফার কাজটি পাওয়া যায়নি।' };
  if (job.status === 'completed') {
    return { status: 400, error: 'সম্পন্ন ট্রান্সফার কাজ বাতিল করা যাবে না।' };
  }

  // Best-effort remote upload abort (NEVER deletes source object)
  if (job.targetUploadId) {
    try {
      const targetAccount = await getStorageAccountById(sql, job.targetStorageId);
      if (targetAccount?.provider === 'google_drive') {
        const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, targetAccount.id);
        await adapter.abortResumableUpload(job.targetUploadId);
      } else if (targetAccount) {
        const provider = await resolveStorageProvider(sql, primaryB2, masterKey, targetAccount.id);
        await provider.abortUpload(job.targetPath, job.targetUploadId);
      }
    } catch {
      // ignore best-effort abort errors
    }
  }

  const next: StoredTransferJob = {
    ...job,
    targetUploadId: null,
    status: 'cancelled',
    errorMessage: null,
    updatedAt: new Date().toISOString(),
  };
  await upsertTransferJob(sql, next);
  return { job: next };
}

export { isServiceError };

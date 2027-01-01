/**
 * Shared business logic for encrypted S3-compatible storage accounts.
 * Used identically by Cloudflare Pages Functions (functions/api/[[path]].ts)
 * and the local Express preview server (server.ts).
 *
 * Security invariants:
 *   - Credentials are encrypted with AES-256-GCM using STORAGE_MASTER_KEY.
 *   - Credentials and encrypted envelopes are NEVER returned to the browser.
 *   - Endpoint hosts are validated against SSRF targets (HTTPS + public domain only).
 *   - An account shows status "connected" ONLY after a real write -> read -> delete test passes.
 *   - Deleting an account never deletes stored files; unlinking requires explicit confirmation.
 */

import type { B2Config } from './b2Storage';
import {
  decryptCredentials,
  encryptCredentials,
  getMasterKeyStatus,
  validateStorageEndpointHost,
  type EncryptedS3Credentials,
  type S3ProviderKind,
} from './credentialCrypto';
import type { SqlDatabase } from './sqlAdapter';
import {
  PRIMARY_STORAGE_ID,
  createS3CompatibleProvider,
  type StorageProvider,
  type StorageTestResult,
} from './storageProvider';
import {
  DEFAULT_QUOTA_BYTES,
  generateId,
  toPublicStorageAccount,
  type PublicStorageAccount,
  type StoredStorageAccount,
} from './vaultCore';
import {
  deleteStorageAccount,
  ensurePrimaryStorageAccount,
  getStorageAccountById,
  getStorageAccountFileStats,
  listStorageAccounts,
  unlinkFilesFromStorageAccount,
  updateStorageAccountHealth,
  upsertStorageAccount,
} from './vaultRepository';

const ALLOWED_ACCOUNT_PROVIDERS: readonly S3ProviderKind[] = [
  'backblaze_b2',
  'cloudflare_r2',
  'mega_s4',
  'custom_s3',
];

const MIN_QUOTA = 100 * 1024 * 1024; // 100 MiB
const MAX_QUOTA = 100 * 1024 * 1024 * 1024 * 1024; // 100 TiB

export interface StorageServiceError {
  status: number;
  error: string;
  requiresConfirmation?: boolean;
  fileCount?: number;
}

function isServiceError(v: unknown): v is StorageServiceError {
  return Boolean(v && typeof v === 'object' && 'status' in v && 'error' in v);
}

export { isServiceError };

function cleanProvider(raw: unknown): S3ProviderKind | null {
  if (typeof raw !== 'string') return null;
  return (ALLOWED_ACCOUNT_PROVIDERS as readonly string[]).includes(raw)
    ? (raw as S3ProviderKind)
    : null;
}

function cleanBucket(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 128);
}

function cleanPathPrefix(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.{2,}/g, '')
    .slice(0, 120);
}

function clampQuota(raw: unknown, fallback = DEFAULT_QUOTA_BYTES): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(MIN_QUOTA, Math.min(MAX_QUOTA, Math.round(n)));
}

/**
 * Resolves a StorageProvider for either the primary env B2 bucket or a D1 encrypted account.
 */
export async function resolveStorageProvider(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  storageId?: string | null,
  options?: { allowPaused?: boolean }
): Promise<StorageProvider> {
  const targetId = storageId && storageId.trim() ? storageId.trim() : PRIMARY_STORAGE_ID;
  if (targetId === PRIMARY_STORAGE_ID) {
    if (!primaryB2) {
      throw new Error('প্রাথমিক Backblaze B2 অ্যাকাউন্টটি কনফিগার করা নেই।');
    }
    return createS3CompatibleProvider({
      id: PRIMARY_STORAGE_ID,
      provider: 'backblaze_b2',
      keyId: primaryB2.keyId,
      applicationKey: primaryB2.applicationKey,
      bucket: primaryB2.bucket,
      host: primaryB2.host,
      region: primaryB2.region,
      pathPrefix: '',
    });
  }

  const account = await getStorageAccountById(sql, targetId);
  if (!account) {
    throw new Error('স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।');
  }
  if (!account.enabled && !options?.allowPaused) {
    throw new Error('এই স্টোরেজ অ্যাকাউন্টটি বর্তমানে বিরত (paused) আছে।');
  }
  if (!account.credentialsEnc) {
    throw new Error('এই অ্যাকাউন্টের গোপন কী সংরক্ষিত নেই।');
  }
  if (account.provider === 'google_drive') {
    throw new Error('Google Drive অ্যাকাউন্টের জন্য Google Drive অ্যাডাপ্টার ব্যবহার করুন।');
  }
  const creds = await decryptCredentials<EncryptedS3Credentials>(
    account.credentialsEnc,
    masterKey || ''
  );
  return createS3CompatibleProvider({
    id: account.id,
    provider: account.provider,
    keyId: creds.keyId,
    applicationKey: creds.applicationKey,
    bucket: account.bucket,
    host: account.endpointHost,
    region: account.region,
    pathPrefix: account.pathPrefix,
  });
}

export async function listPublicStorageAccounts(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  defaultQuotaBytes: number
): Promise<{
  masterKeyConfigured: boolean;
  masterKeyStatus: 'ok' | 'missing' | 'too_short';
  masterKeyMessageBn?: string;
  assignedLegacyFiles: number;
  accounts: PublicStorageAccount[];
}> {
  let assignedLegacyFiles = 0;
  if (primaryB2) {
    const ensured = await ensurePrimaryStorageAccount(sql, {
      id: PRIMARY_STORAGE_ID,
      host: primaryB2.host,
      region: primaryB2.region,
      bucket: primaryB2.bucket,
      quotaBytes: defaultQuotaBytes,
    });
    assignedLegacyFiles = ensured.assignedFiles;
  }

  const [accounts, statsMap] = await Promise.all([
    listStorageAccounts(sql),
    getStorageAccountFileStats(sql),
  ]);
  const keyState = getMasterKeyStatus(masterKey);

  return {
    masterKeyConfigured: keyState.configured,
    masterKeyStatus: keyState.status,
    ...(keyState.messageBn ? { masterKeyMessageBn: keyState.messageBn } : {}),
    assignedLegacyFiles,
    accounts: accounts.map((acct) => toPublicStorageAccount(acct, statsMap.get(acct.id))),
  };
}

export async function testDraftStorageAccount(
  body: Record<string, unknown>
): Promise<{ ok: true; result: StorageTestResult } | StorageServiceError> {
  const provider = cleanProvider(body.provider);
  if (!provider) {
    return { status: 400, error: 'সঠিক S3 প্রোভাইডার নির্বাচন করুন।' };
  }
  const bucket = cleanBucket(body.bucket);
  if (!bucket) {
    return { status: 400, error: 'বাকেট নাম (Bucket Name) লিখুন।' };
  }
  const keyId = typeof body.keyId === 'string' ? body.keyId.trim() : '';
  const applicationKey = typeof body.applicationKey === 'string' ? body.applicationKey.trim() : '';
  if (!keyId || !applicationKey) {
    return { status: 400, error: 'Access Key ID এবং Secret Key দুটিই দিন।' };
  }
  const endpointRes = validateStorageEndpointHost(
    typeof body.endpointHost === 'string' ? body.endpointHost : '',
    provider,
    typeof body.region === 'string' ? body.region : undefined
  );
  if (!endpointRes.ok) {
    return { status: 400, error: endpointRes.error };
  }

  const adapter = createS3CompatibleProvider({
    id: 'draft-test',
    provider,
    keyId,
    applicationKey,
    bucket,
    host: endpointRes.value.host,
    region: endpointRes.value.region,
    pathPrefix: cleanPathPrefix(body.pathPrefix),
  });
  const result = await adapter.test();
  return { ok: true, result };
}

export async function createEncryptedStorageAccount(
  sql: SqlDatabase,
  masterKey: string | undefined,
  body: Record<string, unknown>
): Promise<
  { account: PublicStorageAccount; testResult?: StorageTestResult } | StorageServiceError
> {
  const keyState = getMasterKeyStatus(masterKey);
  if (!keyState.configured) {
    return {
      status: 400,
      error:
        keyState.messageBn ||
        'ক্রেডেনশিয়াল এনক্রিপ্ট করতে Cloudflare-এ STORAGE_MASTER_KEY সিক্রেট যোগ করুন।',
    };
  }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  if (!name) {
    return { status: 400, error: 'অ্যাকাউন্টের একটি নাম লিখুন।' };
  }
  const provider = cleanProvider(body.provider);
  if (!provider) {
    return { status: 400, error: 'সঠিক S3 প্রোভাইডার নির্বাচন করুন।' };
  }
  const bucket = cleanBucket(body.bucket);
  if (!bucket) {
    return { status: 400, error: 'বাকেট নাম (Bucket Name) লিখুন।' };
  }
  const keyId = typeof body.keyId === 'string' ? body.keyId.trim() : '';
  const applicationKey = typeof body.applicationKey === 'string' ? body.applicationKey.trim() : '';
  if (!keyId || !applicationKey) {
    return { status: 400, error: 'Access Key ID এবং Secret Key দুটিই দিন।' };
  }
  const endpointRes = validateStorageEndpointHost(
    typeof body.endpointHost === 'string' ? body.endpointHost : '',
    provider,
    typeof body.region === 'string' ? body.region : undefined
  );
  if (!endpointRes.ok) {
    return { status: 400, error: endpointRes.error };
  }

  const existing = await listStorageAccounts(sql);
  if (existing.length >= 30) {
    return { status: 400, error: 'সর্বোচ্চ ৩০টি স্টোরেজ অ্যাকাউন্ট যুক্ত করা যাবে।' };
  }

  const pathPrefix = cleanPathPrefix(body.pathPrefix);
  const runTestNow = body.runTest !== false;
  let testResult: StorageTestResult | undefined;
  let usedBytesCache: number | null = null;
  let status: StoredStorageAccount['status'] = 'untested';
  let lastError: string | null = null;
  let lastTestedAt: string | null = null;

  if (runTestNow) {
    const adapter = createS3CompatibleProvider({
      id: 'pre-save-test',
      provider,
      keyId,
      applicationKey,
      bucket,
      host: endpointRes.value.host,
      region: endpointRes.value.region,
      pathPrefix,
    });
    testResult = await adapter.test();
    lastTestedAt = new Date().toISOString();
    if (testResult.ok) {
      status = 'connected';
      const usage = await adapter.usage(2).catch(() => null);
      if (usage) usedBytesCache = usage.usedBytes;
    } else {
      status = 'error';
      lastError = testResult.error || testResult.messageBn;
    }
  }

  const credentialsEnc = await encryptCredentials<EncryptedS3Credentials>(
    { keyId, applicationKey },
    masterKey!
  );
  const now = new Date().toISOString();
  const account: StoredStorageAccount = {
    id: generateId('acct'),
    name,
    provider,
    source: 'user',
    endpointHost: endpointRes.value.host,
    region: endpointRes.value.region,
    bucket,
    pathPrefix,
    quotaBytes: clampQuota(body.quotaBytes, DEFAULT_QUOTA_BYTES),
    enabled: body.enabled !== false,
    status,
    lastError,
    lastTestedAt,
    usedBytesCache,
    credentialsEnc,
    hasCredentials: true,
    createdAt: now,
    updatedAt: now,
  };

  await upsertStorageAccount(sql, account);
  return { account: toPublicStorageAccount(account), ...(testResult ? { testResult } : {}) };
}

export async function updateEncryptedStorageAccount(
  sql: SqlDatabase,
  masterKey: string | undefined,
  id: string,
  patch: Record<string, unknown>
): Promise<{ account: PublicStorageAccount } | StorageServiceError> {
  const existing = await getStorageAccountById(sql, id);
  if (!existing) {
    return { status: 404, error: 'স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }

  const updated: StoredStorageAccount = { ...existing };
  if (typeof patch.name === 'string') {
    const cleanName = patch.name.trim().slice(0, 100);
    if (cleanName) updated.name = cleanName;
  }
  if (patch.quotaBytes !== undefined) {
    updated.quotaBytes = clampQuota(patch.quotaBytes, existing.quotaBytes);
  }
  if (typeof patch.enabled === 'boolean') {
    updated.enabled = patch.enabled;
  }

  // Non-primary S3 accounts may also update endpoint/bucket/prefix or rotate credentials
  if (existing.source !== 'env_primary' && updated.provider !== 'google_drive') {
    if (typeof patch.pathPrefix === 'string') {
      updated.pathPrefix = cleanPathPrefix(patch.pathPrefix);
    }
    if (typeof patch.bucket === 'string' && patch.bucket.trim()) {
      updated.bucket = cleanBucket(patch.bucket);
    }
    if (typeof patch.endpointHost === 'string' && patch.endpointHost.trim()) {
      const endpointRes = validateStorageEndpointHost(
        patch.endpointHost,
        updated.provider,
        typeof patch.region === 'string' ? patch.region : updated.region
      );
      if (!endpointRes.ok) {
        return { status: 400, error: endpointRes.error };
      }
      updated.endpointHost = endpointRes.value.host;
      updated.region = endpointRes.value.region;
    } else if (typeof patch.region === 'string' && patch.region.trim()) {
      updated.region = patch.region.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32) || updated.region;
    }

    const newKeyId = typeof patch.keyId === 'string' ? patch.keyId.trim() : '';
    const newSecret = typeof patch.applicationKey === 'string' ? patch.applicationKey.trim() : '';
    if (newKeyId || newSecret) {
      if (!newKeyId || !newSecret) {
        return { status: 400, error: 'কী বদলাতে Access Key ID এবং Secret Key দুটিই দিন।' };
      }
      const keyState = getMasterKeyStatus(masterKey);
      if (!keyState.configured) {
        return { status: 400, error: keyState.messageBn || 'STORAGE_MASTER_KEY অনুপস্থিত।' };
      }
      updated.credentialsEnc = await encryptCredentials<EncryptedS3Credentials>(
        { keyId: newKeyId, applicationKey: newSecret },
        masterKey!
      );
      updated.hasCredentials = true;
      updated.status = 'untested';
      updated.lastError = null;
    }
  }

  updated.updatedAt = new Date().toISOString();
  await upsertStorageAccount(sql, updated);
  const statsMap = await getStorageAccountFileStats(sql);
  return { account: toPublicStorageAccount(updated, statsMap.get(updated.id)) };
}

export async function testSavedStorageAccount(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  id: string
): Promise<
  { account: PublicStorageAccount; testResult: StorageTestResult; usageTruncated?: boolean } | StorageServiceError
> {
  const existing = await getStorageAccountById(sql, id);
  if (!existing) {
    return { status: 404, error: 'স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }

  const now = new Date().toISOString();
  let adapter: StorageProvider;
  try {
    adapter = await resolveStorageProvider(
      sql,
      primaryB2,
      masterKey,
      existing.id
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateStorageAccountHealth(sql, existing.id, {
      status: 'error',
      lastError: message.slice(0, 260),
      lastTestedAt: now,
    });
    const refreshed = (await getStorageAccountById(sql, existing.id)) || existing;
    const statsMap = await getStorageAccountFileStats(sql);
    return {
      account: toPublicStorageAccount(refreshed, statsMap.get(existing.id)),
      testResult: {
        ok: false,
        latencyMs: 0,
        steps: { write: false, read: false, delete: false },
        messageBn: message,
        error: message,
      },
    };
  }

  const testResult = await adapter.test();
  let usedBytesCache: number | null = null;
  let usageTruncated = false;
  if (testResult.ok) {
    const usage = await adapter.usage(2).catch(() => null);
    if (usage) {
      usedBytesCache = usage.usedBytes;
      usageTruncated = usage.truncated;
    }
  }

  await updateStorageAccountHealth(sql, existing.id, {
    status: testResult.ok ? 'connected' : 'error',
    lastError: testResult.ok ? null : testResult.error || testResult.messageBn,
    lastTestedAt: now,
    usedBytesCache,
  });

  const refreshed = (await getStorageAccountById(sql, existing.id)) || existing;
  const statsMap = await getStorageAccountFileStats(sql);
  return {
    account: toPublicStorageAccount(refreshed, statsMap.get(existing.id)),
    testResult,
    ...(usageTruncated ? { usageTruncated: true } : {}),
  };
}

export async function removeStorageAccountSafe(
  sql: SqlDatabase,
  id: string,
  confirmUnlink: boolean
): Promise<{ ok: true; unlinkedFiles: number } | StorageServiceError> {
  const existing = await getStorageAccountById(sql, id);
  if (!existing) {
    return { status: 404, error: 'স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }
  if (existing.source === 'env_primary') {
    return {
      status: 400,
      error: 'প্রাথমিক Backblaze B2 অ্যাকাউন্টটি এখান থেকে মুছা যাবে না।',
    };
  }
  const statsMap = await getStorageAccountFileStats(sql);
  const fileCount = statsMap.get(id)?.fileCount || 0;
  if (fileCount > 0 && !confirmUnlink) {
    return {
      status: 409,
      error: `এই অ্যাকাউন্টে ${fileCount} টি ফাইল যুক্ত আছে। ফাইল না মুছে শুধু আনলিংক করতে নিশ্চিত করুন।`,
      requiresConfirmation: true,
      fileCount,
    };
  }

  const unlinkedFiles = fileCount > 0 ? await unlinkFilesFromStorageAccount(sql, id) : 0;
  const removed = await deleteStorageAccount(sql, id);
  if (!removed) {
    return { status: 404, error: 'অ্যাকাউন্টটি সরানো যায়নি।' };
  }
  return { ok: true, unlinkedFiles };
}

/**
 * Shared Google Drive service for Phase 4.
 * Runs identically on Cloudflare Pages Functions (functions/api/[[path]].ts)
 * and the local Express preview server (server.ts).
 *
 * Security invariants:
 *   - OAuth client ID + secret and per-account tokens are encrypted with AES-256-GCM
 *     using STORAGE_MASTER_KEY. Secrets/tokens are NEVER returned to the browser.
 *   - Only `https://www.googleapis.com/auth/drive.file` scope is requested (offline access).
 *   - OAuth callbacks enforce single-use D1 `state` + constant-time SHA-256 browser nonce check.
 *   - Resumable upload chunks stream sequentially in exact multiples of 256 KiB (<= 80 MiB).
 */

import {
  decryptCredentials,
  encryptCredentials,
  getMasterKeyStatus,
  type EncryptedGoogleDriveCredentials,
  type EncryptedGoogleOAuthApp,
} from './credentialCrypto';
import {
  GOOGLE_DRIVE_SCOPE,
  buildGoogleAuthUrl,
  computeGoogleChunkSize,
  createGoogleDriveProvider,
  exchangeGoogleAuthCode,
  isGoogleAuthError,
  type GoogleDriveTestResult,
} from './googleDriveProvider';
import type { SqlDatabase } from './sqlAdapter';
import {
  classifyExt,
  generateId,
  getExt,
  toPublicStorageAccount,
  type PublicStorageAccount,
  type StoredFileItem,
  type StoredStorageAccount,
} from './vaultCore';
import {
  consumeOAuthState,
  getAppSecret,
  getStorageAccountById,
  getStorageAccountFileStats,
  insertFileRecord,
  insertOAuthState,
  listStorageAccounts,
  setAppSecret,
  updateStorageAccountHealth,
  updateUploadSessionStatusByUploadId,
  upsertStorageAccount,
  upsertUploadSession,
} from './vaultRepository';
import { isServiceError, type StorageServiceError } from './storageAccountService';

export const GOOGLE_OAUTH_APP_SECRET_KEY = 'google_drive_oauth';
export const GOOGLE_OAUTH_NONCE_COOKIE = 'mj_gdrive_nonce';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const TEXT_ENCODER = new TextEncoder();

export { isServiceError };

function randomTokenHex(byteLen = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(input) as BufferSource);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function maskClientId(clientId: string): string {
  const cleaned = clientId.trim();
  if (cleaned.length <= 16) return cleaned;
  return `${cleaned.slice(0, 12)}…${cleaned.slice(-18)}`;
}

export interface PublicGoogleOAuthSettings {
  configured: boolean;
  masterKeyConfigured: boolean;
  masterKeyStatus: 'ok' | 'missing' | 'too_short';
  masterKeyMessageBn?: string;
  clientIdPreview: string;
  hasClientSecret: boolean;
  redirectUri: string;
  scope: string;
  scopeNoteBn: string;
}

export async function getGoogleOAuthSettings(
  sql: SqlDatabase,
  masterKey: string | undefined,
  redirectUri: string
): Promise<PublicGoogleOAuthSettings> {
  const keyState = getMasterKeyStatus(masterKey);
  let configured = false;
  let clientIdPreview = '';
  let hasClientSecret = false;

  const enc = await getAppSecret(sql, GOOGLE_OAUTH_APP_SECRET_KEY);
  if (enc && keyState.configured) {
    try {
      const app = await decryptCredentials<EncryptedGoogleOAuthApp>(enc, masterKey!);
      if (app.clientId && app.clientSecret) {
        configured = true;
        clientIdPreview = maskClientId(app.clientId);
        hasClientSecret = true;
      }
    } catch {
      // Master key changed or ciphertext unreadable — surface as unconfigured
    }
  } else if (enc) {
    hasClientSecret = true;
  }

  return {
    configured,
    masterKeyConfigured: keyState.configured,
    masterKeyStatus: keyState.status,
    ...(keyState.messageBn ? { masterKeyMessageBn: keyState.messageBn } : {}),
    clientIdPreview,
    hasClientSecret,
    redirectUri,
    scope: GOOGLE_DRIVE_SCOPE,
    scopeNoteBn:
      'মেঘঝাঁপি শুধুমাত্র drive.file অনুমতি চায়—অর্থাৎ এই অ্যাপ কেবল নিজের তৈরি করা ফাইলগুলোই দেখতে ও পরিচালনা করতে পারে। আপনার ব্যক্তিগত অন্যান্য Drive ফাইল দেখতে পারে না।',
  };
}

export async function loadGoogleOAuthAppCredentials(
  sql: SqlDatabase,
  masterKey: string | undefined
): Promise<EncryptedGoogleOAuthApp | null> {
  const keyState = getMasterKeyStatus(masterKey);
  if (!keyState.configured) return null;
  const enc = await getAppSecret(sql, GOOGLE_OAUTH_APP_SECRET_KEY);
  if (!enc) return null;
  try {
    const parsed = await decryptCredentials<EncryptedGoogleOAuthApp>(enc, masterKey!);
    if (!parsed.clientId || !parsed.clientSecret) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveGoogleOAuthSettings(
  sql: SqlDatabase,
  masterKey: string | undefined,
  body: Record<string, unknown>,
  redirectUri: string
): Promise<PublicGoogleOAuthSettings | StorageServiceError> {
  const keyState = getMasterKeyStatus(masterKey);
  if (!keyState.configured) {
    return {
      status: 400,
      error:
        keyState.messageBn ||
        'Google OAuth তথ্য এনক্রিপ্ট করে রাখতে Cloudflare-এ STORAGE_MASTER_KEY সিক্রেট যোগ করুন।',
    };
  }

  const rawClientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
  const rawClientSecret = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
  const existing = await loadGoogleOAuthAppCredentials(sql, masterKey);

  const clientId = rawClientId || existing?.clientId || '';
  const clientSecret = rawClientSecret || existing?.clientSecret || '';

  if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
    return {
      status: 400,
      error: 'সঠিক Google OAuth Client ID দিন (যেমন: ...apps.googleusercontent.com)।',
    };
  }
  if (!clientSecret || clientSecret.length < 10) {
    return {
      status: 400,
      error: 'সঠিক Google OAuth Client Secret দিন।',
    };
  }

  const encrypted = await encryptCredentials<EncryptedGoogleOAuthApp>(
    { clientId, clientSecret },
    masterKey!
  );
  await setAppSecret(sql, GOOGLE_OAUTH_APP_SECRET_KEY, encrypted);
  return getGoogleOAuthSettings(sql, masterKey, redirectUri);
}

export async function startGoogleOAuthFlow(
  sql: SqlDatabase,
  masterKey: string | undefined,
  params: {
    redirectUri: string;
    origin: string;
    label?: string;
    reconnectAccountId?: string;
  }
): Promise<{ url: string; nonce: string } | StorageServiceError> {
  const appCreds = await loadGoogleOAuthAppCredentials(sql, masterKey);
  if (!appCreds) {
    return {
      status: 400,
      error: 'প্রথমে সেটিংস → Google Drive অংশে আপনার OAuth Client ID এবং Client Secret সংরক্ষণ করুন।',
    };
  }

  let loginHint: string | undefined;
  let action: 'connect' | 'reconnect' = 'connect';
  let accountId: string | null = null;

  if (params.reconnectAccountId) {
    const existing = await getStorageAccountById(sql, params.reconnectAccountId);
    if (!existing || existing.provider !== 'google_drive') {
      return { status: 404, error: 'Google Drive অ্যাকাউন্টটি পাওয়া যায়নি।' };
    }
    action = 'reconnect';
    accountId = existing.id;
    loginHint = existing.bucket && existing.bucket.includes('@') ? existing.bucket : undefined;
  }

  const state = randomTokenHex(24);
  const nonce = randomTokenHex(24);
  const nonceHash = await sha256Hex(nonce);
  const cleanLabel = typeof params.label === 'string' ? params.label.trim().slice(0, 80) : '';

  await insertOAuthState(sql, {
    state,
    nonceHash,
    action,
    accountId,
    label: cleanLabel || null,
    origin: params.origin,
    expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString(),
  });

  const url = buildGoogleAuthUrl({
    clientId: appCreds.clientId,
    redirectUri: params.redirectUri,
    state,
    loginHint,
  });

  return { url, nonce };
}

export async function completeGoogleOAuthCallback(
  sql: SqlDatabase,
  masterKey: string | undefined,
  params: {
    code: string;
    state: string;
    cookieNonce: string;
    redirectUri: string;
  }
): Promise<{ ok: true; account: PublicStorageAccount } | { ok: false; status: number; error: string }> {
  if (!params.state || !params.code) {
    return { ok: false, status: 400, error: 'অসম্পূর্ণ Google অনুমোদন অনুরোধ (state বা code অনুপস্থিত)।' };
  }

  const savedState = await consumeOAuthState(sql, params.state);
  if (!savedState) {
    return { ok: false, status: 400, error: 'OAuth সেশনের মেয়াদ শেষ বা ইতিমধ্যেই ব্যবহৃত হয়েছে। আবার চেষ্টা করুন।' };
  }

  if (!params.cookieNonce) {
    return { ok: false, status: 400, error: 'ব্রাউজার নিরাপত্তা কুকি পাওয়া যায়নি। একই ব্রাউজার থেকে আবার চেষ্টা করুন।' };
  }
  const actualNonceHash = await sha256Hex(params.cookieNonce);
  if (!constantTimeEqualHex(actualNonceHash, savedState.nonceHash)) {
    return { ok: false, status: 400, error: 'OAuth নিরাপত্তা যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।' };
  }

  const appCreds = await loadGoogleOAuthAppCredentials(sql, masterKey);
  if (!appCreds) {
    return { ok: false, status: 400, error: 'Google OAuth কনফিগারেশন বা STORAGE_MASTER_KEY পাওয়া যায়নি।' };
  }

  let tokens;
  try {
    tokens = await exchangeGoogleAuthCode({
      clientId: appCreds.clientId,
      clientSecret: appCreds.clientSecret,
      code: params.code,
      redirectUri: params.redirectUri,
    });
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : 'Google টোকেন বিনিময় ব্যর্থ হয়েছে।',
    };
  }

  const existingReconnect =
    savedState.action === 'reconnect' && savedState.accountId
      ? await getStorageAccountById(sql, savedState.accountId)
      : null;

  let prevRefreshToken = '';
  if (existingReconnect?.credentialsEnc) {
    try {
      const prev = await decryptCredentials<EncryptedGoogleDriveCredentials>(
        existingReconnect.credentialsEnc,
        masterKey!
      );
      prevRefreshToken = prev.refreshToken || '';
    } catch {
      prevRefreshToken = '';
    }
  }

  const refreshToken = tokens.refreshToken || prevRefreshToken;
  if (!refreshToken) {
    return {
      ok: false,
      status: 400,
      error: 'Google থেকে refresh token পাওয়া যায়নি। অনুগ্রহ করে আবার অনুমতি দিন (prompt=consent)।',
    };
  }

  const accessTokenExpiresAt = Date.now() + tokens.expiresIn * 1000;
  const provider = createGoogleDriveProvider({
    id: existingReconnect?.id || 'pending',
    clientId: appCreds.clientId,
    clientSecret: appCreds.clientSecret,
    refreshToken,
    accessToken: tokens.accessToken,
    accessTokenExpiresAt,
  });

  let quota;
  try {
    quota = await provider.getQuota();
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : 'Google Drive কোটা তথ্য আনা যায়নি।',
    };
  }

  const email = quota.email || existingReconnect?.bucket || 'google-drive';
  const credsEnc = await encryptCredentials<EncryptedGoogleDriveCredentials>(
    {
      refreshToken,
      accessToken: tokens.accessToken,
      accessTokenExpiresAt,
      email,
      displayName: quota.displayName || '',
      scope: tokens.scope || GOOGLE_DRIVE_SCOPE,
    },
    masterKey!
  );

  const now = new Date().toISOString();
  const defaultQuota = 15 * 1024 * 1024 * 1024;
  const quotaBytes = quota.limitBytes && quota.limitBytes > 0 ? quota.limitBytes : defaultQuota;

  let account: StoredStorageAccount;
  if (existingReconnect) {
    account = {
      ...existingReconnect,
      name: savedState.label || existingReconnect.name,
      bucket: email,
      quotaBytes,
      usedBytesCache: quota.usedBytes,
      enabled: true,
      status: 'connected',
      lastError: null,
      lastTestedAt: now,
      credentialsEnc: credsEnc,
      hasCredentials: true,
      updatedAt: now,
    };
  } else {
    const existingList = await listStorageAccounts(sql);
    const sameEmail = existingList.find((a) => a.provider === 'google_drive' && a.bucket === email);
    account = sameEmail
      ? {
          ...sameEmail,
          name: savedState.label || sameEmail.name,
          quotaBytes,
          usedBytesCache: quota.usedBytes,
          enabled: true,
          status: 'connected',
          lastError: null,
          lastTestedAt: now,
          credentialsEnc: credsEnc,
          hasCredentials: true,
          updatedAt: now,
        }
      : {
          id: generateId('gdv'),
          name: savedState.label || `Google Drive (${email})`,
          provider: 'google_drive',
          source: 'user',
          endpointHost: 'www.googleapis.com',
          region: 'drive.file',
          bucket: email,
          pathPrefix: '',
          quotaBytes,
          enabled: true,
          status: 'connected',
          lastError: null,
          lastTestedAt: now,
          usedBytesCache: quota.usedBytes,
          credentialsEnc: credsEnc,
          hasCredentials: true,
          createdAt: now,
          updatedAt: now,
        };
  }

  await upsertStorageAccount(sql, account);
  const stats = await getStorageAccountFileStats(sql);
  return { ok: true, account: toPublicStorageAccount(account, stats.get(account.id)) };
}

export async function resolveGoogleDriveProvider(
  sql: SqlDatabase,
  masterKey: string | undefined,
  accountId: string
) {
  const account = await getStorageAccountById(sql, accountId);
  if (!account || account.provider !== 'google_drive') {
    throw new Error('Google Drive অ্যাকাউন্টটি পাওয়া যায়নি।');
  }
  if (!account.credentialsEnc) {
    throw new Error('এই Google Drive অ্যাকাউন্টে সংরক্ষিত টোকেন নেই। Reconnect করুন।');
  }
  const appCreds = await loadGoogleOAuthAppCredentials(sql, masterKey);
  if (!appCreds) {
    throw new Error('Google OAuth Client ID / Secret কনফিগার করা নেই।');
  }
  const creds = await decryptCredentials<EncryptedGoogleDriveCredentials>(
    account.credentialsEnc,
    masterKey!
  );

  const adapter = createGoogleDriveProvider({
    id: account.id,
    clientId: appCreds.clientId,
    clientSecret: appCreds.clientSecret,
    refreshToken: creds.refreshToken,
    accessToken: creds.accessToken,
    accessTokenExpiresAt: creds.accessTokenExpiresAt,
    onTokenRefreshed: async ({ accessToken, accessTokenExpiresAt }) => {
      const nextEnc = await encryptCredentials<EncryptedGoogleDriveCredentials>(
        { ...creds, accessToken, accessTokenExpiresAt },
        masterKey!
      );
      await upsertStorageAccount(sql, {
        ...account,
        credentialsEnc: nextEnc,
        updatedAt: new Date().toISOString(),
      });
    },
  });

  return { account, adapter };
}

export async function testGoogleDriveAccount(
  sql: SqlDatabase,
  masterKey: string | undefined,
  accountId: string
): Promise<
  { account: PublicStorageAccount; testResult: GoogleDriveTestResult } | StorageServiceError
> {
  const existing = await getStorageAccountById(sql, accountId);
  if (!existing || existing.provider !== 'google_drive') {
    return { status: 404, error: 'Google Drive অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }
  const now = new Date().toISOString();

  let adapter;
  try {
    ({ adapter } = await resolveGoogleDriveProvider(sql, masterKey, accountId));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateStorageAccountHealth(sql, existing.id, {
      status: 'error',
      lastError: message.slice(0, 260),
      lastTestedAt: now,
    });
    const refreshed = (await getStorageAccountById(sql, existing.id)) || existing;
    const stats = await getStorageAccountFileStats(sql);
    return {
      account: toPublicStorageAccount(refreshed, stats.get(existing.id)),
      testResult: {
        ok: false,
        latencyMs: 0,
        steps: { write: false, read: false, delete: false },
        needsReconnect: true,
        messageBn: message,
        error: message,
      },
    };
  }

  const testResult = await adapter.test();
  let usedBytesCache: number | null = null;
  let updatedQuotaBytes = existing.quotaBytes;
  if (testResult.ok) {
    const quota = await adapter.getQuota().catch(() => null);
    if (quota) {
      usedBytesCache = quota.usedBytes;
      if (quota.limitBytes && quota.limitBytes > 0) {
        updatedQuotaBytes = quota.limitBytes;
      }
    }
  }

  if (updatedQuotaBytes !== existing.quotaBytes) {
    await upsertStorageAccount(sql, {
      ...existing,
      quotaBytes: updatedQuotaBytes,
      usedBytesCache: usedBytesCache ?? existing.usedBytesCache,
      status: testResult.ok ? 'connected' : 'error',
      lastError: testResult.ok ? null : testResult.error || testResult.messageBn,
      lastTestedAt: now,
      updatedAt: now,
    });
  } else {
    await updateStorageAccountHealth(sql, existing.id, {
      status: testResult.ok ? 'connected' : 'error',
      lastError: testResult.ok ? null : testResult.error || testResult.messageBn,
      lastTestedAt: now,
      usedBytesCache,
    });
  }

  const refreshed = (await getStorageAccountById(sql, existing.id)) || existing;
  const stats = await getStorageAccountFileStats(sql);
  return {
    account: toPublicStorageAccount(refreshed, stats.get(existing.id)),
    testResult,
  };
}

export async function initGoogleDriveResumableUpload(
  sql: SqlDatabase,
  masterKey: string | undefined,
  params: {
    accountId: string;
    name: string;
    mimeType: string;
    totalSize: number;
    folderId?: string;
    preferredChunkBytes?: number;
  }
): Promise<
  | {
      fileId: string;
      storageId: string;
      sessionUrl: string;
      chunkSize: number;
      totalParts: number;
    }
  | StorageServiceError
> {
  const account = await getStorageAccountById(sql, params.accountId);
  if (!account || account.provider !== 'google_drive') {
    return { status: 404, error: 'Google Drive অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }
  if (!account.enabled) {
    return { status: 400, error: 'এই Google Drive অ্যাকাউন্টটি বিরত (paused) আছে।' };
  }

  const totalSize = Math.max(0, Math.floor(Number(params.totalSize) || 0));
  const chunkSize = computeGoogleChunkSize(params.preferredChunkBytes);
  const totalParts = Math.max(1, Math.ceil(totalSize / chunkSize));

  try {
    const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, account.id);
    const { sessionUrl } = await adapter.startResumableUpload({
      name: params.name,
      mimeType: params.mimeType || 'application/octet-stream',
      totalSize,
    });

    const fileId = generateId('fil');
    const now = new Date().toISOString();
    await upsertUploadSession(sql, {
      id: generateId('ses'),
      storageId: account.id,
      storagePath: `gdrive:${fileId}`,
      uploadId: sessionUrl,
      fileName: params.name,
      mimeType: params.mimeType || 'application/octet-stream',
      totalSize,
      partSize: chunkSize,
      totalParts,
      partsJson: '[]',
      folderId: params.folderId || '',
      status: 'active',
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    });

    return {
      fileId,
      storageId: account.id,
      sessionUrl,
      chunkSize,
      totalParts,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isGoogleAuthError(err)) {
      await updateStorageAccountHealth(sql, account.id, {
        status: 'error',
        lastError: msg.slice(0, 260),
        lastTestedAt: new Date().toISOString(),
      });
    }
    return { status: isGoogleAuthError(err) ? 401 : 500, error: msg };
  }
}

export async function uploadGoogleDriveResumableChunk(
  sql: SqlDatabase,
  masterKey: string | undefined,
  params: {
    accountId: string;
    fileId: string;
    sessionUrl: string;
    name: string;
    mimeType: string;
    folderId: string;
    start: number;
    totalSize: number;
    chunkLength: number;
    body: ReadableStream<Uint8Array> | Uint8Array;
  }
): Promise<
  | { done: false; nextByte: number }
  | { done: true; file: StoredFileItem }
  | StorageServiceError
> {
  try {
    const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, params.accountId);
    const result = await adapter.uploadResumableChunk({
      sessionUrl: params.sessionUrl,
      start: params.start,
      totalSize: params.totalSize,
      chunkLength: params.chunkLength,
      body: params.body,
      mimeType: params.mimeType,
    });

    if (!result.done) {
      return result;
    }

    const now = new Date().toISOString();
    const ext = getExt(params.name);
    const record: StoredFileItem = {
      id: params.fileId || generateId('fil'),
      ownerId: 'owner',
      name: params.name,
      originalName: params.name,
      mimeType: result.file.mimeType || params.mimeType || 'application/octet-stream',
      extension: ext,
      category: classifyExt(result.file.mimeType || params.mimeType || '', ext),
      size: result.file.size || params.totalSize,
      folderId: params.folderId || '',
      storagePath: `gdrive:${result.file.id}`,
      storageId: params.accountId,
      starred: false,
      tags: [],
      trashed: false,
      createdAt: now,
      updatedAt: now,
    };

    await insertFileRecord(sql, record);
    await updateUploadSessionStatusByUploadId(sql, params.sessionUrl, 'completed');
    return { done: true, file: record };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isGoogleAuthError(err)) {
      await updateStorageAccountHealth(sql, params.accountId, {
        status: 'error',
        lastError: msg.slice(0, 260),
        lastTestedAt: new Date().toISOString(),
      });
    }
    return { status: isGoogleAuthError(err) ? 401 : 500, error: msg };
  }
}

export async function abortGoogleDriveResumableUpload(
  sql: SqlDatabase,
  masterKey: string | undefined,
  accountId: string,
  sessionUrl: string
): Promise<void> {
  try {
    const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, accountId);
    await adapter.abortResumableUpload(sessionUrl);
  } catch {
    // best-effort remote abort
  }
  await updateUploadSessionStatusByUploadId(sql, sessionUrl, 'aborted');
}

export async function readGoogleDriveFile(
  sql: SqlDatabase,
  masterKey: string | undefined,
  accountId: string,
  storagePath: string,
  rangeHeader?: string | null
): Promise<Response> {
  const driveFileId = storagePath.startsWith('gdrive:') ? storagePath.slice('gdrive:'.length) : storagePath;
  const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, accountId);
  return adapter.read(driveFileId, rangeHeader);
}

/** Minimal HTML callback page that posts completion back to opener and closes itself. */
export function buildOAuthCallbackHtml(
  payload: { type: 'MJ_GDRIVE_OAUTH_SUCCESS' } | { type: 'MJ_GDRIVE_OAUTH_ERROR'; error: string }
): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const messageText =
    payload.type === 'MJ_GDRIVE_OAUTH_SUCCESS'
      ? 'Google Drive সফলভাবে যুক্ত হয়েছে। এই উইন্ডোটি স্বয়ংক্রিয়ভাবে বন্ধ হবে।'
      : 'Google Drive সংযুক্ত করা যায়নি। মূল ট্যাবে ফিরে গিয়ে আবার চেষ্টা করুন।';
  return `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>মেঘঝাঁপি — Google Drive</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0c1220; color: #eef2ff; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
    .card { max-width: 380px; padding: 24px; border-radius: 18px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05); }
    p { font-size: 14px; line-height: 1.6; opacity: 0.9; margin: 0; }
  </style>
</head>
<body>
  <div class="card"><p>${messageText}</p></div>
  <script>
    (function () {
      var data = ${safeJson};
      if (window.opener) {
        try { window.opener.postMessage(data, window.location.origin); } catch (e) {}
        setTimeout(function () { window.close(); }, 300);
      } else {
        setTimeout(function () { window.location.href = '/'; }, 1200);
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * Cloudflare Pages Function handling all /api/* routes on the free Edge runtime.
 * Stores vault metadata and PIN lockout counters atomically in Cloudflare D1 (env.DB)
 * and stores uploaded file binaries in Backblaze B2 via AWS SigV4.
 */

import {
  b2AbortMultipartUpload,
  b2CompleteMultipartUpload,
  b2CreateMultipartUpload,
  b2DeleteObject,
  b2GetObject,
  b2ListParts,
  b2PresignPartUpload,
  b2PutObject,
  b2PutObjectStream,
  b2ReadJson,
  b2UploadPartStream,
  buildB2CorsRules,
  computeMultipartPlan,
  getMissingB2Vars,
  readB2Config,
  type B2MultipartPart,
  type EnvLike,
} from '../../shared/b2Storage';
import type { SqlDatabase } from '../../shared/sqlAdapter';
import {
  ACTIVE_UNSAFE_EXTENSIONS,
  ALLOWED_FOLDER_COLORS,
  ALLOWED_FOLDER_ICONS,
  ALLOWED_NOTE_COLORS,
  ALLOWED_POOL_PROVIDERS,
  ALLOWED_ROUTING_RULES,
  B2_DB_KEY,
  B2_FILES_PREFIX,
  DEFAULT_QUOTA_BYTES,
  DOWNLOAD_TOKEN_TTL_MS,
  MAX_PIN_FAILS,
  PIN_LOCK_DURATION_MS,
  SESSION_TTL_MS,
  STARTER_FOLDER_DEFS,
  classifyExt,
  computeSha256Hex,
  deriveSigningSecretHex,
  detectConfiguredEnvPools,
  detectUnimportedB2Migration,
  generateId,
  getExt,
  hashPinWeb,
  isCapsuleUnlockDateReached,
  isValidPinOrPassphrase,
  randomHex,
  redactTimeCapsule,
  safeFileName,
  sanitizeExternalUrl,
  sanitizeId,
  signDownloadTokenWeb,
  signTokenWeb,
  verifyDownloadTokenWeb,
  verifyEdgePin,
  verifyTokenWeb,
  type StoredConstellationLine,
  type StoredFileItem,
  type StoredFileShare,
  type StoredFolder,
  type StoredPdfBookmark,
  type StoredQuickNote,
  type StoredStoragePool,
  type StoredTimeCapsule,
  type TokenPayload,
  type VaultDb,
} from '../../shared/vaultCore';
import {
  appendActivityRow,
  bulkMoveFileRecords,
  bulkTrashFileRecords,
  checkPinLockSql,
  clearActivitiesRows,
  clearConstellationLines,
  clearPinLockSql,
  deleteConstellationLine,
  deleteFileRecord,
  deleteFolderRecord,
  deleteNoteRecord,
  deletePdfBookmark,
  deleteStoragePoolRecord,
  deleteTimeCapsule,
  ensureSchema,
  folderExists,
  getFileRecord,
  getFileShareByToken,
  getFolderRecord,
  getNoteRecord,
  getPinHash,
  getPreferencesRecord,
  getStoragePoolRecord,
  getTimeCapsuleById,
  getVaultEntityCounts,
  getVaultMetaValue,
  getVaultState,
  importVaultJsonAdditive,
  insertConstellationLine,
  insertFileRecord,
  insertFileShare,
  insertFolderRecord,
  insertNoteRecord,
  insertStoragePoolRecord,
  insertTimeCapsule,
  isDeviceRevoked,
  isNonceRevoked,
  listActiveFolders,
  listConstellationLines,
  listFileShares,
  listPdfBookmarks,
  listStoragePools,
  listTimeCapsules,
  listUploadSessions,
  markTimeCapsuleOpened,
  purgeExpiredTrashRecords,
  purgeTrashRecords,
  recordPinFailSql,
  revokeDeviceRecord,
  revokeFileShare,
  revokeNonce,
  savePreferencesRecord,
  setPinHash,
  updateFileIndexedText,
  updateFileRecord,
  updateFolderRecord,
  updateNoteRecord,
  getStorageAccountById,
  getAppSetting,
  setAppSetting,
  updateUploadSessionStatusByUploadId,
  upsertDeviceRecord,
  upsertPdfBookmark,
  upsertUploadSession,
} from '../../shared/vaultRepository';
import {
  createEncryptedStorageAccount,
  isServiceError,
  listPublicStorageAccounts,
  removeStorageAccountSafe,
  testDraftStorageAccount,
  testSavedStorageAccount,
  updateEncryptedStorageAccount,
} from '../../shared/storageAccountService';
import {
  DEFAULT_ROUTING_CONFIG,
  ROUTING_SETTING_KEY,
  sanitizeRoutingConfig,
  selectUploadDestination,
  type UploadRoutingConfig,
} from '../../shared/storageRouting';
import {
  cancelTransferJob,
  createTransferJob,
  listPublicTransferJobs,
  pauseTransferJob,
  stepTransferJob,
} from '../../shared/transferJobService';
import {
  importOrphanObjects,
  scanStorageAccount,
  type ImportOrphanRequestItem,
} from '../../shared/storageScanService';
import {
  GOOGLE_OAUTH_NONCE_COOKIE,
  abortGoogleDriveResumableUpload,
  buildOAuthCallbackHtml,
  completeGoogleOAuthCallback,
  getGoogleOAuthSettings,
  initGoogleDriveResumableUpload,
  readGoogleDriveFile,
  saveGoogleOAuthSettings,
  startGoogleOAuthFlow,
  testGoogleDriveAccount,
  uploadGoogleDriveResumableChunk,
} from '../../shared/googleDriveService';

function readCookieValue(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function buildNonceCookie(value: string, maxAgeSeconds: number, isHttps: boolean): string {
  const attrs = [
    `${GOOGLE_OAUTH_NONCE_COOKIE}=${encodeURIComponent(value)}`,
    'HttpOnly',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Path=/api/google-drive/oauth/callback',
    `Max-Age=${maxAgeSeconds}`,
  ].filter(Boolean);
  return attrs.join('; ');
}

interface PagesEnv {
  DB?: SqlDatabase;
  [key: string]: unknown;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
  params: { path?: string | string[] };
}

let schemaReadyPromise: Promise<void> | null = null;

function toStringEnv(env: PagesEnv): EnvLike {
  const out: EnvLike = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function getD1Binding(env: PagesEnv): SqlDatabase | null {
  const candidate = env.DB;
  if (
    candidate &&
    typeof candidate.prepare === 'function' &&
    typeof candidate.batch === 'function'
  ) {
    return candidate;
  }
  return null;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getQuotaBytes(env: EnvLike): number {
  const n = Number(env.STORAGE_QUOTA_BYTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_QUOTA_BYTES;
}

function getBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

async function requireAuth(
  request: Request,
  secret: string,
  sql: SqlDatabase
): Promise<{ session: TokenPayload; token: string } | Response> {
  const token = getBearerToken(request);
  if (!token) {
    return jsonResponse({ error: 'লগইন সেশন পাওয়া যায়নি। আবার সিকিউরিটি পিন দিয়ে প্রবেশ করুন।' }, 401);
  }
  const session = await verifyTokenWeb(token, secret);
  if (!session) {
    return jsonResponse({ error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' }, 401);
  }
  if (session.nonce && (await isNonceRevoked(sql, session.nonce))) {
    return jsonResponse({ error: 'সেশনটি বাতিল করা হয়েছে। আবার লগইন করুন।' }, 401);
  }
  if (session.devId && (await isDeviceRevoked(sql, session.devId))) {
    return jsonResponse({ error: 'এই ডিভাইসটির প্রবেশাধিকার বাতিল করা হয়েছে।' }, 401);
  }
  return { session, token };
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function verifyCandidatePin(candidate: string, sql: SqlDatabase): Promise<boolean> {
  const pinHash = await getPinHash(sql);
  return verifyEdgePin(candidate, pinHash);
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env: rawEnv } = context;
  const env = toStringEnv(rawEnv);
  const d1 = getD1Binding(rawEnv);
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const segments = Array.isArray(context.params.path)
    ? context.params.path
    : typeof context.params.path === 'string' && context.params.path
    ? context.params.path.split('/')
    : [];
  const apiPath = `/${segments.join('/')}`;
  const quotaBytes = getQuotaBytes(env);
  const b2 = readB2Config(env);
  const aiAvailable = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');

  // Public health & config endpoints (work before D1/B2 binding)
  if (method === 'GET' && apiPath === '/health') {
    return jsonResponse({
      ok: true,
      service: 'meghjhanpi',
      runtime: 'cloudflare-pages',
      metadataBackend: d1 ? 'd1' : 'unconfigured',
    });
  }

  if (method === 'GET' && apiPath === '/config/public') {
    const missingB2Vars = b2 ? [] : getMissingB2Vars(env);
    return jsonResponse({
      defaultQuotaBytes: quotaBytes,
      aiSearchAvailable: aiAvailable,
      authMode: 'pin',
      storageBackend: b2 ? 'b2' : 'unconfigured',
      metadataBackend: d1 ? 'd1' : 'unconfigured',
      ...(missingB2Vars.length > 0 ? { missingB2Vars } : {}),
    });
  }

  if (!d1) {
    return jsonResponse(
      {
        error:
          'Cloudflare D1 ডেটাবেস (DB binding) যুক্ত করা হয়নি। wrangler.toml-এ database_id বসিয়ে D1 binding যুক্ত করুন এবং মাইগ্রেশন চালান।',
        metadataBackend: 'unconfigured',
      },
      503
    );
  }

  if (!b2) {
    const missingVars = getMissingB2Vars(env);
    const errorMsg =
      missingVars.length === 4
        ? 'Cloudflare-এর এই Deployment-এ ৪টি Backblaze B2 ভ্যারিয়েবল (B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME, B2_ENDPOINT) আসেনি। Settings-এ Save করার পর Deployments → Retry deployment দিন এবং Production সিলেক্ট করা আছে কি না দেখুন।'
        : missingVars.length > 0
        ? `নিচের Backblaze B2 ভ্যারিয়েবলগুলো পাওয়া যায়নি বা বানান ভুল আছে: ${missingVars.join(', ')}। নাম ঠিক করে Save ও Retry deployment দিন।`
        : 'B2_ENDPOINT সঠিক নয় (উদাহরণ: s3.us-west-004.backblazeb2.com)।';
    return jsonResponse({ error: errorMsg, missingB2Vars: missingVars }, 503);
  }

  const signingSecret = await deriveSigningSecretHex(env);

  try {
    if (!schemaReadyPromise) {
      schemaReadyPromise = ensureSchema(d1).catch((err) => {
        schemaReadyPromise = null;
        throw err;
      });
    }
    await schemaReadyPromise;

    // ============================================================
    // Phase 4: Google Drive OAuth Callback (CSRF state + nonce cookie)
    // ============================================================
    if (
      method === 'GET' &&
      (apiPath === '/google-drive/oauth/callback' || apiPath === '/google-drive/oauth/callback/')
    ) {
      const origin = url.origin;
      const isHttps = url.protocol === 'https:';
      const redirectUri = `${origin}/api/google-drive/oauth/callback`;
      const clearCookie = buildNonceCookie('', 0, isHttps);
      const oauthErr = url.searchParams.get('error');
      if (oauthErr) {
        return new Response(
          buildOAuthCallbackHtml({
            type: 'MJ_GDRIVE_OAUTH_ERROR',
            error: `Google অনুমোদন বাতিল হয়েছে: ${oauthErr}`,
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': clearCookie, 'Cache-Control': 'no-store' },
          }
        );
      }
      const code = url.searchParams.get('code') || '';
      const state = url.searchParams.get('state') || '';
      const cookieNonce = readCookieValue(request.headers.get('cookie'), GOOGLE_OAUTH_NONCE_COOKIE);
      const result = await completeGoogleOAuthCallback(d1, env.STORAGE_MASTER_KEY as string | undefined, {
        code,
        state,
        cookieNonce,
        redirectUri,
      });
      if (!result.ok) {
        return new Response(
          buildOAuthCallbackHtml({ type: 'MJ_GDRIVE_OAUTH_ERROR', error: result.error }),
          {
            status: result.status >= 500 ? 500 : 400,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': clearCookie, 'Cache-Control': 'no-store' },
          }
        );
      }
      await appendActivityRow(d1, {
        action: 'storage_pool_create',
        targetName: result.account.name,
        targetId: result.account.id,
        targetType: 'security',
        details: 'Google Drive OAuth সংযুক্ত হয়েছে (drive.file)',
      });
      return new Response(buildOAuthCallbackHtml({ type: 'MJ_GDRIVE_OAUTH_SUCCESS' }), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': clearCookie, 'Cache-Control': 'no-store' },
      });
    }

    // ============================================================
    // Public Signed Streaming Download (with HTTP Range support)
    // & Public Single-File Postcard Share View
    // ============================================================
    const publicDlMatch = apiPath.match(/^\/public\/download\/([^/]+)$/);
    if (publicDlMatch && method === 'GET') {
      const dlToken = decodeURIComponent(publicDlMatch[1]);
      const payload = await verifyDownloadTokenWeb(dlToken, signingSecret);
      if (!payload) {
        return jsonResponse({ error: 'ডাউনলোড লিংকের মেয়াদ শেষ হয়েছে বা লিংকটি অবৈধ।' }, 403);
      }
      if (payload.shareToken) {
        const share = await getFileShareByToken(d1, payload.shareToken);
        if (!share || share.revoked || Date.now() > Date.parse(share.expiresAt) || share.fileId !== payload.fileId) {
          return jsonResponse({ error: 'এই শেয়ার লিংকটি বাতিল বা মেয়াদোত্তীর্ণ হয়েছে।' }, 403);
        }
      }
      const file = await getFileRecord(d1, payload.fileId);
      if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
      const rangeHeader = request.headers.get('range');
      const isGdrive = file.storagePath.startsWith('gdrive:') && Boolean(file.storageId);
      const b2Res = isGdrive
        ? await readGoogleDriveFile(d1, env.STORAGE_MASTER_KEY as string | undefined, file.storageId!, file.storagePath, rangeHeader)
        : await b2GetObject(b2, file.storagePath, rangeHeader);
      if (!b2Res.ok && b2Res.status !== 206) {
        return jsonResponse({ error: isGdrive ? 'Google Drive-এ ফাইলটি পাওয়া যায়নি।' : 'Backblaze B2-তে ফাইলটি পাওয়া যায়নি।' }, 404);
      }
      const activeUnsafe = ACTIVE_UNSAFE_EXTENSIONS.includes(file.extension.toLowerCase());
      const forceDl = payload.download || url.searchParams.get('download') === '1' || activeUnsafe;
      const respHeaders = new Headers();
      respHeaders.set('Content-Type', activeUnsafe ? 'text/plain; charset=utf-8' : file.mimeType || 'application/octet-stream');
      respHeaders.set('X-Content-Type-Options', 'nosniff');
      respHeaders.set('Accept-Ranges', 'bytes');
      respHeaders.set(
        'Content-Disposition',
        `${forceDl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`
      );
      const contentLen = b2Res.headers.get('content-length');
      const contentRange = b2Res.headers.get('content-range');
      if (contentLen) respHeaders.set('Content-Length', contentLen);
      if (contentRange) respHeaders.set('Content-Range', contentRange);
      respHeaders.set('Cache-Control', 'private, max-age=300');
      return new Response(b2Res.body, {
        status: b2Res.status === 206 ? 206 : 200,
        headers: respHeaders,
      });
    }

    const publicShareMatch = apiPath.match(/^\/public\/share\/([^/]+)$/);
    if (publicShareMatch && method === 'GET') {
      const shareToken = decodeURIComponent(publicShareMatch[1]);
      if (!/^[a-fA-F0-9]{24,128}$/.test(shareToken)) {
        return jsonResponse({ error: 'শেয়ার লিংকটি সঠিক নয়।' }, 404);
      }
      const share = await getFileShareByToken(d1, shareToken);
      if (!share) return jsonResponse({ error: 'শেয়ার লিংকটি পাওয়া যায়নি।' }, 404);
      if (share.revoked) return jsonResponse({ error: 'এই শেয়ার লিংকটি বাতিল করা হয়েছে।', revoked: true }, 410);
      if (Date.now() > Date.parse(share.expiresAt)) {
        return jsonResponse({ error: 'এই শেয়ার লিংকের মেয়াদ শেষ হয়ে গেছে।', expired: true }, 410);
      }
      const file = await getFileRecord(d1, share.fileId);
      if (!file || file.trashed) {
        return jsonResponse({ error: 'শেয়ার করা ফাইলটি আর পাওয়া যাচ্ছে না।' }, 404);
      }
      const exp = Math.min(Date.now() + DOWNLOAD_TOKEN_TTL_MS, Date.parse(share.expiresAt));
      const previewToken = await signDownloadTokenWeb(
        { sub: 'download', fileId: file.id, download: false, exp, shareToken: share.token },
        signingSecret
      );
      const downloadToken = await signDownloadTokenWeb(
        { sub: 'download', fileId: file.id, download: true, exp, shareToken: share.token },
        signingSecret
      );
      return jsonResponse({
        share: {
          title: share.title,
          messageBn: share.messageBn,
          accentHex: share.accentHex,
          createdAt: share.createdAt,
          expiresAt: share.expiresAt,
        },
        file: {
          id: file.id,
          name: file.name,
          extension: file.extension,
          category: file.category,
          mimeType: file.mimeType,
          size: file.size,
        },
        previewUrl: `/api/public/download/${encodeURIComponent(previewToken)}`,
        downloadUrl: `/api/public/download/${encodeURIComponent(downloadToken)}`,
      });
    }

    // ============================================================
    // Authentication Routes (atomic D1 lockout counter)
    // ============================================================
    if (method === 'POST' && apiPath === '/auth/pin-login') {
      const body = await readJsonBody<{
        pin?: unknown;
        deviceLabel?: unknown;
        deviceType?: unknown;
        browser?: unknown;
        os?: unknown;
        deviceId?: unknown;
      }>(request);

      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      if (!isValidPinOrPassphrase(pin)) {
        return jsonResponse({ error: 'অনুগ্রহ করে ৪ থেকে ৬৪ অক্ষরের সঠিক সিকিউরিটি পিন বা পাসফ্রেজ লিখুন।' }, 400);
      }

      const clientIp = request.headers.get('cf-connecting-ip') || 'global';
      const lockKey = `${clientIp}:pin`;
      const nowMs = Date.now();
      const lockStatus = await checkPinLockSql(d1, lockKey, nowMs);
      if (lockStatus.locked) {
        return jsonResponse(
          { error: `অনেকবার ভুল পিন দেওয়া হয়েছে। অনুগ্রহ করে ${lockStatus.minutesLeft} মিনিট পর আবার চেষ্টা করুন।` },
          429
        );
      }

      const valid = await verifyCandidatePin(pin, d1);
      if (!valid) {
        const fail = await recordPinFailSql(d1, lockKey, MAX_PIN_FAILS, PIN_LOCK_DURATION_MS, nowMs);
        return jsonResponse(
          {
            error: fail.locked
              ? 'অনেকবার ভুল পিন দেওয়া হয়েছে। ১৫ মিনিটের জন্য লগইন বন্ধ করা হলো।'
              : `সিকিউরিটি পিন মেলেনি। আবার চেষ্টা করুন। (বাকি চেষ্টা: ${fail.remaining} বার)`,
          },
          401
        );
      }

      await clearPinLockSql(d1, lockKey);
      const nowIso = new Date().toISOString();
      const safeDevId =
        typeof body?.deviceId === 'string' && sanitizeId(body.deviceId) ? body.deviceId : generateId('dev');
      const devType: 'desktop' | 'mobile' | 'tablet' =
        body?.deviceType === 'mobile' || body?.deviceType === 'tablet' ? body.deviceType : 'desktop';

      await upsertDeviceRecord(d1, {
        id: safeDevId,
        ownerId: 'owner',
        deviceLabel: String(body?.deviceLabel || 'ব্যক্তিগত ডিভাইস').slice(0, 120),
        deviceType: devType,
        browser: String(body?.browser || 'Browser').slice(0, 80),
        os: String(body?.os || 'OS').slice(0, 80),
        revoked: false,
        lastSeenAt: nowIso,
        createdAt: nowIso,
      });

      await appendActivityRow(d1, {
        action: 'login',
        targetName: 'সিকিউরিটি পিন',
        targetType: 'security',
        details: String(body?.deviceLabel || 'পিন লগইন'),
      });

      const prefs = await getPreferencesRecord(d1, quotaBytes);
      const expiresAt = nowMs + SESSION_TTL_MS;
      const token = await signTokenWeb(
        { sub: 'owner', devId: safeDevId, exp: expiresAt, nonce: randomHex(12) },
        signingSecret
      );
      return jsonResponse({
        token,
        displayName: prefs.ownerDisplayName || 'মালিক',
        deviceId: safeDevId,
        expiresAt,
      });
    }

    // Verify Bearer session against D1 revoked_nonces & devices
    const authResult = await requireAuth(request, signingSecret, d1);
    if (authResult instanceof Response) return authResult;
    const { session } = authResult;

    if (method === 'POST' && apiPath === '/auth/logout') {
      if (session.nonce) {
        await revokeNonce(d1, session.nonce);
      }
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && apiPath === '/auth/change-pin') {
      const body = await readJsonBody<{ currentPin?: unknown; newPin?: unknown }>(request);
      if (typeof body?.currentPin !== 'string' || typeof body?.newPin !== 'string') {
        return jsonResponse({ error: 'বর্তমান এবং নতুন পিন লিখুন।' }, 400);
      }
      const pinCandidate = body.newPin.trim();
      if (!isValidPinOrPassphrase(pinCandidate)) {
        return jsonResponse({ error: 'নতুন পিন বা পাসফ্রেজ অবশ্যই ৪ থেকে ৬৪ অক্ষরের হতে হবে।' }, 400);
      }
      if (!(await verifyCandidatePin(body.currentPin.trim(), d1))) {
        return jsonResponse({ error: 'বর্তমান সিকিউরিটি পিন বা পাসফ্রেজ সঠিক নয়।' }, 401);
      }
      await setPinHash(d1, await hashPinWeb(pinCandidate));
      await appendActivityRow(d1, {
        action: 'pin_change',
        targetName: 'সিকিউরিটি পিন / পাসফ্রেজ',
        targetType: 'security',
        details: 'নতুন সিকিউরিটি পিন/পাসফ্রেজ সংরক্ষিত হয়েছে',
      });
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Vault State & Automatic One-Click B2 -> D1 Migration
    // ============================================================
    if (method === 'GET' && apiPath === '/vault/state') {
      const cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const expired = await purgeExpiredTrashRecords(d1, cutoffIso).catch(() => []);
      if (expired.length > 0) {
        await Promise.all(expired.map((f) => b2DeleteObject(b2, f.storagePath).catch(() => {})));
      }
      const state = await getVaultState(d1, quotaBytes);
      let migrationNeeded = null;
      const migrationDone = await getVaultMetaValue(d1, 'b2_migration_done').catch(() => null);
      if (!migrationDone && state.folders.length === 0 && state.files.length === 0 && state.notes.length === 0) {
        const d1Counts = await getVaultEntityCounts(d1).catch(() => ({
          folders: 0,
          files: 0,
          notes: 0,
          storagePools: 0,
        }));
        if (d1Counts.folders + d1Counts.files + d1Counts.notes + d1Counts.storagePools === 0) {
          const legacyDb = await b2ReadJson<Partial<VaultDb>>(b2, B2_DB_KEY).catch(() => null);
          migrationNeeded = detectUnimportedB2Migration(d1Counts, legacyDb);
        }
      }
      return jsonResponse({ ...state, ...(migrationNeeded ? { migrationNeeded } : {}) });
    }

    if (method === 'POST' && apiPath === '/vault/migration/import-b2') {
      const legacyDb = await b2ReadJson<Partial<VaultDb>>(b2, B2_DB_KEY).catch(() => null);
      if (!legacyDb) {
        return jsonResponse({ error: `B2 বাকেটে ${B2_DB_KEY} ফাইলটি পাওয়া যায়নি।` }, 404);
      }
      const summary = await importVaultJsonAdditive(d1, legacyDb, quotaBytes);
      await appendActivityRow(d1, {
        action: 'upload',
        targetName: B2_DB_KEY,
        targetType: 'security',
        details: `স্বয়ংক্রিয় D1 ইম্পোর্ট সম্পন্ন (${summary.files} ফাইল, ${summary.folders} খোপ, ${summary.notes} নোট যোগ হয়েছে)`,
      });
      return jsonResponse({ ok: true, imported: summary, preservedSourceKey: B2_DB_KEY });
    }

    // ============================================================
    // Folders CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/folders/starter') {
      const activeFolders = await listActiveFolders(d1);
      const existingNames = new Set(activeFolders.map((f) => f.name));
      const now = new Date().toISOString();
      const created: StoredFolder[] = [];
      for (const def of STARTER_FOLDER_DEFS) {
        if (existingNames.has(def.name)) continue;
        const fld: StoredFolder = {
          id: generateId('fld'),
          ownerId: 'owner',
          name: def.name,
          description: def.description,
          color: def.color,
          icon: def.icon,
          parentId: '',
          starred: false,
          trashed: false,
          createdAt: now,
          updatedAt: now,
        };
        await insertFolderRecord(d1, fld);
        created.push(fld);
      }
      if (created.length > 0) {
        await appendActivityRow(d1, {
          action: 'folder_create',
          targetName: `${created.length} টি প্রাথমিক খোপ`,
          targetType: 'folder',
          details: created.map((c) => c.name).join(', '),
        });
      }
      return jsonResponse({ created });
    }

    if (method === 'POST' && apiPath === '/vault/folders') {
      const body = await readJsonBody(request);
      const cleanName = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
      if (!cleanName) return jsonResponse({ error: 'খোপের একটি নাম লিখুন।' }, 400);
      const now = new Date().toISOString();
      const folder: StoredFolder = {
        id: generateId('fld'),
        ownerId: 'owner',
        name: cleanName,
        description: typeof body?.description === 'string' ? body.description.trim().slice(0, 400) || undefined : undefined,
        color: typeof body?.color === 'string' && ALLOWED_FOLDER_COLORS.includes(body.color) ? body.color : 'indigo',
        icon: typeof body?.icon === 'string' && ALLOWED_FOLDER_ICONS.includes(body.icon) ? body.icon : 'folder',
        parentId: typeof body?.parentId === 'string' ? body.parentId.slice(0, 128) : '',
        starred: false,
        trashed: false,
        createdAt: now,
        updatedAt: now,
      };
      await insertFolderRecord(d1, folder);
      await appendActivityRow(d1, {
        action: 'folder_create',
        targetName: folder.name,
        targetId: folder.id,
        targetType: 'folder',
      });
      return jsonResponse({ folder }, 201);
    }

    const folderMatch = apiPath.match(/^\/vault\/folders\/([^/]+)$/);
    if (folderMatch) {
      const id = sanitizeId(decodeURIComponent(folderMatch[1]));
      if (method === 'PATCH') {
        const folder = id ? await getFolderRecord(d1, id) : null;
        if (!folder) return jsonResponse({ error: 'খোপটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        const oldName = folder.name;
        if (typeof patch.name === 'string' && patch.name.trim()) folder.name = patch.name.trim().slice(0, 120);
        if (typeof patch.description === 'string') folder.description = patch.description.trim().slice(0, 400);
        if (typeof patch.color === 'string' && ALLOWED_FOLDER_COLORS.includes(patch.color)) folder.color = patch.color;
        if (typeof patch.icon === 'string' && ALLOWED_FOLDER_ICONS.includes(patch.icon)) folder.icon = patch.icon;
        if (typeof patch.parentId === 'string') folder.parentId = patch.parentId.slice(0, 128);
        if (typeof patch.starred === 'boolean') folder.starred = patch.starred;
        if (typeof patch.trashed === 'boolean') {
          folder.trashed = patch.trashed;
          folder.trashedAt = patch.trashed ? new Date().toISOString() : null;
        }
        folder.updatedAt = new Date().toISOString();

        await updateFolderRecord(d1, folder);
        if (typeof patch.name === 'string' && folder.name !== oldName) {
          await appendActivityRow(d1, {
            action: 'folder_rename',
            targetName: folder.name,
            targetId: folder.id,
            targetType: 'folder',
            details: `${oldName} থেকে পরিবর্তন`,
          });
        } else if (typeof patch.starred === 'boolean') {
          await appendActivityRow(d1, {
            action: patch.starred ? 'star' : 'unstar',
            targetName: folder.name,
            targetId: folder.id,
            targetType: 'folder',
          });
        } else if (typeof patch.trashed === 'boolean') {
          await appendActivityRow(d1, {
            action: patch.trashed ? 'delete' : 'restore',
            targetName: folder.name,
            targetId: folder.id,
            targetType: 'folder',
          });
        }
        return jsonResponse({ folder });
      }
      if (method === 'DELETE') {
        const removed = id ? await deleteFolderRecord(d1, id) : null;
        if (!removed) return jsonResponse({ error: 'খোপটি পাওয়া যায়নি।' }, 404);
        await appendActivityRow(d1, {
          action: 'folder_delete',
          targetName: removed.name,
          targetId: removed.id,
          targetType: 'folder',
        });
        return jsonResponse({ ok: true });
      }
    }

    // ============================================================
    // Files Upload / Inline Text / Content / CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/files/upload') {
      const contentLen = Number(request.headers.get('content-length') || 0);
      if (!request.body) {
        return jsonResponse({ error: 'ফাঁকা ফাইল আপলোড করা যাবে না।' }, 400);
      }

      const rawName = decodeURIComponent(request.headers.get('x-file-name') || 'file');
      const rawOriginal = decodeURIComponent(request.headers.get('x-original-name') || rawName);
      const folderId = (request.headers.get('x-folder-id') || '').slice(0, 128);
      const mimeType = (request.headers.get('x-mime-type') || 'application/octet-stream').slice(0, 128);
      const widthHdr = Number(request.headers.get('x-image-width') || 0);
      const heightHdr = Number(request.headers.get('x-image-height') || 0);
      const sizeHdr = Number(request.headers.get('x-file-size') || contentLen || 0);

      const fileId = generateId('fil');
      const safeDiskName = safeFileName(rawName);
      const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;

      // Stream directly to B2 with UNSIGNED-PAYLOAD — never buffer or SHA-256 hash in Worker memory
      await b2PutObjectStream(
        b2,
        storagePath,
        request.body as ReadableStream<Uint8Array>,
        mimeType,
        sizeHdr > 0 ? sizeHdr : undefined
      );
      const extension = getExt(rawName);
      const now = new Date().toISOString();
      const validFolderId = folderId && (await folderExists(d1, folderId)) ? folderId : '';

      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: rawName.trim().slice(0, 255) || safeDiskName,
        originalName: rawOriginal.trim().slice(0, 255) || safeDiskName,
        storagePath,
        mimeType,
        extension,
        category: classifyExt(mimeType, extension),
        size: sizeHdr > 0 ? Math.round(sizeHdr) : 0,
        folderId: validFolderId,
        starred: false,
        trashed: false,
        tags: [],
        width: widthHdr > 0 && widthHdr < 50000 ? Math.round(widthHdr) : undefined,
        height: heightHdr > 0 && heightHdr < 50000 ? Math.round(heightHdr) : undefined,
        storageId: 'acct_primary_b2',
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      await insertFileRecord(d1, item);
      await appendActivityRow(d1, {
        action: 'upload',
        targetName: item.name,
        targetId: item.id,
        targetType: 'file',
      });
      return jsonResponse({ file: item }, 201);
    }

    // ============================================================
    // Proxy-Streamed Multipart Uploads (NO bucket CORS required,
    // 16 MiB–90 MiB parts, NO 90 MB / 500 MB file-size limit)
    // ============================================================
    const isValidMultipartPath = (p: string): boolean =>
      p.startsWith(B2_FILES_PREFIX) && !p.includes('..') && !p.includes('\\') && p.length <= 512;

    if (method === 'GET' && apiPath === '/vault/storage/cors-config') {
      const originHeader = request.headers.get('origin') || '';
      const derivedOrigin = originHeader || `${url.protocol}//${url.host}`;
      return jsonResponse({
        configured: true,
        bucket: b2.bucket,
        endpoint: b2.host,
        rules: buildB2CorsRules([
          derivedOrigin,
          'https://megh-zhapi.pages.dev',
          'http://localhost:3000',
        ]),
      });
    }

    if (method === 'GET' && apiPath === '/vault/files/multipart/sessions') {
      const all = await listUploadSessions(d1);
      const sessions = all.filter((s) => s.status === 'active' || s.status === 'paused');
      return jsonResponse({ sessions });
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/init') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const size = Number(body.size || 0);
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.slice(0, 128) : 'application/octet-stream';
      const folderId = typeof body.folderId === 'string' ? body.folderId.slice(0, 128) : '';
      if (!rawName || !Number.isFinite(size) || size <= 0) {
        return jsonResponse({ error: 'সঠিক ফাইলের নাম ও আকার দিন।' }, 400);
      }
      const plan = computeMultipartPlan(size);
      const fileId = generateId('fil');
      const safeDiskName = safeFileName(rawName);
      const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;
      const uploadId = await b2CreateMultipartUpload(b2, storagePath, mimeType);
      const now = new Date().toISOString();
      await upsertUploadSession(d1, {
        id: fileId,
        storageId: 'acct_primary_b2',
        storagePath,
        uploadId,
        fileName: rawName.slice(0, 255),
        mimeType,
        totalSize: size,
        partSize: plan.partSize,
        totalParts: plan.totalParts,
        partsJson: '[]',
        folderId,
        status: 'active',
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      }).catch(() => undefined);
      return jsonResponse({
        mode: 'proxy-multipart',
        fileId,
        uploadId,
        storagePath,
        partSize: plan.partSize,
        totalParts: plan.totalParts,
      });
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/upload-part') {
      const storagePath = url.searchParams.get('storagePath') || '';
      const uploadId = (url.searchParams.get('uploadId') || '').trim();
      const partNumber = Math.floor(Number(url.searchParams.get('partNumber') || 0));
      const contentLenHeader = Number(request.headers.get('content-length') || 0);
      if (!isValidMultipartPath(storagePath) || !uploadId || partNumber < 1 || partNumber > 10000) {
        return jsonResponse({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' }, 400);
      }
      if (!request.body) {
        return jsonResponse({ error: 'ফাঁকা খণ্ড আপলোড করা যাবে না।' }, 400);
      }
      const uploaded = await b2UploadPartStream(
        b2,
        storagePath,
        uploadId,
        partNumber,
        request.body as ReadableStream<Uint8Array>,
        contentLenHeader > 0 ? contentLenHeader : undefined
      );
      return jsonResponse({ partNumber: uploaded.partNumber, etag: uploaded.etag });
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/sign-part') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
      const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
      const partNumber = Math.floor(Number(body.partNumber || 0));
      if (!isValidMultipartPath(storagePath) || !uploadId || partNumber < 1 || partNumber > 10000) {
        return jsonResponse({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' }, 400);
      }
      const expiresIn = 900;
      const presignedUrl = await b2PresignPartUpload(b2, storagePath, uploadId, partNumber, expiresIn);
      return jsonResponse({ url: presignedUrl, partNumber, expiresIn });
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/list-parts') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
      const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
      if (!isValidMultipartPath(storagePath) || !uploadId) {
        return jsonResponse({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' }, 400);
      }
      const parts = await b2ListParts(b2, storagePath, uploadId);
      return jsonResponse({ parts });
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/complete') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
      const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
      const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const rawOriginal = typeof body.originalName === 'string' ? body.originalName.trim() : rawName;
      const folderId = typeof body.folderId === 'string' ? body.folderId.slice(0, 128) : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.slice(0, 128) : 'application/octet-stream';
      const size = Math.max(0, Math.round(Number(body.size || 0)));
      const widthVal = Number(body.width || 0);
      const heightVal = Number(body.height || 0);
      const rawParts = Array.isArray(body.parts) ? body.parts : [];
      const parts: B2MultipartPart[] = rawParts
        .map((p) => {
          const obj = (p || {}) as Record<string, unknown>;
          return {
            partNumber: Math.floor(Number(obj.partNumber || 0)),
            etag: typeof obj.etag === 'string' ? obj.etag.trim().replace(/^"|"$/g, '') : '',
          };
        })
        .filter((p) => p.partNumber >= 1 && p.partNumber <= 10000 && Boolean(p.etag));

      if (!fileId || !isValidMultipartPath(storagePath) || !uploadId || !rawName || parts.length === 0) {
        return jsonResponse({ error: 'মাল্টিপার্ট সম্পন্ন করার তথ্য অসম্পূর্ণ।' }, 400);
      }

      await b2CompleteMultipartUpload(b2, storagePath, uploadId, parts);

      const extension = getExt(rawName);
      const now = new Date().toISOString();
      const validFolderId = folderId && (await folderExists(d1, folderId)) ? folderId : '';
      const safeDiskName = safeFileName(rawName);

      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: rawName.slice(0, 255) || safeDiskName,
        originalName: rawOriginal.slice(0, 255) || safeDiskName,
        storagePath,
        mimeType,
        extension,
        category: classifyExt(mimeType, extension),
        size,
        folderId: validFolderId,
        starred: false,
        trashed: false,
        tags: [],
        width: widthVal > 0 && widthVal < 50000 ? Math.round(widthVal) : undefined,
        height: heightVal > 0 && heightVal < 50000 ? Math.round(heightVal) : undefined,
        storageId: 'acct_primary_b2',
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      await insertFileRecord(d1, item);
      await updateUploadSessionStatusByUploadId(d1, uploadId, 'completed').catch(() => undefined);
      await appendActivityRow(d1, {
        action: 'upload',
        targetName: item.name,
        targetId: item.id,
        targetType: 'file',
        details: 'খণ্ডে খণ্ডে স্ট্রিমিং B2 আপলোড',
      });
      return jsonResponse({ file: item }, 201);
    }

    if (method === 'POST' && apiPath === '/vault/files/multipart/abort') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
      const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
      if (!isValidMultipartPath(storagePath) || !uploadId) {
        return jsonResponse({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' }, 400);
      }
      await b2AbortMultipartUpload(b2, storagePath, uploadId);
      await updateUploadSessionStatusByUploadId(d1, uploadId, 'aborted').catch(() => undefined);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && apiPath === '/vault/files/text') {
      const body = await readJsonBody<{ name?: unknown; content?: unknown; folderId?: unknown }>(request);
      const rawName = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : '';
      const rawContent = typeof body?.content === 'string' ? body.content : '';
      if (!rawName) return jsonResponse({ error: 'ফাইলের একটি নাম দিন।' }, 400);

      const finalName = rawName.includes('.') ? rawName : `${rawName}.txt`;
      const bytes = new TextEncoder().encode(rawContent);
      const fileId = generateId('fil');
      const safeDiskName = safeFileName(finalName);
      const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;
      const ext = getExt(finalName);
      const mimeType = ext === 'md' ? 'text/markdown' : 'text/plain';

      await b2PutObject(b2, storagePath, bytes, mimeType);
      const now = new Date().toISOString();
      const validFolderId =
        typeof body?.folderId === 'string' && body.folderId && (await folderExists(d1, body.folderId))
          ? body.folderId
          : '';
      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: finalName,
        originalName: finalName,
        storagePath,
        mimeType,
        extension: ext,
        category: 'document',
        size: bytes.byteLength,
        folderId: validFolderId,
        starred: false,
        trashed: false,
        tags: ['নোট'],
        checksum: await computeSha256Hex(bytes),
        storageId: 'acct_primary_b2',
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      await insertFileRecord(d1, item);
      await appendActivityRow(d1, {
        action: 'upload',
        targetName: item.name,
        targetId: item.id,
        targetType: 'file',
        details: 'নতুন টেক্সট ফাইল তৈরি',
      });
      return jsonResponse({ file: item }, 201);
    }

    const fileDlUrlMatch = apiPath.match(/^\/vault\/files\/([^/]+)\/download-url$/);
    if (fileDlUrlMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(fileDlUrlMatch[1]));
      const file = id ? await getFileRecord(d1, id) : null;
      if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
      const body = (await readJsonBody<{ download?: unknown }>(request)) || {};
      const download = Boolean(body.download);
      const exp = Date.now() + DOWNLOAD_TOKEN_TTL_MS;
      const dlToken = await signDownloadTokenWeb(
        { sub: 'download', fileId: file.id, download, exp },
        signingSecret
      );
      return jsonResponse({
        url: `/api/public/download/${encodeURIComponent(dlToken)}`,
        expiresAt: exp,
      });
    }

    const fileIndexTextMatch = apiPath.match(/^\/vault\/files\/([^/]+)\/index-text$/);
    if (fileIndexTextMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(fileIndexTextMatch[1]));
      const file = id ? await getFileRecord(d1, id) : null;
      if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
      const body = (await readJsonBody<{ text?: unknown }>(request)) || {};
      const text = typeof body.text === 'string' ? body.text : '';
      await updateFileIndexedText(d1, file.id, text);
      return jsonResponse({ ok: true, fileId: file.id, indexedLength: text.trim().length });
    }

    const fileContentMatch = apiPath.match(/^\/vault\/files\/([^/]+)\/content$/);
    if (fileContentMatch && method === 'GET') {
      const id = sanitizeId(decodeURIComponent(fileContentMatch[1]));
      const file = id ? await getFileRecord(d1, id) : null;
      if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
      const rangeHeader = request.headers.get('range');
      const isGdrive = file.storagePath.startsWith('gdrive:') && Boolean(file.storageId);
      const b2Res = isGdrive
        ? await readGoogleDriveFile(d1, env.STORAGE_MASTER_KEY as string | undefined, file.storageId!, file.storagePath, rangeHeader)
        : await b2GetObject(b2, file.storagePath, rangeHeader);
      if (!b2Res.ok && b2Res.status !== 206) {
        return jsonResponse({ error: isGdrive ? 'Google Drive-এ ফাইলটি পাওয়া যায়নি।' : 'Backblaze B2-তে ফাইলটি পাওয়া যায়নি।' }, 404);
      }
      const activeUnsafe = ACTIVE_UNSAFE_EXTENSIONS.includes(file.extension.toLowerCase());
      const download = url.searchParams.get('download') === '1';
      const respHeaders = new Headers();
      respHeaders.set('Content-Type', activeUnsafe ? 'text/plain; charset=utf-8' : file.mimeType || 'application/octet-stream');
      respHeaders.set('X-Content-Type-Options', 'nosniff');
      respHeaders.set('Accept-Ranges', 'bytes');
      respHeaders.set(
        'Content-Disposition',
        `${activeUnsafe || download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`
      );
      const contentLen = b2Res.headers.get('content-length');
      const contentRange = b2Res.headers.get('content-range');
      if (contentLen) respHeaders.set('Content-Length', contentLen);
      if (contentRange) respHeaders.set('Content-Range', contentRange);
      respHeaders.set('Cache-Control', 'private, max-age=300');
      return new Response(b2Res.body, {
        status: b2Res.status === 206 ? 206 : 200,
        headers: respHeaders,
      });
    }

    if (method === 'POST' && apiPath === '/vault/files/bulk-move') {
      const body = await readJsonBody<{ fileIds?: unknown; targetFolderId?: unknown }>(request);
      if (!Array.isArray(body?.fileIds)) return jsonResponse({ error: 'ফাইলের তালিকা সঠিক নয়।' }, 400);
      const validIds = body.fileIds
        .map((id) => (typeof id === 'string' ? sanitizeId(id) : null))
        .filter((id): id is string => Boolean(id));
      const dest = typeof body.targetFolderId === 'string' ? body.targetFolderId.slice(0, 128) : '';
      const moved = await bulkMoveFileRecords(d1, validIds, dest);
      if (moved > 0) {
        await appendActivityRow(d1, { action: 'move', targetName: `${moved} টি ফাইল`, targetType: 'file' });
      }
      return jsonResponse({ ok: true, moved });
    }

    if (method === 'POST' && apiPath === '/vault/files/bulk-trash') {
      const body = await readJsonBody<{ fileIds?: unknown }>(request);
      if (!Array.isArray(body?.fileIds)) return jsonResponse({ error: 'ফাইলের তালিকা সঠিক নয়।' }, 400);
      const validIds = body.fileIds
        .map((id) => (typeof id === 'string' ? sanitizeId(id) : null))
        .filter((id): id is string => Boolean(id));
      const count = await bulkTrashFileRecords(d1, validIds);
      if (count > 0) {
        await appendActivityRow(d1, { action: 'delete', targetName: `${count} টি ফাইল`, targetType: 'file' });
      }
      return jsonResponse({ ok: true, count });
    }

    const fileMatch = apiPath.match(/^\/vault\/files\/([^/]+)$/);
    if (fileMatch) {
      const id = sanitizeId(decodeURIComponent(fileMatch[1]));
      if (method === 'PATCH') {
        const file = id ? await getFileRecord(d1, id) : null;
        if (!file) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        const oldName = file.name;
        if (typeof patch.name === 'string' && patch.name.trim()) file.name = patch.name.trim().slice(0, 255);
        if (typeof patch.folderId === 'string') file.folderId = patch.folderId.slice(0, 128);
        if (typeof patch.starred === 'boolean') file.starred = patch.starred;
        if (typeof patch.trashed === 'boolean') {
          file.trashed = patch.trashed;
          file.trashedAt = patch.trashed ? new Date().toISOString() : null;
        }
        if (Array.isArray(patch.tags)) {
          file.tags = patch.tags
            .slice(0, 12)
            .map((t) => String(t).trim().slice(0, 40))
            .filter(Boolean);
        }
        if (typeof patch.description === 'string') file.description = patch.description.trim().slice(0, 600);
        if (typeof patch.offlinePinned === 'boolean') file.offlinePinned = patch.offlinePinned;
        if (typeof patch.capturedAt === 'string') {
          const dt = new Date(patch.capturedAt);
          file.capturedAt = Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
        }
        if (typeof patch.width === 'number' && Number.isFinite(patch.width) && patch.width > 0) {
          file.width = Math.min(32768, Math.round(patch.width));
        }
        if (typeof patch.height === 'number' && Number.isFinite(patch.height) && patch.height > 0) {
          file.height = Math.min(32768, Math.round(patch.height));
        }
        if (
          typeof patch.thumbDataUrl === 'string' &&
          patch.thumbDataUrl.length <= 120_000 &&
          /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(patch.thumbDataUrl)
        ) {
          file.thumbDataUrl = patch.thumbDataUrl;
        }
        if (typeof patch.dominantColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.dominantColor)) {
          file.dominantColor = patch.dominantColor;
        }
        file.updatedAt = new Date().toISOString();

        await updateFileRecord(d1, file);
        if (typeof patch.name === 'string' && file.name !== oldName) {
          await appendActivityRow(d1, {
            action: 'rename',
            targetName: file.name,
            targetId: file.id,
            targetType: 'file',
            details: `${oldName} থেকে পরিবর্তন`,
          });
        } else if (typeof patch.starred === 'boolean') {
          await appendActivityRow(d1, {
            action: patch.starred ? 'star' : 'unstar',
            targetName: file.name,
            targetId: file.id,
            targetType: 'file',
          });
        } else if (typeof patch.trashed === 'boolean') {
          await appendActivityRow(d1, {
            action: patch.trashed ? 'delete' : 'restore',
            targetName: file.name,
            targetId: file.id,
            targetType: 'file',
          });
        }
        return jsonResponse({ file });
      }
      if (method === 'DELETE') {
        const removed = id ? await getFileRecord(d1, id) : null;
        if (!removed) return jsonResponse({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
        await deleteFileRecord(d1, removed.id);
        await b2DeleteObject(b2, removed.storagePath).catch(() => {});
        await appendActivityRow(d1, {
          action: 'permanent_delete',
          targetName: removed.name,
          targetId: removed.id,
          targetType: 'file',
        });
        return jsonResponse({ ok: true });
      }
    }

    if (method === 'POST' && apiPath === '/vault/trash/empty') {
      const trashedFiles = await purgeTrashRecords(d1);
      await Promise.all(trashedFiles.map((f) => b2DeleteObject(b2, f.storagePath).catch(() => {})));
      await appendActivityRow(d1, {
        action: 'permanent_delete',
        targetName: `${trashedFiles.length} টি আইটেম`,
        targetType: 'file',
        details: 'ফেলে রাখা অংশ খালি করা হয়েছে',
      });
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Quick Notes CRUD
    // ============================================================
    if (method === 'POST' && apiPath === '/vault/notes') {
      const body = await readJsonBody(request);
      const cleanTitle = typeof body?.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const cleanContent = typeof body?.content === 'string' ? body.content.trim().slice(0, 4000) : '';
      if (!cleanTitle && !cleanContent) {
        return jsonResponse({ error: 'নোটের শিরোনাম বা লেখা লিখুন।' }, 400);
      }
      const now = new Date().toISOString();
      const note: StoredQuickNote = {
        id: generateId('not'),
        ownerId: 'owner',
        title: cleanTitle || 'শিরোনামহীন নোট',
        content: cleanContent,
        color: typeof body?.color === 'string' && ALLOWED_NOTE_COLORS.includes(body.color) ? body.color : 'indigo',
        pinned: Boolean(body?.pinned),
        createdAt: now,
        updatedAt: now,
      };
      await insertNoteRecord(d1, note);
      await appendActivityRow(d1, {
        action: 'note_create',
        targetName: note.title,
        targetId: note.id,
        targetType: 'note',
      });
      return jsonResponse({ note }, 201);
    }

    const noteMatch = apiPath.match(/^\/vault\/notes\/([^/]+)$/);
    if (noteMatch) {
      const id = sanitizeId(decodeURIComponent(noteMatch[1]));
      if (method === 'PATCH') {
        const note = id ? await getNoteRecord(d1, id) : null;
        if (!note) return jsonResponse({ error: 'নোটটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody(request)) || {};
        if (typeof patch.title === 'string') note.title = patch.title.trim().slice(0, 140) || 'শিরোনামহীন নোট';
        if (typeof patch.content === 'string') note.content = patch.content.trim().slice(0, 4000);
        if (typeof patch.color === 'string' && ALLOWED_NOTE_COLORS.includes(patch.color)) note.color = patch.color;
        if (typeof patch.pinned === 'boolean') note.pinned = patch.pinned;
        note.updatedAt = new Date().toISOString();
        await updateNoteRecord(d1, note);
        await appendActivityRow(d1, {
          action: 'note_update',
          targetName: note.title,
          targetId: note.id,
          targetType: 'note',
        });
        return jsonResponse({ note });
      }
      if (method === 'DELETE') {
        const removed = id ? await deleteNoteRecord(d1, id) : null;
        if (!removed) return jsonResponse({ error: 'নোটটি পাওয়া যায়নি।' }, 404);
        await appendActivityRow(d1, {
          action: 'note_delete',
          targetName: removed.title,
          targetId: removed.id,
          targetType: 'note',
        });
        return jsonResponse({ ok: true });
      }
    }

    // ============================================================
    // Activities / Preferences / Devices
    // ============================================================
    if (method === 'DELETE' && apiPath === '/vault/activities') {
      await clearActivitiesRows(d1);
      return jsonResponse({ ok: true });
    }

    if (method === 'PATCH' && apiPath === '/vault/preferences') {
      const prefs = await getPreferencesRecord(d1, quotaBytes);
      const patch = (await readJsonBody(request)) || {};
      if (patch.theme === 'dark' || patch.theme === 'light') prefs.theme = patch.theme;
      if (patch.defaultView === 'grid' || patch.defaultView === 'list' || patch.defaultView === 'mosaic') {
        prefs.defaultView = patch.defaultView;
      }
      if (typeof patch.aiSearchConsent === 'boolean') prefs.aiSearchConsent = patch.aiSearchConsent;
      if (patch.autoLockMinutes === 0 || patch.autoLockMinutes === 5 || patch.autoLockMinutes === 15 || patch.autoLockMinutes === 30) {
        prefs.autoLockMinutes = patch.autoLockMinutes;
      }
      if (typeof patch.ownerDisplayName === 'string' && patch.ownerDisplayName.trim()) {
        prefs.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 120);
      }
      if (patch.fontChoice === 'shishir' || patch.fontChoice === 'hind' || patch.fontChoice === 'serif') {
        prefs.fontChoice = patch.fontChoice;
      }
      prefs.updatedAt = new Date().toISOString();
      await savePreferencesRecord(d1, prefs);
      return jsonResponse({ preferences: prefs });
    }

    const deviceRevokeMatch = apiPath.match(/^\/vault\/devices\/([^/]+)\/revoke$/);
    if (deviceRevokeMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(deviceRevokeMatch[1]));
      const revoked = id ? await revokeDeviceRecord(d1, id) : false;
      if (!revoked) return jsonResponse({ error: 'ডিভাইসটি পাওয়া যায়নি।' }, 404);
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Phase 1 Real Features: Postcard Shares, Time Capsules,
    // Constellation Lines & PDF Bookmarks (all stored in D1)
    // ============================================================
    if (method === 'GET' && apiPath === '/vault/shares') {
      const shares = await listFileShares(d1);
      return jsonResponse({ shares });
    }

    if (method === 'POST' && apiPath === '/vault/shares') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
      const file = fileId ? await getFileRecord(d1, fileId) : null;
      if (!file || file.trashed) {
        return jsonResponse({ error: 'শেয়ার করার জন্য একটি বৈধ ফাইল নির্বাচন করুন।' }, 400);
      }
      const rawDays = Number(body.expiryDays || 7);
      const expiryDays = rawDays === 1 ? 1 : rawDays === 30 ? 30 : 7;
      const now = new Date();
      const expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
      const accentHex =
        typeof body.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentHex)
          ? body.accentHex
          : '#5FC9BC';
      const share: StoredFileShare = {
        id: generateId('shr'),
        token: randomHex(24), // 192-bit random unguessable token
        fileId: file.id,
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 140) : file.name,
        messageBn:
          typeof body.messageBn === 'string' && body.messageBn.trim()
            ? body.messageBn.trim().slice(0, 600)
            : 'মেঘঝাঁপি থেকে পাঠানো একটি স্মৃতি।',
        accentHex,
        createdAt: now.toISOString(),
        expiresAt,
        revoked: false,
      };
      await insertFileShare(d1, share);
      await appendActivityRow(d1, {
        action: 'upload',
        targetName: file.name,
        targetId: share.id,
        targetType: 'file',
        details: `পোস্টকার্ড শেয়ার লিংক তৈরি (${expiryDays} দিন মেয়াদ)`,
      });
      return jsonResponse({ share, publicPath: `/?share=${share.token}` }, 201);
    }

    const shareRevokeMatch = apiPath.match(/^\/vault\/shares\/([^/]+)\/revoke$/);
    if (shareRevokeMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(shareRevokeMatch[1]));
      const ok = id ? await revokeFileShare(d1, id) : false;
      if (!ok) return jsonResponse({ error: 'শেয়ার লিংকটি পাওয়া যায়নি।' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && apiPath === '/vault/capsules') {
      const rawCapsules = await listTimeCapsules(d1);
      const nowMs = Date.now();
      return jsonResponse({ capsules: rawCapsules.map((c) => redactTimeCapsule(c, nowMs)) });
    }

    if (method === 'POST' && apiPath === '/vault/capsules') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const letter = typeof body.letter === 'string' ? body.letter.trim().slice(0, 5000) : '';
      const unlockDateIso = typeof body.unlockDateIso === 'string' ? body.unlockDateIso.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(unlockDateIso)) {
        return jsonResponse({ error: 'খোলার একটি সঠিক তারিখ (YYYY-MM-DD) দিন।' }, 400);
      }
      if (!title && !letter) {
        return jsonResponse({ error: 'সিন্দুকের নাম বা চিঠির লেখা লিখুন।' }, 400);
      }
      const rawFileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
      const fileIds: string[] = [];
      for (const rawId of rawFileIds.slice(0, 20)) {
        if (typeof rawId !== 'string') continue;
        const cleanId = sanitizeId(rawId);
        if (!cleanId) continue;
        const exists = await getFileRecord(d1, cleanId);
        if (exists && !exists.trashed && !fileIds.includes(cleanId)) fileIds.push(cleanId);
      }
      const capsule: StoredTimeCapsule = {
        id: generateId('cap'),
        title: title || 'ভবিষ্যতের চিঠি',
        letter,
        fileIds,
        unlockDateIso,
        createdAt: new Date().toISOString(),
        openedAt: null,
      };
      await insertTimeCapsule(d1, capsule);
      return jsonResponse({ capsule: redactTimeCapsule(capsule) }, 201);
    }

    const capsuleOpenMatch = apiPath.match(/^\/vault\/capsules\/([^/]+)\/open$/);
    if (capsuleOpenMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(capsuleOpenMatch[1]));
      const capsule = id ? await getTimeCapsuleById(d1, id) : null;
      if (!capsule) return jsonResponse({ error: 'সময়-সিন্দুকটি পাওয়া যায়নি।' }, 404);
      if (!isCapsuleUnlockDateReached(capsule.unlockDateIso)) {
        return jsonResponse({ error: 'খোলার তারিখ এখনো আসেনি — সিন্দুকটি সিল করা আছে।' }, 403);
      }
      const openedAt = capsule.openedAt || new Date().toISOString();
      if (!capsule.openedAt) await markTimeCapsuleOpened(d1, capsule.id, openedAt);
      return jsonResponse({ capsule: redactTimeCapsule({ ...capsule, openedAt }) });
    }

    const capsuleMatch = apiPath.match(/^\/vault\/capsules\/([^/]+)$/);
    if (capsuleMatch && method === 'DELETE') {
      const id = sanitizeId(decodeURIComponent(capsuleMatch[1]));
      const ok = id ? await deleteTimeCapsule(d1, id) : false;
      if (!ok) return jsonResponse({ error: 'সময়-সিন্দুকটি পাওয়া যায়নি।' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && apiPath === '/vault/constellations') {
      const lines = await listConstellationLines(d1);
      return jsonResponse({ lines });
    }

    if (method === 'POST' && apiPath === '/vault/constellations') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const fromId = typeof body.fromId === 'string' ? body.fromId.trim().slice(0, 128) : '';
      const toId = typeof body.toId === 'string' ? body.toId.trim().slice(0, 128) : '';
      const fromLabel = typeof body.fromLabel === 'string' ? body.fromLabel.trim().slice(0, 160) : '';
      const toLabel = typeof body.toLabel === 'string' ? body.toLabel.trim().slice(0, 160) : '';
      if (!fromId || !toId || fromId === toId) {
        return jsonResponse({ error: 'দুটি আলাদা তারা নির্বাচন করুন।' }, 400);
      }
      const line: StoredConstellationLine = {
        id: generateId('cst'),
        name:
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim().slice(0, 160)
            : `${fromLabel} ↔ ${toLabel}`.slice(0, 160),
        fromId,
        toId,
        fromLabel: fromLabel || fromId,
        toLabel: toLabel || toId,
        createdAt: new Date().toISOString(),
      };
      await insertConstellationLine(d1, line);
      return jsonResponse({ line }, 201);
    }

    if (method === 'DELETE' && apiPath === '/vault/constellations') {
      await clearConstellationLines(d1);
      return jsonResponse({ ok: true });
    }

    const constellationMatch = apiPath.match(/^\/vault\/constellations\/([^/]+)$/);
    if (constellationMatch && method === 'DELETE') {
      const id = sanitizeId(decodeURIComponent(constellationMatch[1]));
      const ok = id ? await deleteConstellationLine(d1, id) : false;
      if (!ok) return jsonResponse({ error: 'সংগ্রহটি পাওয়া যায়নি।' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && apiPath === '/vault/bookmarks') {
      const bookmarks = await listPdfBookmarks(d1);
      return jsonResponse({ bookmarks });
    }

    if (method === 'POST' && apiPath === '/vault/bookmarks') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
      const pageNumber = Math.max(1, Math.min(100000, Math.round(Number(body.pageNumber || 1))));
      if (!fileId) return jsonResponse({ error: 'একটি PDF ফাইল নির্বাচন করুন।' }, 400);
      const file = await getFileRecord(d1, fileId);
      if (!file || file.trashed) return jsonResponse({ error: 'নির্বাচিত PDF ফাইলটি পাওয়া যায়নি।' }, 404);
      const saved = await upsertPdfBookmark(d1, {
        id: generateId('bmk'),
        fileId: file.id,
        pageNumber,
        noteBn:
          typeof body.noteBn === 'string' && body.noteBn.trim()
            ? body.noteBn.trim().slice(0, 300)
            : `পৃষ্ঠা ${pageNumber}`,
        createdAt: new Date().toISOString(),
      });
      return jsonResponse({ bookmark: saved }, 201);
    }

    const bookmarkMatch = apiPath.match(/^\/vault\/bookmarks\/([^/]+)$/);
    if (bookmarkMatch && method === 'DELETE') {
      const id = sanitizeId(decodeURIComponent(bookmarkMatch[1]));
      const ok = id ? await deletePdfBookmark(d1, id) : false;
      if (!ok) return jsonResponse({ error: 'বুকমার্কটি পাওয়া যায়নি।' }, 404);
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Multi-Storage Pools (preserved intact; UI hidden behind flag)
    // ============================================================
    const MAX_POOL_QUOTA = 100 * 1024 * 1024 * 1024 * 1024;
    const MIN_POOL_QUOTA = 1024 * 1024;
    const cleanPrefix = (raw: unknown): string | undefined => {
      if (typeof raw !== 'string') return undefined;
      const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 24);
      return cleaned || undefined;
    };
    const clampQuota = (raw: unknown, fallback: number): number => {
      const n = Number(raw);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(MIN_POOL_QUOTA, Math.min(MAX_POOL_QUOTA, Math.round(n)));
    };

    // ============================================================
    // Phase 2 Storage Core: Encrypted S3-Compatible Accounts
    // ============================================================
    if (method === 'GET' && apiPath === '/storage-accounts') {
      const payload = await listPublicStorageAccounts(d1, b2, env.STORAGE_MASTER_KEY, quotaBytes);
      return jsonResponse(payload);
    }

    if (method === 'POST' && apiPath === '/storage-accounts/test-draft') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const result = await testDraftStorageAccount(body);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    if (method === 'POST' && apiPath === '/storage-accounts') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const result = await createEncryptedStorageAccount(d1, env.STORAGE_MASTER_KEY, body);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      await appendActivityRow(d1, {
        action: 'storage_pool_create',
        targetName: result.account.name,
        targetId: result.account.id,
        targetType: 'security',
        details: `স্টোরেজ অ্যাকাউন্ট যুক্ত (${result.account.provider})`,
      });
      return jsonResponse(result, 201);
    }

    const acctTestMatch = apiPath.match(/^\/storage-accounts\/([^/]+)\/test$/);
    if (acctTestMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(acctTestMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      const targetAcct = await getStorageAccountById(d1, id);
      const result =
        targetAcct?.provider === 'google_drive'
          ? await testGoogleDriveAccount(d1, env.STORAGE_MASTER_KEY as string | undefined, id)
          : await testSavedStorageAccount(d1, b2, env.STORAGE_MASTER_KEY, id);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    // ============================================================
    // Phase 4: Google Drive Settings, OAuth Start, Reconnect & Resumable Uploads
    // ============================================================
    if (method === 'GET' && apiPath === '/google-drive/settings') {
      const redirectUri = `${url.origin}/api/google-drive/oauth/callback`;
      const settings = await getGoogleOAuthSettings(d1, env.STORAGE_MASTER_KEY as string | undefined, redirectUri);
      return jsonResponse(settings);
    }

    if (method === 'PUT' && apiPath === '/google-drive/settings') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const redirectUri = `${url.origin}/api/google-drive/oauth/callback`;
      const result = await saveGoogleOAuthSettings(
        d1,
        env.STORAGE_MASTER_KEY as string | undefined,
        body,
        redirectUri
      );
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    if (method === 'POST' && apiPath === '/google-drive/oauth/start') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const redirectUri = `${url.origin}/api/google-drive/oauth/callback`;
      const result = await startGoogleOAuthFlow(d1, env.STORAGE_MASTER_KEY as string | undefined, {
        redirectUri,
        origin: url.origin,
        label: typeof body.label === 'string' ? body.label : undefined,
      });
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      const resp = jsonResponse({ url: result.url });
      resp.headers.set('Set-Cookie', buildNonceCookie(result.nonce, 600, url.protocol === 'https:'));
      return resp;
    }

    const gdriveReconnectMatch = apiPath.match(/^\/google-drive\/accounts\/([^/]+)\/reconnect$/);
    if (gdriveReconnectMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(gdriveReconnectMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      const redirectUri = `${url.origin}/api/google-drive/oauth/callback`;
      const result = await startGoogleOAuthFlow(d1, env.STORAGE_MASTER_KEY as string | undefined, {
        redirectUri,
        origin: url.origin,
        reconnectAccountId: id,
      });
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      const resp = jsonResponse({ url: result.url });
      resp.headers.set('Set-Cookie', buildNonceCookie(result.nonce, 600, url.protocol === 'https:'));
      return resp;
    }

    const gdriveTestMatch = apiPath.match(/^\/google-drive\/accounts\/([^/]+)\/test$/);
    if (gdriveTestMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(gdriveTestMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      const result = await testGoogleDriveAccount(d1, env.STORAGE_MASTER_KEY as string | undefined, id);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    if (method === 'POST' && apiPath === '/google-drive/upload/init') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const accountId = typeof body.accountId === 'string' ? sanitizeId(body.accountId) : null;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 240) : '';
      if (!accountId || !name) {
        return jsonResponse({ error: 'Google Drive অ্যাকাউন্ট ও ফাইলের নাম দিন।' }, 400);
      }
      const result = await initGoogleDriveResumableUpload(d1, env.STORAGE_MASTER_KEY as string | undefined, {
        accountId,
        name,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'application/octet-stream',
        totalSize: Number(body.totalSize || 0),
        folderId: typeof body.folderId === 'string' ? body.folderId : '',
        preferredChunkBytes: body.chunkSize != null ? Number(body.chunkSize) : undefined,
      });
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    if (method === 'PUT' && apiPath === '/google-drive/upload/chunk') {
      const accountId = sanitizeId(url.searchParams.get('accountId') || '') || '';
      const fileId = sanitizeId(url.searchParams.get('fileId') || '') || '';
      const sessionUrl = url.searchParams.get('sessionUrl') || '';
      const name = (url.searchParams.get('name') || 'file').trim().slice(0, 240);
      const mimeType = url.searchParams.get('mimeType') || 'application/octet-stream';
      const folderId = url.searchParams.get('folderId') || '';
      const start = Math.max(0, Math.floor(Number(url.searchParams.get('start') || 0)));
      const totalSize = Math.max(0, Math.floor(Number(url.searchParams.get('totalSize') || 0)));
      const chunkLength = Math.max(0, Math.floor(Number(request.headers.get('content-length') || url.searchParams.get('chunkLength') || 0)));
      if (!accountId || !sessionUrl || !request.body) {
        return jsonResponse({ error: 'অসম্পূর্ণ Google Drive খণ্ড আপলোড অনুরোধ।' }, 400);
      }
      const result = await uploadGoogleDriveResumableChunk(d1, env.STORAGE_MASTER_KEY as string | undefined, {
        accountId,
        fileId,
        sessionUrl,
        name,
        mimeType,
        folderId,
        start,
        totalSize,
        chunkLength,
        body: request.body,
      });
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    if (method === 'POST' && apiPath === '/google-drive/upload/abort') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const accountId = typeof body.accountId === 'string' ? sanitizeId(body.accountId) : null;
      const sessionUrl = typeof body.sessionUrl === 'string' ? body.sessionUrl : '';
      if (accountId && sessionUrl) {
        await abortGoogleDriveResumableUpload(d1, env.STORAGE_MASTER_KEY as string | undefined, accountId, sessionUrl);
      }
      return jsonResponse({ ok: true });
    }

    // ============================================================
    // Phase 6: Storage Routing, Folder Backups, Transfer Jobs & Scanner
    // ============================================================
    if (method === 'GET' && apiPath === '/storage-routing') {
      const saved = await getAppSetting<UploadRoutingConfig>(d1, ROUTING_SETTING_KEY);
      return jsonResponse({ config: sanitizeRoutingConfig(saved || DEFAULT_ROUTING_CONFIG) });
    }

    if (method === 'PUT' && apiPath === '/storage-routing') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const sanitized = sanitizeRoutingConfig(body.config ?? body);
      await setAppSetting(d1, ROUTING_SETTING_KEY, sanitized);
      return jsonResponse({ config: sanitized });
    }

    if (method === 'POST' && apiPath === '/storage-routing/resolve') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const saved = await getAppSetting<UploadRoutingConfig>(d1, ROUTING_SETTING_KEY);
      const config = sanitizeRoutingConfig(saved || DEFAULT_ROUTING_CONFIG);
      const listed = await listPublicStorageAccounts(d1, b2, env.STORAGE_MASTER_KEY, quotaBytes);
      const resolution = selectUploadDestination({
        config,
        accounts: listed.accounts,
        file: {
          category: typeof body.category === 'string' ? body.category : 'other',
          size: Number(body.size || 0),
          folderId: typeof body.folderId === 'string' ? body.folderId : '',
        },
      });
      return jsonResponse(resolution);
    }

    if (method === 'GET' && apiPath === '/transfer-jobs') {
      const jobs = await listPublicTransferJobs(d1);
      return jsonResponse({ jobs });
    }

    if (method === 'POST' && apiPath === '/transfer-jobs') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
      const targetStorageId =
        typeof body.targetStorageId === 'string' ? sanitizeId(body.targetStorageId) : null;
      const kind =
        body.kind === 'move' || body.kind === 'backup' ? body.kind : 'copy';
      if (!fileId || !targetStorageId) {
        return jsonResponse({ error: 'সঠিক ফাইল ও গন্তব্য অ্যাকাউন্ট নির্বাচন করুন।' }, 400);
      }
      const result = await createTransferJob(d1, { kind, fileId, targetStorageId });
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result, 201);
    }

    const jobStepMatch = apiPath.match(/^\/transfer-jobs\/([^/]+)\/step$/);
    if (jobStepMatch && method === 'POST') {
      const jobId = sanitizeId(decodeURIComponent(jobStepMatch[1]));
      if (!jobId) return jsonResponse({ error: 'সঠিক জব আইডি দিন।' }, 400);
      const result = await stepTransferJob(d1, b2, env.STORAGE_MASTER_KEY, jobId);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    const jobPauseMatch = apiPath.match(/^\/transfer-jobs\/([^/]+)\/pause$/);
    if (jobPauseMatch && method === 'POST') {
      const jobId = sanitizeId(decodeURIComponent(jobPauseMatch[1]));
      if (!jobId) return jsonResponse({ error: 'সঠিক জব আইডি দিন।' }, 400);
      const result = await pauseTransferJob(d1, jobId);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    const jobCancelMatch = apiPath.match(/^\/transfer-jobs\/([^/]+)\/cancel$/);
    if (jobCancelMatch && method === 'POST') {
      const jobId = sanitizeId(decodeURIComponent(jobCancelMatch[1]));
      if (!jobId) return jsonResponse({ error: 'সঠিক জব আইডি দিন।' }, 400);
      const result = await cancelTransferJob(d1, b2, env.STORAGE_MASTER_KEY, jobId);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    const acctScanMatch = apiPath.match(/^\/storage-accounts\/([^/]+)\/scan$/);
    if (acctScanMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(acctScanMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      const result = await scanStorageAccount(d1, b2, env.STORAGE_MASTER_KEY, id);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    const acctImportMatch = apiPath.match(/^\/storage-accounts\/([^/]+)\/import-orphans$/);
    if (acctImportMatch && method === 'POST') {
      const id = sanitizeId(decodeURIComponent(acctImportMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      const body = (await readJsonBody<{ items?: ImportOrphanRequestItem[] }>(request)) || {};
      const result = await importOrphanObjects(d1, id, Array.isArray(body.items) ? body.items : []);
      if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
      return jsonResponse(result);
    }

    const acctMatch = apiPath.match(/^\/storage-accounts\/([^/]+)$/);
    if (acctMatch) {
      const id = sanitizeId(decodeURIComponent(acctMatch[1]));
      if (!id) return jsonResponse({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' }, 400);
      if (method === 'PATCH') {
        const patch = (await readJsonBody<Record<string, unknown>>(request)) || {};
        const result = await updateEncryptedStorageAccount(d1, env.STORAGE_MASTER_KEY, id, patch);
        if (isServiceError(result)) return jsonResponse({ error: result.error }, result.status);
        return jsonResponse(result);
      }
      if (method === 'DELETE') {
        const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
        const confirmUnlink = body.confirmUnlink === true;
        const result = await removeStorageAccountSafe(d1, id, confirmUnlink);
        if (isServiceError(result)) {
          return jsonResponse(
            {
              error: result.error,
              ...(result.requiresConfirmation ? { requiresConfirmation: true, fileCount: result.fileCount } : {}),
            },
            result.status
          );
        }
        await appendActivityRow(d1, {
          action: 'storage_pool_delete',
          targetName: id,
          targetId: id,
          targetType: 'security',
          details: result.unlinkedFiles > 0 ? `${result.unlinkedFiles} টি ফাইল আনলিংক হয়েছে (ফাইল মোছা হয়নি)` : undefined,
        });
        return jsonResponse(result);
      }
    }

    if (method === 'GET' && apiPath === '/storage-pools') {
      const pools = await listStoragePools(d1);
      return jsonResponse({
        pools,
        envPools: detectConfiguredEnvPools(env as Record<string, string | undefined>),
        primaryPool: {
          provider: 'backblaze_b2',
          configured: true,
          backend: 'b2',
          bucketName: b2.bucket,
          quotaBytes,
        },
      });
    }

    if (method === 'POST' && apiPath === '/storage-pools') {
      const body = (await readJsonBody<Record<string, unknown>>(request)) || {};
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      if (!name) return jsonResponse({ error: 'স্টোরেজ পুলের একটি নাম দিন।' }, 400);
      const provider =
        typeof body.provider === 'string' &&
        (ALLOWED_POOL_PROVIDERS as readonly string[]).includes(body.provider)
          ? (body.provider as StoredStoragePool['provider'])
          : null;
      if (!provider) return jsonResponse({ error: 'সঠিক স্টোরেজ প্রোভাইডার নির্বাচন করুন।' }, 400);
      const routingRule =
        typeof body.routingRule === 'string' &&
        (ALLOWED_ROUTING_RULES as readonly string[]).includes(body.routingRule)
          ? (body.routingRule as StoredStoragePool['routingRule'])
          : 'backup';
      const rawUrl = typeof body.externalUrl === 'string' ? body.externalUrl.trim() : '';
      const externalUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : undefined;
      if (rawUrl && !externalUrl) {
        return jsonResponse({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' }, 400);
      }
      const existingPools = await listStoragePools(d1);
      if (existingPools.length >= 30) {
        return jsonResponse({ error: 'সর্বোচ্চ ৩০টি স্টোরেজ পুল সংরক্ষণ করা যাবে।' }, 400);
      }
      const now = new Date().toISOString();
      const pool: StoredStoragePool = {
        id: generateId('pool'),
        ownerId: 'owner',
        name,
        provider,
        quotaBytes: clampQuota(body.quotaBytes, quotaBytes),
        envPrefix: cleanPrefix(body.envPrefix),
        bucketName: typeof body.bucketName === 'string' ? body.bucketName.trim().slice(0, 100) || undefined : undefined,
        endpointHost: typeof body.endpointHost === 'string' ? body.endpointHost.trim().slice(0, 180) || undefined : undefined,
        externalUrl,
        routingRule,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) || undefined : undefined,
        enabled: body.enabled !== false,
        createdAt: now,
        updatedAt: now,
      };
      await insertStoragePoolRecord(d1, pool);
      await appendActivityRow(d1, {
        action: 'storage_pool_create',
        targetName: pool.name,
        targetId: pool.id,
        targetType: 'security',
      });
      return jsonResponse({ pool }, 201);
    }

    const poolMatch = apiPath.match(/^\/storage-pools\/([^/]+)$/);
    if (poolMatch) {
      const id = sanitizeId(decodeURIComponent(poolMatch[1]));
      if (method === 'PATCH') {
        const pool = id ? await getStoragePoolRecord(d1, id) : null;
        if (!pool) return jsonResponse({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' }, 404);
        const patch = (await readJsonBody<Record<string, unknown>>(request)) || {};
        if (typeof patch.name === 'string') {
          const cleanName = patch.name.trim().slice(0, 100);
          if (cleanName) pool.name = cleanName;
        }
        if (
          typeof patch.provider === 'string' &&
          (ALLOWED_POOL_PROVIDERS as readonly string[]).includes(patch.provider)
        ) {
          pool.provider = patch.provider as StoredStoragePool['provider'];
        }
        if (
          typeof patch.routingRule === 'string' &&
          (ALLOWED_ROUTING_RULES as readonly string[]).includes(patch.routingRule)
        ) {
          pool.routingRule = patch.routingRule as StoredStoragePool['routingRule'];
        }
        if (patch.quotaBytes !== undefined) pool.quotaBytes = clampQuota(patch.quotaBytes, pool.quotaBytes);
        if (patch.envPrefix !== undefined) pool.envPrefix = cleanPrefix(patch.envPrefix);
        if (typeof patch.bucketName === 'string') {
          pool.bucketName = patch.bucketName.trim().slice(0, 100) || undefined;
        }
        if (typeof patch.endpointHost === 'string') {
          pool.endpointHost = patch.endpointHost.trim().slice(0, 180) || undefined;
        }
        if (patch.externalUrl !== undefined) {
          const rawUrl = typeof patch.externalUrl === 'string' ? patch.externalUrl.trim() : '';
          if (rawUrl) {
            const safe = sanitizeExternalUrl(rawUrl);
            if (!safe) return jsonResponse({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' }, 400);
            pool.externalUrl = safe;
          } else {
            pool.externalUrl = undefined;
          }
        }
        if (typeof patch.notes === 'string') pool.notes = patch.notes.trim().slice(0, 400) || undefined;
        if (typeof patch.enabled === 'boolean') pool.enabled = patch.enabled;
        pool.updatedAt = new Date().toISOString();
        await insertStoragePoolRecord(d1, pool);
        return jsonResponse({ pool });
      }
      if (method === 'DELETE') {
        const removed = id ? await deleteStoragePoolRecord(d1, id) : null;
        if (!removed) return jsonResponse({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' }, 404);
        await appendActivityRow(d1, {
          action: 'storage_pool_delete',
          targetName: removed.name,
          targetId: removed.id,
          targetType: 'security',
        });
        return jsonResponse({ ok: true });
      }
    }

    // Optional AI metadata search (REST fetch so zero Node SDK needed on Edge)
    if (method === 'POST' && apiPath === '/ai-search') {
      const body = await readJsonBody<{ query?: unknown; consent?: unknown; files?: unknown }>(request);
      if (body?.consent !== true) {
        return jsonResponse({ error: 'AI খোঁজ ব্যবহারের জন্য আপনার সুস্পষ্ট অনুমতি প্রয়োজন।' }, 400);
      }
      if (!aiAvailable) {
        return jsonResponse({ error: 'AI খোঁজ এই মুহূর্তে সক্রিয় নেই। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' }, 503);
      }
      if (typeof body.query !== 'string' || body.query.trim().length < 2 || !Array.isArray(body.files)) {
        return jsonResponse({ error: 'অনুগ্রহ করে একটি সঠিক খোঁজার বাক্য লিখুন।' }, 400);
      }
      const sanitized = body.files.slice(0, 120).map((raw) => {
        const f = raw as Record<string, unknown>;
        return {
          id: String(f.id || '').slice(0, 128),
          name: String(f.name || '').slice(0, 200),
          extension: String(f.extension || '').slice(0, 20),
          category: String(f.category || '').slice(0, 30),
          folderName: String(f.folderName || '').slice(0, 120),
          tags: Array.isArray(f.tags) ? f.tags.slice(0, 8).map((t) => String(t).slice(0, 32)) : [],
          description: String(f.description || '').slice(0, 160),
          starred: Boolean(f.starred),
        };
      });
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY || '')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You match Bengali/English file search requests strictly against the provided JSON metadata array. Respond ONLY with JSON: {"matchedIds": string[], "reasonBn": string}. Never invent IDs.',
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: `Query: "${body.query.trim()}"\nMetadata:\n${JSON.stringify(sanitized)}` }],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (!aiRes.ok) {
        return jsonResponse({ error: 'AI খোঁজ এই মুহূর্তে সাড়া দিচ্ছে না। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' }, 502);
      }
      const aiJson = (await aiRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = aiJson.candidates?.[0]?.content?.parts?.[0]?.text || '{"matchedIds":[],"reasonBn":"কোনো মিল পাওয়া যায়নি।"}';
      const parsed = JSON.parse(rawText) as { matchedIds?: string[]; reasonBn?: string };
      const validIds = new Set(sanitized.map((m) => m.id));
      return jsonResponse({
        matchedIds: Array.isArray(parsed.matchedIds) ? parsed.matchedIds.filter((i) => validIds.has(i)) : [],
        reasonBn: typeof parsed.reasonBn === 'string' ? parsed.reasonBn : 'মেটাডেটা থেকে মিল খুঁজে পাওয়া গেছে।',
      });
    }

    return jsonResponse({ error: 'অনুরোধকৃত API পথটি পাওয়া যায়নি।' }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Pages Function error:', msg);
    if (/Backblaze B2 .* \(403\)/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 অনুমোদন ব্যর্থ হয়েছে (403)। B2_KEY_ID, B2_APPLICATION_KEY ও Read/Write অনুমতি যাচাই করুন।' },
        502
      );
    }
    if (/Backblaze B2 .* \(404\)/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 বাকেটটি পাওয়া যায়নি (404)। B2_BUCKET_NAME ও B2_ENDPOINT হুবহু মিলিয়ে নিন।' },
        502
      );
    }
    if (/fetch failed|dns|name not resolved/i.test(msg)) {
      return jsonResponse(
        { error: 'Backblaze B2 সার্ভারে পৌঁছানো যায়নি। B2_ENDPOINT ঠিক আছে কি না দেখুন (যেমন s3.us-west-004.backblazeb2.com)।' },
        502
      );
    }
    return jsonResponse({ error: 'সার্ভারে একটি সাময়িক ত্রুটি হয়েছে। আবার চেষ্টা করুন।' }, 500);
  }
}

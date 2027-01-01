import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { Readable } from 'stream';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  b2AbortMultipartUpload,
  b2CompleteMultipartUpload,
  b2CreateMultipartUpload,
  b2DeleteObject,
  b2GetObject,
  b2ListParts,
  b2PresignPartUpload,
  b2PutObject,
  b2ReadJson,
  b2UploadPartStream,
  buildB2CorsRules,
  computeMultipartPlan,
  readB2Config,
  type B2MultipartPart,
} from './shared/b2Storage';
import { createNodeSqliteAdapter, type SqlDatabase } from './shared/sqlAdapter';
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
  STREAM_TOKEN_TTL_MS,
  MAX_PIN_FAILS,
  MAX_UPLOAD_BYTES_NODE,
  PIN_LOCK_DURATION_MS,
  SESSION_TTL_MS,
  STARTER_FOLDER_DEFS,
  classifyExt,
  detectConfiguredEnvPools,
  detectUnimportedB2Migration,
  generateId,
  getExt,
  isCapsuleUnlockDateReached,
  isPbkdf2PinHash,
  isValidPinOrPassphrase,
  normalizeVaultDb,
  randomHex,
  redactTimeCapsule,
  safeFileName,
  sanitizeExternalUrl,
  sanitizeId,
  signDownloadTokenWeb,
  verifyDownloadTokenWeb,
  verifyPinWeb,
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
} from './shared/vaultCore';
import {
  buildMediaResponseHeaders,
  openMediaUpstream,
  resolveStreamMimeType,
  sanitizeRangeHeader,
} from './shared/mediaStream';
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
  exportSqlToVaultJson,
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
  importVaultJsonToSql,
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
  verifyMigrationParity,
} from './shared/vaultRepository';
import {
  createEncryptedStorageAccount,
  isServiceError,
  listPublicStorageAccounts,
  removeStorageAccountSafe,
  testDraftStorageAccount,
  testSavedStorageAccount,
  updateEncryptedStorageAccount,
} from './shared/storageAccountService';
import {
  DEFAULT_ROUTING_CONFIG,
  ROUTING_SETTING_KEY,
  sanitizeRoutingConfig,
  selectUploadDestination,
  type UploadRoutingConfig,
} from './shared/storageRouting';
import {
  cancelTransferJob,
  createTransferJob,
  listPublicTransferJobs,
  pauseTransferJob,
  stepTransferJob,
} from './shared/transferJobService';
import {
  importOrphanObjects,
  scanStorageAccount,
  type ImportOrphanRequestItem,
} from './shared/storageScanService';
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
} from './shared/googleDriveService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_QUOTA = Number(process.env.STORAGE_QUOTA_BYTES) || DEFAULT_QUOTA_BYTES;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_BYTES_NODE;
const B2_CONFIG = readB2Config(process.env);

// Ephemeral signing secret fallback when SESSION_SECRET isn't configured in env
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Data persistence directories (resolved relative to workspace root)
const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const VAULT_FILES_DIR = path.resolve(DATA_DIR, 'vault-files');
const LEGACY_JSON_PATH = path.resolve(DATA_DIR, 'vault-db.json');
const SQLITE_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.resolve(DATA_DIR, 'vault.sqlite');

fs.mkdirSync(VAULT_FILES_DIR, { recursive: true });
fs.mkdirSync(path.dirname(SQLITE_PATH), { recursive: true });

app.set('trust proxy', 1);

// ============================================================
// Local SQLite Metadata Store (Cloudflare D1 parity)
// ============================================================

const sqliteRaw = new DatabaseSync(SQLITE_PATH);
sqliteRaw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
const sqlDb: SqlDatabase = createNodeSqliteAdapter(sqliteRaw);

// ============================================================
// Cryptographic helpers for PIN verification & Bearer sessions
// ============================================================

function hashPin(pin: string, salt?: string): string {
  const realSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, realSalt, 32).toString('hex');
  return `${realSalt}:${derived}`;
}

function verifyScryptPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, 32);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// Compute in-memory default scrypt hash for PIN-only login (changeable in Settings)
const DEFAULT_BOOT_PIN_HASH = hashPin('8815');

async function checkConfiguredPin(candidatePin: string): Promise<boolean> {
  const stored = await getPinHash(sqlDb);
  if (!stored) return verifyScryptPinHash(candidatePin, DEFAULT_BOOT_PIN_HASH);
  if (isPbkdf2PinHash(stored)) {
    return verifyPinWeb(candidatePin, stored);
  }
  return verifyScryptPinHash(candidatePin, stored);
}

function safeResolveVaultFile(storagePath: string): string | null {
  const resolved = path.resolve(VAULT_FILES_DIR, storagePath);
  if (!resolved.startsWith(VAULT_FILES_DIR + path.sep)) return null;
  return resolved;
}

// ============================================================
// Signed Bearer Token Sessions (never stored in localStorage)
// ============================================================

function signSessionToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

async function verifySessionToken(token: string): Promise<TokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  try {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload || payload.sub !== 'owner' || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    if (payload.nonce && (await isNonceRevoked(sqlDb, payload.nonce))) return null;
    if (payload.devId && (await isDeviceRevoked(sqlDb, payload.devId))) return null;
    return payload;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  session?: TokenPayload;
}

function requirePinSession(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'লগইন সেশন পাওয়া যায়নি। আবার সিকিউরিটি পিন দিয়ে প্রবেশ করুন।' });
    return;
  }
  const token = authHeader.slice(7).trim();
  verifySessionToken(token)
    .then((payload) => {
      if (!payload) {
        res.status(401).json({ error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' });
        return;
      }
      req.session = payload;
      next();
    })
    .catch((err) => {
      console.error('Session verify error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'সেশন যাচাই করা যায়নি।' });
    });
}

// ============================================================
// Lightweight per-IP rate limiter (PIN lockouts are persisted in SQL)
// ============================================================

const rateHits = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMin: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'anon'}:${req.path}`;
    const now = Date.now();
    const bucket = rateHits.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateHits.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMin) {
      res.status(429).json({ error: 'অনুরোধের সীমা অতিক্রম করেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// ============================================================
// Raw binary upload route (must be registered BEFORE express.json)
// ============================================================

app.post(
  '/api/vault/files/upload',
  requirePinSession,
  express.raw({ type: '*/*', limit: `${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))}mb` }),
  async (req: AuthedRequest, res: Response) => {
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'ফাঁকা ফাইল আপলোড করা যাবে না।' });
      return;
    }
    if (body.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'ফাইলের আকার ১০০ এমবি সীমা অতিক্রম করেছে।' });
      return;
    }

    const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'file'));
    const rawOriginal = decodeURIComponent(String(req.headers['x-original-name'] || rawName));
    const folderId = String(req.headers['x-folder-id'] || '').slice(0, 128);
    const mimeType = String(req.headers['x-mime-type'] || 'application/octet-stream').slice(0, 128);
    const widthHdr = Number(req.headers['x-image-width'] || 0);
    const heightHdr = Number(req.headers['x-image-height'] || 0);

    const fileId = generateId('fil');
    const safeDiskName = safeFileName(rawName);
    const relStoragePath = B2_CONFIG ? `${B2_FILES_PREFIX}${fileId}/${safeDiskName}` : `${fileId}/${safeDiskName}`;
    const fullDiskPath = B2_CONFIG ? null : safeResolveVaultFile(relStoragePath);
    if (!B2_CONFIG && !fullDiskPath) {
      res.status(400).json({ error: 'অবৈধ ফাইলের নাম।' });
      return;
    }

    try {
      if (B2_CONFIG) {
        await b2PutObject(B2_CONFIG, relStoragePath, new Uint8Array(body), mimeType);
      } else if (fullDiskPath) {
        fs.mkdirSync(path.dirname(fullDiskPath), { recursive: true });
        fs.writeFileSync(fullDiskPath, body);
      }

      const checksum = crypto.createHash('sha256').update(body).digest('hex');
      const extension = getExt(rawName);
      const category = classifyExt(mimeType, extension);
      const now = new Date().toISOString();
      const validFolderId = folderId && (await folderExists(sqlDb, folderId)) ? folderId : '';

      const item: StoredFileItem = {
        id: fileId,
        ownerId: 'owner',
        name: rawName.trim().slice(0, 255) || safeDiskName,
        originalName: rawOriginal.trim().slice(0, 255) || safeDiskName,
        storagePath: relStoragePath,
        mimeType,
        extension,
        category,
        size: body.length,
        folderId: validFolderId,
        starred: false,
        trashed: false,
        tags: [],
        checksum,
        width: widthHdr > 0 && widthHdr < 50000 ? Math.round(widthHdr) : undefined,
        height: heightHdr > 0 && heightHdr < 50000 ? Math.round(heightHdr) : undefined,
        storageId: 'acct_primary_b2',
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };

      await insertFileRecord(sqlDb, item);
      await appendActivityRow(sqlDb, {
        action: 'upload',
        targetName: item.name,
        targetId: item.id,
        targetType: 'file',
      });

      res.status(201).json({ file: item });
    } catch (err) {
      console.error('Upload error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'ফাইল সংরক্ষণ করা যায়নি।' });
    }
  }
);

// Proxy-streamed multipart part upload (registered BEFORE express.json)
app.post(
  '/api/vault/files/multipart/upload-part',
  requirePinSession,
  express.raw({ type: '*/*', limit: '95mb' }),
  async (req: AuthedRequest, res: Response) => {
    if (!B2_CONFIG) {
      res.status(503).json({ error: 'Backblaze B2 সংযুক্ত নয়।' });
      return;
    }
    const storagePath = String(req.query.storagePath || '');
    const uploadId = String(req.query.uploadId || '').trim();
    const partNumber = Math.floor(Number(req.query.partNumber || 0));
    if (
      !storagePath.startsWith(B2_FILES_PREFIX) ||
      storagePath.includes('..') ||
      storagePath.includes('\\') ||
      storagePath.length > 512 ||
      !uploadId ||
      partNumber < 1 ||
      partNumber > 10000
    ) {
      res.status(400).json({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' });
      return;
    }
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'ফাঁকা খণ্ড আপলোড করা যাবে না।' });
      return;
    }
    try {
      const uploaded = await b2UploadPartStream(
        B2_CONFIG,
        storagePath,
        uploadId,
        partNumber,
        new Uint8Array(body),
        body.length
      );
      res.json({ partNumber: uploaded.partNumber, etag: uploaded.etag });
    } catch (err) {
      console.error('Multipart upload-part error:', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'খণ্ড আপলোড ব্যর্থ হয়েছে।' });
    }
  }
);

// Streamed Google Drive resumable upload chunk (registered BEFORE express.json)
app.put('/api/google-drive/upload/chunk', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const accountId = sanitizeId(String(req.query.accountId || '')) || '';
    const fileId = sanitizeId(String(req.query.fileId || '')) || '';
    const sessionUrl = String(req.query.sessionUrl || '');
    const name = String(req.query.name || 'file').trim().slice(0, 240);
    const mimeType = String(req.query.mimeType || 'application/octet-stream');
    const folderId = String(req.query.folderId || '');
    const start = Math.max(0, Math.floor(Number(req.query.start || 0)));
    const totalSize = Math.max(0, Math.floor(Number(req.query.totalSize || 0)));
    const chunkLength = Math.max(
      0,
      Math.floor(Number(req.headers['content-length'] || req.query.chunkLength || 0))
    );
    if (!accountId || !sessionUrl) {
      res.status(400).json({ error: 'অসম্পূর্ণ Google Drive খণ্ড আপলোড অনুরোধ।' });
      return;
    }
    const webStream = Readable.toWeb(req) as unknown as ReadableStream<Uint8Array>;
    const result = await uploadGoogleDriveResumableChunk(sqlDb, process.env.STORAGE_MASTER_KEY, {
      accountId,
      fileId,
      sessionUrl,
      name,
      mimeType,
      folderId,
      start,
      totalSize,
      chunkLength,
      body: webStream,
    });
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Google Drive chunk upload error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google Drive খণ্ড আপলোড ব্যর্থ হয়েছে।' });
  }
});

app.use(express.json({ limit: '2mb' }));

// ============================================================
// Public health & config endpoints
// ============================================================

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'meghjhanpi', metadataBackend: 'sqlite' });
});

app.get('/api/config/public', (_req: Request, res: Response) => {
  res.json({
    defaultQuotaBytes: DEFAULT_QUOTA,
    aiSearchAvailable: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    authMode: 'pin',
    storageBackend: B2_CONFIG ? 'b2' : 'local',
    metadataBackend: 'sqlite',
  });
});

// ============================================================
// Security PIN Authentication Routes (persistent SQL lockouts)
// ============================================================

app.post('/api/auth/pin-login', rateLimit(15), async (req: Request, res: Response) => {
  try {
    const { pin, deviceLabel, deviceType, browser, os, deviceId } = req.body as {
      pin?: unknown;
      deviceLabel?: unknown;
      deviceType?: unknown;
      browser?: unknown;
      os?: unknown;
      deviceId?: unknown;
    };

    if (typeof pin !== 'string' || !isValidPinOrPassphrase(pin.trim())) {
      res.status(400).json({ error: 'অনুগ্রহ করে ৪ থেকে ৬৪ অক্ষরের সঠিক সিকিউরিটি পিন বা পাসফ্রেজ লিখুন।' });
      return;
    }

    const lockKey = `${req.ip || 'anon'}:pin`;
    const lockStatus = await checkPinLockSql(sqlDb, lockKey);
    if (lockStatus.locked) {
      res.status(429).json({
        error: `অনেকবার ভুল পিন দেওয়া হয়েছে। অনুগ্রহ করে ${lockStatus.minutesLeft} মিনিট পর আবার চেষ্টা করুন।`,
      });
      return;
    }

    if (!(await checkConfiguredPin(pin.trim()))) {
      const fail = await recordPinFailSql(sqlDb, lockKey, MAX_PIN_FAILS, PIN_LOCK_DURATION_MS);
      res.status(401).json({
        error: fail.locked
          ? 'অনেকবার ভুল পিন দেওয়া হয়েছে। ১৫ মিনিটের জন্য লগইন বন্ধ করা হলো।'
          : `সিকিউরিটি পিন মেলেনি। আবার চেষ্টা করুন। (বাকি চেষ্টা: ${fail.remaining} বার)`,
      });
      return;
    }

    await clearPinLockSql(sqlDb, lockKey);

    const now = new Date().toISOString();
    const safeDevId = typeof deviceId === 'string' && sanitizeId(deviceId) ? deviceId : generateId('dev');
    const devType: 'desktop' | 'mobile' | 'tablet' =
      deviceType === 'mobile' || deviceType === 'tablet' ? deviceType : 'desktop';

    await upsertDeviceRecord(sqlDb, {
      id: safeDevId,
      ownerId: 'owner',
      deviceLabel: String(deviceLabel || 'ব্যক্তিগত ডিভাইস').slice(0, 120),
      deviceType: devType,
      browser: String(browser || 'Browser').slice(0, 80),
      os: String(os || 'OS').slice(0, 80),
      revoked: false,
      lastSeenAt: now,
      createdAt: now,
    });

    await appendActivityRow(sqlDb, {
      action: 'login',
      targetName: 'সিকিউরিটি পিন',
      targetType: 'security',
      details: String(deviceLabel || 'পিন লগইন'),
    });

    const prefs = await getPreferencesRecord(sqlDb, DEFAULT_QUOTA);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const token = signSessionToken({
      sub: 'owner',
      devId: safeDevId,
      exp: expiresAt,
      nonce: crypto.randomBytes(12).toString('hex'),
    });

    res.json({
      token,
      displayName: prefs.ownerDisplayName || 'মালিক',
      deviceId: safeDevId,
      expiresAt,
    });
  } catch (err) {
    console.error('Login error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'লগইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।' });
  }
});

app.post('/api/auth/logout', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    if (req.session?.nonce) {
      await revokeNonce(sqlDb, req.session.nonce);
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'লগআউট সম্পন্ন করা যায়নি।' });
  }
});

app.post('/api/auth/change-pin', requirePinSession, rateLimit(10), async (req: AuthedRequest, res: Response) => {
  try {
    const { currentPin, newPin } = req.body as { currentPin?: unknown; newPin?: unknown };
    if (typeof currentPin !== 'string' || typeof newPin !== 'string') {
      res.status(400).json({ error: 'বর্তমান এবং নতুন পিন লিখুন।' });
      return;
    }
    if (!isValidPinOrPassphrase(newPin.trim())) {
      res.status(400).json({ error: 'নতুন পিন বা পাসফ্রেজ অবশ্যই ৪ থেকে ৬৪ অক্ষরের হতে হবে।' });
      return;
    }
    if (!(await checkConfiguredPin(currentPin.trim()))) {
      res.status(401).json({ error: 'বর্তমান সিকিউরিটি পিন বা পাসফ্রেজ সঠিক নয়।' });
      return;
    }

    await setPinHash(sqlDb, hashPin(newPin.trim()));
    await appendActivityRow(sqlDb, {
      action: 'pin_change',
      targetName: 'সিকিউরিটি পিন / পাসফ্রেজ',
      targetType: 'security',
      details: 'নতুন সিকিউরিটি পিন/পাসফ্রেজ সংরক্ষিত হয়েছে',
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Change PIN error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'পিন পরিবর্তন করা যায়নি।' });
  }
});

// ============================================================
// Authenticated Vault State & CRUD Routes
// ============================================================

app.get('/api/vault/state', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const expired = await purgeExpiredTrashRecords(sqlDb, cutoffIso).catch(() => []);
    if (expired.length > 0) {
      await Promise.all(
        expired.map(async (f) => {
          if (B2_CONFIG) {
            await b2DeleteObject(B2_CONFIG, f.storagePath).catch(() => {});
          } else {
            const fullPath = safeResolveVaultFile(f.storagePath);
            if (fullPath && fs.existsSync(fullPath)) {
              try {
                fs.unlinkSync(fullPath);
                const parentDir = path.dirname(fullPath);
                if (parentDir.startsWith(VAULT_FILES_DIR + path.sep) && fs.readdirSync(parentDir).length === 0) {
                  fs.rmdirSync(parentDir);
                }
              } catch {
                // ignore cleanup error
              }
            }
          }
        })
      );
    }
    const state = await getVaultState(sqlDb, DEFAULT_QUOTA);
    let migrationNeeded = null;
    const migrationDone = await getVaultMetaValue(sqlDb, 'b2_migration_done').catch(() => null);
    if (!migrationDone && B2_CONFIG && state.folders.length === 0 && state.files.length === 0 && state.notes.length === 0) {
      const counts = await getVaultEntityCounts(sqlDb).catch(() => ({
        folders: 0,
        files: 0,
        notes: 0,
        storagePools: 0,
      }));
      if (counts.folders + counts.files + counts.notes + counts.storagePools === 0) {
        const legacyDb = await b2ReadJson<Partial<VaultDb>>(B2_CONFIG, B2_DB_KEY).catch(() => null);
        migrationNeeded = detectUnimportedB2Migration(counts, legacyDb);
      }
    }
    res.json({ ...state, ...(migrationNeeded ? { migrationNeeded } : {}) });
  } catch (err) {
    console.error('Vault state error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'তথ্য লোড করা যায়নি।' });
  }
});

app.post('/api/vault/migration/import-b2', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    if (!B2_CONFIG) {
      res.status(400).json({ error: 'Backblaze B2 যুক্ত করা নেই।' });
      return;
    }
    const legacyDb = await b2ReadJson<Partial<VaultDb>>(B2_CONFIG, B2_DB_KEY).catch(() => null);
    if (!legacyDb) {
      res.status(404).json({ error: `B2 বাকেটে ${B2_DB_KEY} ফাইলটি পাওয়া যায়নি।` });
      return;
    }
    const summary = await importVaultJsonAdditive(sqlDb, legacyDb, DEFAULT_QUOTA);
    await appendActivityRow(sqlDb, {
      action: 'upload',
      targetName: B2_DB_KEY,
      targetType: 'security',
      details: `স্বয়ংক্রিয় SQL ইম্পোর্ট সম্পন্ন (${summary.files} ফাইল, ${summary.folders} খোপ, ${summary.notes} নোট যোগ হয়েছে)`,
    });
    res.json({ ok: true, imported: summary, preservedSourceKey: B2_DB_KEY });
  } catch (err) {
    console.error('B2 migration import error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'পুরোনো রেকর্ড ইম্পোর্ট করা যায়নি।' });
  }
});

// Create starter Bengali folder set in one click
app.post('/api/vault/folders/starter', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const activeFolders = await listActiveFolders(sqlDb);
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
      await insertFolderRecord(sqlDb, fld);
      created.push(fld);
    }
    if (created.length > 0) {
      await appendActivityRow(sqlDb, {
        action: 'folder_create',
        targetName: `${created.length} টি প্রাথমিক খোপ`,
        targetType: 'folder',
        details: created.map((c) => c.name).join(', '),
      });
    }
    res.json({ created });
  } catch (err) {
    console.error('Starter folder error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'প্রাথমিক খোপ তৈরি করা যায়নি।' });
  }
});

// Folders CRUD
app.post('/api/vault/folders', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const { name, description, color, icon, parentId } = req.body as Record<string, unknown>;
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    if (!cleanName) {
      res.status(400).json({ error: 'খোপের একটি নাম লিখুন।' });
      return;
    }
    const now = new Date().toISOString();
    const folder: StoredFolder = {
      id: generateId('fld'),
      ownerId: 'owner',
      name: cleanName,
      description: typeof description === 'string' ? description.trim().slice(0, 400) || undefined : undefined,
      color: typeof color === 'string' && ALLOWED_FOLDER_COLORS.includes(color) ? color : 'indigo',
      icon: typeof icon === 'string' && ALLOWED_FOLDER_ICONS.includes(icon) ? icon : 'folder',
      parentId: typeof parentId === 'string' ? parentId.slice(0, 128) : '',
      starred: false,
      trashed: false,
      createdAt: now,
      updatedAt: now,
    };
    await insertFolderRecord(sqlDb, folder);
    await appendActivityRow(sqlDb, {
      action: 'folder_create',
      targetName: folder.name,
      targetId: folder.id,
      targetType: 'folder',
    });
    res.status(201).json({ folder });
  } catch (err) {
    console.error('Folder create error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'খোপ তৈরি করা যায়নি।' });
  }
});

app.patch('/api/vault/folders/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const folder = id ? await getFolderRecord(sqlDb, id) : null;
    if (!folder) {
      res.status(404).json({ error: 'খোপটি পাওয়া যায়নি।' });
      return;
    }
    const patch = req.body as Record<string, unknown>;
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

    await updateFolderRecord(sqlDb, folder);
    if (typeof patch.name === 'string' && folder.name !== oldName) {
      await appendActivityRow(sqlDb, {
        action: 'folder_rename',
        targetName: folder.name,
        targetId: folder.id,
        targetType: 'folder',
        details: `${oldName} থেকে পরিবর্তন`,
      });
    } else if (typeof patch.starred === 'boolean') {
      await appendActivityRow(sqlDb, {
        action: patch.starred ? 'star' : 'unstar',
        targetName: folder.name,
        targetId: folder.id,
        targetType: 'folder',
      });
    } else if (typeof patch.trashed === 'boolean') {
      await appendActivityRow(sqlDb, {
        action: patch.trashed ? 'delete' : 'restore',
        targetName: folder.name,
        targetId: folder.id,
        targetType: 'folder',
      });
    }
    res.json({ folder });
  } catch (err) {
    console.error('Folder update error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'খোপ হালনাগাদ করা যায়নি।' });
  }
});

app.delete('/api/vault/folders/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const removed = id ? await deleteFolderRecord(sqlDb, id) : null;
    if (!removed) {
      res.status(404).json({ error: 'খোপটি পাওয়া যায়নি।' });
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'folder_delete',
      targetName: removed.name,
      targetId: removed.id,
      targetType: 'folder',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Folder delete error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'খোপটি মুছে ফেলা যায়নি।' });
  }
});

// ============================================================
// Direct-to-B2 Multipart Upload & CORS Helper Routes
// ============================================================

function isValidMultipartStoragePath(storagePath: string): boolean {
  return (
    storagePath.startsWith(B2_FILES_PREFIX) &&
    !storagePath.includes('..') &&
    !storagePath.includes('\\') &&
    storagePath.length <= 512
  );
}

app.get('/api/vault/storage/cors-config', requirePinSession, (req: AuthedRequest, res: Response) => {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  const derivedOrigin = originHeader || `${proto}://${host}`;
  const rules = buildB2CorsRules([
    derivedOrigin,
    'https://megh-zhapi.pages.dev',
    'http://localhost:3000',
  ]);
  res.json({
    configured: Boolean(B2_CONFIG),
    bucket: B2_CONFIG?.bucket || null,
    endpoint: B2_CONFIG?.host || null,
    rules,
  });
});

app.get('/api/vault/files/multipart/sessions', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const all = await listUploadSessions(sqlDb);
    res.json({ sessions: all.filter((s) => s.status === 'active' || s.status === 'paused') });
  } catch {
    res.status(500).json({ error: 'অসমাপ্ত আপলোড তালিকা আনা যায়নি।' });
  }
});

app.post('/api/vault/files/multipart/init', requirePinSession, async (req: AuthedRequest, res: Response) => {
  if (!B2_CONFIG) {
    res.json({ mode: 'direct-fallback' });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const size = Number(body.size || 0);
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.slice(0, 128) : 'application/octet-stream';
    const folderId = typeof body.folderId === 'string' ? body.folderId.slice(0, 128) : '';
    if (!rawName || !Number.isFinite(size) || size <= 0) {
      res.status(400).json({ error: 'সঠিক ফাইলের নাম ও আকার দিন।' });
      return;
    }
    const plan = computeMultipartPlan(size);
    const fileId = generateId('fil');
    const safeDiskName = safeFileName(rawName);
    const storagePath = `${B2_FILES_PREFIX}${fileId}/${safeDiskName}`;
    const uploadId = await b2CreateMultipartUpload(B2_CONFIG, storagePath, mimeType);
    const now = new Date().toISOString();
    await upsertUploadSession(sqlDb, {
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
    res.json({
      mode: 'proxy-multipart',
      fileId,
      uploadId,
      storagePath,
      partSize: plan.partSize,
      totalParts: plan.totalParts,
    });
  } catch (err) {
    console.error('Multipart init error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'আপলোড শুরু করা যায়নি।' });
  }
});

app.post('/api/vault/files/multipart/sign-part', requirePinSession, async (req: AuthedRequest, res: Response) => {
  if (!B2_CONFIG) {
    res.status(503).json({ error: 'Backblaze B2 সংযুক্ত নয়।' });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
    const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
    const partNumber = Math.floor(Number(body.partNumber || 0));
    if (!isValidMultipartStoragePath(storagePath) || !uploadId || partNumber < 1 || partNumber > 10000) {
      res.status(400).json({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' });
      return;
    }
    const expiresIn = 900;
    const url = await b2PresignPartUpload(B2_CONFIG, storagePath, uploadId, partNumber, expiresIn);
    res.json({ url, partNumber, expiresIn });
  } catch (err) {
    console.error('Multipart sign error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'পার্ট আপলোডের লিংক তৈরি করা যায়নি।' });
  }
});

app.post('/api/vault/files/multipart/list-parts', requirePinSession, async (req: AuthedRequest, res: Response) => {
  if (!B2_CONFIG) {
    res.json({ parts: [] });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
    const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
    if (!isValidMultipartStoragePath(storagePath) || !uploadId) {
      res.status(400).json({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' });
      return;
    }
    const parts = await b2ListParts(B2_CONFIG, storagePath, uploadId);
    res.json({ parts });
  } catch (err) {
    console.error('Multipart list parts error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'আপলোডকৃত অংশের তালিকা আনা যায়নি।' });
  }
});

app.post('/api/vault/files/multipart/complete', requirePinSession, async (req: AuthedRequest, res: Response) => {
  if (!B2_CONFIG) {
    res.status(503).json({ error: 'Backblaze B2 সংযুক্ত নয়।' });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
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

    if (!fileId || !isValidMultipartStoragePath(storagePath) || !uploadId || !rawName || parts.length === 0) {
      res.status(400).json({ error: 'মাল্টিপার্ট সম্পন্ন করার তথ্য অসম্পূর্ণ।' });
      return;
    }

    await b2CompleteMultipartUpload(B2_CONFIG, storagePath, uploadId, parts);

    const extension = getExt(rawName);
    const category = classifyExt(mimeType, extension);
    const now = new Date().toISOString();
    const validFolderId = folderId && (await folderExists(sqlDb, folderId)) ? folderId : '';
    const safeDiskName = safeFileName(rawName);

    const item: StoredFileItem = {
      id: fileId,
      ownerId: 'owner',
      name: rawName.slice(0, 255) || safeDiskName,
      originalName: rawOriginal.slice(0, 255) || safeDiskName,
      storagePath,
      mimeType,
      extension,
      category,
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

    await insertFileRecord(sqlDb, item);
    await updateUploadSessionStatusByUploadId(sqlDb, uploadId, 'completed').catch(() => undefined);
    await appendActivityRow(sqlDb, {
      action: 'upload',
      targetName: item.name,
      targetId: item.id,
      targetType: 'file',
      details: 'সরাসরি B2 মাল্টিপার্ট আপলোড',
    });

    res.status(201).json({ file: item });
  } catch (err) {
    console.error('Multipart complete error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'মাল্টিপার্ট আপলোড সম্পন্ন করা যায়নি।' });
  }
});

app.post('/api/vault/files/multipart/abort', requirePinSession, async (req: AuthedRequest, res: Response) => {
  if (!B2_CONFIG) {
    res.json({ ok: true });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
    const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
    if (!isValidMultipartStoragePath(storagePath) || !uploadId) {
      res.status(400).json({ error: 'মাল্টিপার্ট অনুরোধটি সঠিক নয়।' });
      return;
    }
    await b2AbortMultipartUpload(B2_CONFIG, storagePath, uploadId);
    await updateUploadSessionStatusByUploadId(sqlDb, uploadId, 'aborted').catch(() => undefined);
    res.json({ ok: true });
  } catch (err) {
    console.error('Multipart abort error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'মাল্টিপার্ট আপলোড বাতিল করা যায়নি।' });
  }
});

// Create inline text / markdown file directly in vault
app.post('/api/vault/files/text', requirePinSession, async (req: AuthedRequest, res: Response) => {
  const { name, content, folderId } = req.body as { name?: unknown; content?: unknown; folderId?: unknown };
  const rawName = typeof name === 'string' ? name.trim().slice(0, 200) : '';
  const rawContent = typeof content === 'string' ? content : '';
  if (!rawName) {
    res.status(400).json({ error: 'ফাইলের একটি নাম দিন।' });
    return;
  }
  const finalName = rawName.includes('.') ? rawName : `${rawName}.txt`;
  const buf = Buffer.from(rawContent, 'utf8');
  const fileId = generateId('fil');
  const safeDiskName = safeFileName(finalName);
  const relStoragePath = B2_CONFIG ? `${B2_FILES_PREFIX}${fileId}/${safeDiskName}` : `${fileId}/${safeDiskName}`;
  const fullDiskPath = B2_CONFIG ? null : safeResolveVaultFile(relStoragePath);
  if (!B2_CONFIG && !fullDiskPath) {
    res.status(400).json({ error: 'অবৈধ ফাইলের নাম।' });
    return;
  }
  const ext = getExt(finalName);
  const mimeType = ext === 'md' ? 'text/markdown' : 'text/plain';
  try {
    if (B2_CONFIG) {
      await b2PutObject(B2_CONFIG, relStoragePath, new Uint8Array(buf), mimeType);
    } else if (fullDiskPath) {
      fs.mkdirSync(path.dirname(fullDiskPath), { recursive: true });
      fs.writeFileSync(fullDiskPath, buf);
    }

    const now = new Date().toISOString();
    const validFolderId =
      typeof folderId === 'string' && folderId && (await folderExists(sqlDb, folderId)) ? folderId : '';
    const item: StoredFileItem = {
      id: fileId,
      ownerId: 'owner',
      name: finalName,
      originalName: finalName,
      storagePath: relStoragePath,
      mimeType,
      extension: ext,
      category: 'document',
      size: buf.length,
      folderId: validFolderId,
      starred: false,
      trashed: false,
      tags: ['নোট'],
      checksum: crypto.createHash('sha256').update(buf).digest('hex'),
      storageId: 'acct_primary_b2',
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
    };
    await insertFileRecord(sqlDb, item);
    await appendActivityRow(sqlDb, {
      action: 'upload',
      targetName: item.name,
      targetId: item.id,
      targetType: 'file',
      details: 'নতুন টেক্সট ফাইল তৈরি',
    });
    res.status(201).json({ file: item });
  } catch (err) {
    console.error('Text upload error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'টেক্সট ফাইলটি সংরক্ষণ করা যায়নি।' });
  }
});

function applyWebHeadersToExpress(res: Response, headers: Headers): void {
  headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
}

async function pipeWebStreamWithBackpressure(
  req: Request,
  res: Response,
  body: ReadableStream<Uint8Array> | null
): Promise<void> {
  if (!body) {
    res.end();
    return;
  }
  const reader = body.getReader();
  let aborted = false;
  const onClose = () => {
    aborted = true;
    void reader.cancel().catch(() => undefined);
  };
  req.once('close', onClose);
  try {
    while (!aborted && !res.writableEnded) {
      const { done, value } = await reader.read();
      if (done || aborted) break;
      const chunk = Buffer.from(value);
      if (!res.write(chunk)) {
        await new Promise<void>((resolve) => {
          const doneWait = () => {
            res.off('drain', doneWait);
            res.off('close', doneWait);
            resolve();
          };
          res.once('drain', doneWait);
          res.once('close', doneWait);
        });
      }
    }
  } catch {
    // Client aborted mid-stream or upstream reset — close cleanly without crashing.
  } finally {
    req.off('close', onClose);
    void reader.cancel().catch(() => undefined);
    if (!res.writableEnded) res.end();
  }
}

async function streamFileWithRange(
  req: Request,
  res: Response,
  file: StoredFileItem,
  forceDownload: boolean,
  isHead = false
): Promise<void> {
  const activeUnsafe = ACTIVE_UNSAFE_EXTENSIONS.includes(file.extension.toLowerCase());
  const rawRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
  const safeRange = sanitizeRangeHeader(rawRange);
  const isRemote =
    (file.storagePath.startsWith('gdrive:') && Boolean(file.storageId)) ||
    Boolean(file.storageId && file.storageId !== 'acct_primary_b2') ||
    Boolean(B2_CONFIG);

  if (isRemote) {
    const effectiveRange = isHead ? safeRange || 'bytes=0-0' : safeRange;
    const { response: upstream, providerLabel } = await openMediaUpstream({
      sql: sqlDb,
      primaryB2: B2_CONFIG,
      masterKey: process.env.STORAGE_MASTER_KEY,
      file,
      rangeHeader: effectiveRange,
    });

    if (upstream.status === 416) {
      void upstream.body?.cancel().catch(() => undefined);
      const cr = upstream.headers.get('content-range') || `bytes */${Math.max(0, file.size || 0)}`;
      res.status(416).setHeader('Content-Range', cr);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Vary', 'Range');
      res.end();
      return;
    }

    if (!upstream.ok && upstream.status !== 206) {
      void upstream.body?.cancel().catch(() => undefined);
      res.status(upstream.status === 404 ? 404 : 502).json({
        error:
          upstream.status === 404
            ? `${providerLabel}-এ ফাইলটি পাওয়া যায়নি।`
            : `${providerLabel} থেকে ফাইলটি আনা যায়নি (${upstream.status})।`,
      });
      return;
    }

    const outStatus = isHead ? (safeRange ? 206 : 200) : upstream.status === 206 ? 206 : 200;
    const outHeaders = buildMediaResponseHeaders({
      file,
      upstreamHeaders: upstream.headers,
      status: outStatus,
      forceDownload,
    });

    if (isHead) {
      const cr = upstream.headers.get('content-range');
      const totalMatch = cr?.match(/\/(\d+)$/);
      if (!safeRange && totalMatch) {
        outHeaders.set('Content-Length', totalMatch[1]);
        outHeaders.delete('Content-Range');
      } else if (!safeRange && file.size > 0) {
        outHeaders.set('Content-Length', String(file.size));
        outHeaders.delete('Content-Range');
      }
      void upstream.body?.cancel().catch(() => undefined);
      applyWebHeadersToExpress(res, outHeaders);
      res.status(outStatus).end();
      return;
    }

    applyWebHeadersToExpress(res, outHeaders);
    res.status(outStatus);
    await pipeWebStreamWithBackpressure(req, res, upstream.body);
    return;
  }

  const fullPath = safeResolveVaultFile(file.storagePath);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'সার্ভারে ফাইলটির মূল ডেটা পাওয়া যায়নি।' });
    return;
  }
  const stat = fs.statSync(fullPath);
  const total = stat.size;
  res.setHeader('Content-Type', resolveStreamMimeType(file));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Vary', 'Range');
  res.setHeader(
    'Cache-Control',
    activeUnsafe || forceDownload ? 'private, no-store' : 'private, max-age=3600'
  );
  res.setHeader(
    'Content-Disposition',
    `${activeUnsafe || forceDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`
  );
  if (safeRange) {
    const match = safeRange.match(/^bytes=(\d*)-(\d*)$/);
    if (match) {
      let start: number;
      let end: number;
      if (!match[1] && match[2]) {
        const suffix = Number(match[2]);
        start = Math.max(0, total - suffix);
        end = Math.max(0, total - 1);
      } else {
        start = match[1] ? Number(match[1]) : 0;
        end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        if (isHead) {
          res.end();
          return;
        }
        const readStream = fs.createReadStream(fullPath, { start, end });
        req.once('close', () => readStream.destroy());
        readStream.pipe(res);
        return;
      }
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
  }
  res.setHeader('Content-Length', String(total));
  if (isHead) {
    res.status(200).end();
    return;
  }
  const readStream = fs.createReadStream(fullPath);
  req.once('close', () => readStream.destroy());
  readStream.pipe(res);
}

// Public signed streaming download (with HTTP Range + HEAD) & public postcard share view
async function handlePublicDownloadRoute(req: Request, res: Response, isHead: boolean): Promise<void> {
  try {
    const payload = await verifyDownloadTokenWeb(String(req.params.token || ''), SESSION_SECRET);
    if (!payload) {
      res.status(403).json({ error: 'ডাউনলোড লিংকের মেয়াদ শেষ হয়েছে বা লিংকটি অবৈধ।' });
      return;
    }
    if (payload.shareToken) {
      const share = await getFileShareByToken(sqlDb, payload.shareToken);
      if (!share || share.revoked || Date.now() > Date.parse(share.expiresAt) || share.fileId !== payload.fileId) {
        res.status(403).json({ error: 'এই শেয়ার লিংকটি বাতিল বা মেয়াদোত্তীর্ণ হয়েছে।' });
        return;
      }
    }
    const file = await getFileRecord(sqlDb, payload.fileId);
    if (!file) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    await streamFileWithRange(req, res, file, payload.download || req.query.download === '1', isHead);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'ফাইলটি আনা যায়নি।' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

app.get('/api/public/download/:token', (req: Request, res: Response) => {
  void handlePublicDownloadRoute(req, res, false);
});
app.head('/api/public/download/:token', (req: Request, res: Response) => {
  void handlePublicDownloadRoute(req, res, true);
});

app.get('/api/public/share/:token', async (req: Request, res: Response) => {
  try {
    const shareToken = String(req.params.token || '');
    if (!/^[a-fA-F0-9]{24,128}$/.test(shareToken)) {
      res.status(404).json({ error: 'শেয়ার লিংকটি সঠিক নয়।' });
      return;
    }
    const share = await getFileShareByToken(sqlDb, shareToken);
    if (!share) {
      res.status(404).json({ error: 'শেয়ার লিংকটি পাওয়া যায়নি।' });
      return;
    }
    if (share.revoked) {
      res.status(410).json({ error: 'এই শেয়ার লিংকটি বাতিল করা হয়েছে।', revoked: true });
      return;
    }
    if (Date.now() > Date.parse(share.expiresAt)) {
      res.status(410).json({ error: 'এই শেয়ার লিংকের মেয়াদ শেষ হয়ে গেছে।', expired: true });
      return;
    }
    const file = await getFileRecord(sqlDb, share.fileId);
    if (!file || file.trashed) {
      res.status(404).json({ error: 'শেয়ার করা ফাইলটি আর পাওয়া যাচ্ছে না।' });
      return;
    }
    const exp = Math.min(Date.now() + DOWNLOAD_TOKEN_TTL_MS, Date.parse(share.expiresAt));
    const previewToken = await signDownloadTokenWeb(
      { sub: 'download', fileId: file.id, download: false, exp, shareToken: share.token },
      SESSION_SECRET
    );
    const downloadToken = await signDownloadTokenWeb(
      { sub: 'download', fileId: file.id, download: true, exp, shareToken: share.token },
      SESSION_SECRET
    );
    res.json({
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
  } catch {
    res.status(500).json({ error: 'শেয়ার তথ্য আনা যায়নি।' });
  }
});

app.post('/api/vault/files/:id/download-url', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const file = id ? await getFileRecord(sqlDb, id) : null;
    if (!file) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    const body = (req.body || {}) as { download?: unknown };
    const download = Boolean(body.download);
    const exp = Date.now() + (download ? DOWNLOAD_TOKEN_TTL_MS : STREAM_TOKEN_TTL_MS);
    const dlToken = await signDownloadTokenWeb(
      { sub: 'download', fileId: file.id, download, exp },
      SESSION_SECRET
    );
    res.json({ url: `/api/public/download/${encodeURIComponent(dlToken)}`, expiresAt: exp });
  } catch {
    res.status(500).json({ error: 'ডাউনলোড লিংক তৈরি করা যায়নি।' });
  }
});

app.post('/api/vault/files/:id/index-text', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const file = id ? await getFileRecord(sqlDb, id) : null;
    if (!file) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    const body = (req.body || {}) as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text : '';
    await updateFileIndexedText(sqlDb, file.id, text);
    res.json({ ok: true, fileId: file.id, indexedLength: text.trim().length });
  } catch {
    res.status(500).json({ error: 'টেক্সট ইনডেক্স সংরক্ষণ করা যায়নি।' });
  }
});

// Download / stream real file content with HTTP Range + HEAD support
async function handleAuthedContentRoute(req: AuthedRequest, res: Response, isHead: boolean): Promise<void> {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const file = id ? await getFileRecord(sqlDb, id) : null;
    if (!file) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    await streamFileWithRange(req, res, file, req.query.download === '1', isHead);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'ফাইলটি আনা যায়নি।' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

app.get('/api/vault/files/:id/content', requirePinSession, (req: AuthedRequest, res: Response) => {
  void handleAuthedContentRoute(req, res, false);
});
app.head('/api/vault/files/:id/content', requirePinSession, (req: AuthedRequest, res: Response) => {
  void handleAuthedContentRoute(req, res, true);
});

app.post('/api/vault/files/bulk-move', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const { fileIds, targetFolderId } = req.body as { fileIds?: unknown; targetFolderId?: unknown };
    if (!Array.isArray(fileIds)) {
      res.status(400).json({ error: 'ফাইলের তালিকা সঠিক নয়।' });
      return;
    }
    const validIds = fileIds
      .map((id) => (typeof id === 'string' ? sanitizeId(id) : null))
      .filter((id): id is string => Boolean(id));
    const dest = typeof targetFolderId === 'string' ? targetFolderId.slice(0, 128) : '';
    const moved = await bulkMoveFileRecords(sqlDb, validIds, dest);
    if (moved > 0) {
      await appendActivityRow(sqlDb, { action: 'move', targetName: `${moved} টি ফাইল`, targetType: 'file' });
    }
    res.json({ ok: true, moved });
  } catch (err) {
    console.error('Bulk move error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'ফাইল সরানো যায়নি।' });
  }
});

app.post('/api/vault/files/bulk-trash', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const { fileIds } = req.body as { fileIds?: unknown };
    if (!Array.isArray(fileIds)) {
      res.status(400).json({ error: 'ফাইলের তালিকা সঠিক নয়।' });
      return;
    }
    const validIds = fileIds
      .map((id) => (typeof id === 'string' ? sanitizeId(id) : null))
      .filter((id): id is string => Boolean(id));
    const count = await bulkTrashFileRecords(sqlDb, validIds);
    if (count > 0) {
      await appendActivityRow(sqlDb, { action: 'delete', targetName: `${count} টি ফাইল`, targetType: 'file' });
    }
    res.json({ ok: true, count });
  } catch (err) {
    console.error('Bulk trash error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'ফাইল ফেলে রাখা যায়নি।' });
  }
});

// Update file metadata (rename, star, trash, move, tags, description)
app.patch('/api/vault/files/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const file = id ? await getFileRecord(sqlDb, id) : null;
    if (!file) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    const patch = req.body as Record<string, unknown>;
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

    await updateFileRecord(sqlDb, file);
    if (typeof patch.name === 'string' && file.name !== oldName) {
      await appendActivityRow(sqlDb, {
        action: 'rename',
        targetName: file.name,
        targetId: file.id,
        targetType: 'file',
        details: `${oldName} থেকে পরিবর্তন`,
      });
    } else if (typeof patch.starred === 'boolean') {
      await appendActivityRow(sqlDb, {
        action: patch.starred ? 'star' : 'unstar',
        targetName: file.name,
        targetId: file.id,
        targetType: 'file',
      });
    } else if (typeof patch.trashed === 'boolean') {
      await appendActivityRow(sqlDb, {
        action: patch.trashed ? 'delete' : 'restore',
        targetName: file.name,
        targetId: file.id,
        targetType: 'file',
      });
    }
    res.json({ file });
  } catch (err) {
    console.error('File update error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'ফাইলের তথ্য হালনাগাদ করা যায়নি।' });
  }
});

app.delete('/api/vault/files/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const removed = id ? await getFileRecord(sqlDb, id) : null;
    if (!removed) {
      res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    await deleteFileRecord(sqlDb, removed.id);
    if (B2_CONFIG) {
      await b2DeleteObject(B2_CONFIG, removed.storagePath).catch(() => {});
    } else {
      const fullPath = safeResolveVaultFile(removed.storagePath);
      if (fullPath && fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
          const parentDir = path.dirname(fullPath);
          if (parentDir.startsWith(VAULT_FILES_DIR + path.sep) && fs.readdirSync(parentDir).length === 0) {
            fs.rmdirSync(parentDir);
          }
        } catch {
          // ignore cleanup error
        }
      }
    }
    await appendActivityRow(sqlDb, {
      action: 'permanent_delete',
      targetName: removed.name,
      targetId: removed.id,
      targetType: 'file',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('File delete error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'ফাইলটি স্থায়ীভাবে মুছে ফেলা যায়নি।' });
  }
});

app.post('/api/vault/trash/empty', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const trashedFiles = await purgeTrashRecords(sqlDb);
    if (B2_CONFIG) {
      await Promise.all(trashedFiles.map((f) => b2DeleteObject(B2_CONFIG, f.storagePath).catch(() => {})));
    } else {
      for (const file of trashedFiles) {
        const fullPath = safeResolveVaultFile(file.storagePath);
        if (fullPath && fs.existsSync(fullPath)) {
          try {
            fs.unlinkSync(fullPath);
            const parentDir = path.dirname(fullPath);
            if (parentDir.startsWith(VAULT_FILES_DIR + path.sep) && fs.readdirSync(parentDir).length === 0) {
              fs.rmdirSync(parentDir);
            }
          } catch {
            // ignore cleanup error
          }
        }
      }
    }
    await appendActivityRow(sqlDb, {
      action: 'permanent_delete',
      targetName: `${trashedFiles.length} টি আইটেম`,
      targetType: 'file',
      details: 'ফেলে রাখা অংশ খালি করা হয়েছে',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Empty trash error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'ফেলে রাখা অংশ খালি করা যায়নি।' });
  }
});

// Quick Notes (দ্রুত নোট) CRUD
app.post('/api/vault/notes', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const { title, content, color, pinned } = req.body as Record<string, unknown>;
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 140) : '';
    const cleanContent = typeof content === 'string' ? content.trim().slice(0, 4000) : '';
    if (!cleanTitle && !cleanContent) {
      res.status(400).json({ error: 'নোটের শিরোনাম বা লেখা লিখুন।' });
      return;
    }
    const now = new Date().toISOString();
    const note: StoredQuickNote = {
      id: generateId('not'),
      ownerId: 'owner',
      title: cleanTitle || 'শিরোনামহীন নোট',
      content: cleanContent,
      color: typeof color === 'string' && ALLOWED_NOTE_COLORS.includes(color) ? color : 'indigo',
      pinned: Boolean(pinned),
      createdAt: now,
      updatedAt: now,
    };
    await insertNoteRecord(sqlDb, note);
    await appendActivityRow(sqlDb, {
      action: 'note_create',
      targetName: note.title,
      targetId: note.id,
      targetType: 'note',
    });
    res.status(201).json({ note });
  } catch (err) {
    console.error('Note create error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'নোটটি সংরক্ষণ করা যায়নি।' });
  }
});

app.patch('/api/vault/notes/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const note = id ? await getNoteRecord(sqlDb, id) : null;
    if (!note) {
      res.status(404).json({ error: 'নোটটি পাওয়া যায়নি।' });
      return;
    }
    const patch = req.body as Record<string, unknown>;
    if (typeof patch.title === 'string') note.title = patch.title.trim().slice(0, 140) || 'শিরোনামহীন নোট';
    if (typeof patch.content === 'string') note.content = patch.content.trim().slice(0, 4000);
    if (typeof patch.color === 'string' && ALLOWED_NOTE_COLORS.includes(patch.color)) note.color = patch.color;
    if (typeof patch.pinned === 'boolean') note.pinned = patch.pinned;
    note.updatedAt = new Date().toISOString();
    await updateNoteRecord(sqlDb, note);
    await appendActivityRow(sqlDb, {
      action: 'note_update',
      targetName: note.title,
      targetId: note.id,
      targetType: 'note',
    });
    res.json({ note });
  } catch (err) {
    console.error('Note update error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'নোটটি হালনাগাদ করা যায়নি।' });
  }
});

app.delete('/api/vault/notes/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const removed = id ? await deleteNoteRecord(sqlDb, id) : null;
    if (!removed) {
      res.status(404).json({ error: 'নোটটি পাওয়া যায়নি।' });
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'note_delete',
      targetName: removed.title,
      targetId: removed.id,
      targetType: 'note',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Note delete error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'নোটটি মুছে ফেলা যায়নি।' });
  }
});

// Clear activities
app.delete('/api/vault/activities', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    await clearActivitiesRows(sqlDb);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'ইতিহাস মুছে ফেলা যায়নি।' });
  }
});

// Preferences update
app.patch('/api/vault/preferences', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const prefs = await getPreferencesRecord(sqlDb, DEFAULT_QUOTA);
    const patch = req.body as Record<string, unknown>;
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
    await savePreferencesRecord(sqlDb, prefs);
    res.json({ preferences: prefs });
  } catch (err) {
    console.error('Preferences update error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'পছন্দসমূহ সংরক্ষণ করা যায়নি।' });
  }
});

// Revoke device session
app.post('/api/vault/devices/:id/revoke', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const revoked = id ? await revokeDeviceRecord(sqlDb, id) : false;
    if (!revoked) {
      res.status(404).json({ error: 'ডিভাইসটি পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'ডিভাইসটি বিচ্ছিন্ন করা যায়নি।' });
  }
});

// ============================================================
// Phase 1 Real Features: Shares, Time Capsules, Constellations, Bookmarks
// ============================================================
app.get('/api/vault/shares', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const shares = await listFileShares(sqlDb);
    res.json({ shares });
  } catch {
    res.status(500).json({ error: 'শেয়ার তালিকা আনা যায়নি।' });
  }
});

app.post('/api/vault/shares', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
    const file = fileId ? await getFileRecord(sqlDb, fileId) : null;
    if (!file || file.trashed) {
      res.status(400).json({ error: 'শেয়ার করার জন্য একটি বৈধ ফাইল নির্বাচন করুন।' });
      return;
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
      token: randomHex(24),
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
    await insertFileShare(sqlDb, share);
    res.status(201).json({ share, publicPath: `/?share=${share.token}` });
  } catch {
    res.status(500).json({ error: 'শেয়ার লিংক তৈরি করা যায়নি।' });
  }
});

app.post('/api/vault/shares/:id/revoke', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const ok = id ? await revokeFileShare(sqlDb, id) : false;
    if (!ok) {
      res.status(404).json({ error: 'শেয়ার লিংকটি পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'শেয়ার লিংক বাতিল করা যায়নি।' });
  }
});

app.get('/api/vault/capsules', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const rawCapsules = await listTimeCapsules(sqlDb);
    const nowMs = Date.now();
    res.json({ capsules: rawCapsules.map((c) => redactTimeCapsule(c, nowMs)) });
  } catch {
    res.status(500).json({ error: 'সময়-সিন্দুকের তালিকা আনা যায়নি।' });
  }
});

app.post('/api/vault/capsules', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const letter = typeof body.letter === 'string' ? body.letter.trim().slice(0, 5000) : '';
    const unlockDateIso = typeof body.unlockDateIso === 'string' ? body.unlockDateIso.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(unlockDateIso)) {
      res.status(400).json({ error: 'খোলার একটি সঠিক তারিখ (YYYY-MM-DD) দিন।' });
      return;
    }
    if (!title && !letter) {
      res.status(400).json({ error: 'সিন্দুকের নাম বা চিঠির লেখা লিখুন।' });
      return;
    }
    const rawFileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
    const fileIds: string[] = [];
    for (const rawId of rawFileIds.slice(0, 20)) {
      if (typeof rawId !== 'string') continue;
      const cleanId = sanitizeId(rawId);
      if (!cleanId) continue;
      const exists = await getFileRecord(sqlDb, cleanId);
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
    await insertTimeCapsule(sqlDb, capsule);
    res.status(201).json({ capsule: redactTimeCapsule(capsule) });
  } catch {
    res.status(500).json({ error: 'সময়-সিন্দুক সংরক্ষণ করা যায়নি।' });
  }
});

app.post('/api/vault/capsules/:id/open', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const capsule = id ? await getTimeCapsuleById(sqlDb, id) : null;
    if (!capsule) {
      res.status(404).json({ error: 'সময়-সিন্দুকটি পাওয়া যায়নি।' });
      return;
    }
    if (!isCapsuleUnlockDateReached(capsule.unlockDateIso)) {
      res.status(403).json({ error: 'খোলার তারিখ এখনো আসেনি — সিন্দুকটি সিল করা আছে।' });
      return;
    }
    const openedAt = capsule.openedAt || new Date().toISOString();
    if (!capsule.openedAt) await markTimeCapsuleOpened(sqlDb, capsule.id, openedAt);
    res.json({ capsule: redactTimeCapsule({ ...capsule, openedAt }) });
  } catch {
    res.status(500).json({ error: 'সময়-সিন্দুক খোলা যায়নি।' });
  }
});

app.delete('/api/vault/capsules/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const ok = id ? await deleteTimeCapsule(sqlDb, id) : false;
    if (!ok) {
      res.status(404).json({ error: 'সময়-সিন্দুকটি পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'সময়-সিন্দুক মুছে ফেলা যায়নি।' });
  }
});

app.get('/api/vault/constellations', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const lines = await listConstellationLines(sqlDb);
    res.json({ lines });
  } catch {
    res.status(500).json({ error: 'তারা-সংগ্রহ আনা যায়নি।' });
  }
});

app.post('/api/vault/constellations', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const fromId = typeof body.fromId === 'string' ? body.fromId.trim().slice(0, 128) : '';
    const toId = typeof body.toId === 'string' ? body.toId.trim().slice(0, 128) : '';
    const fromLabel = typeof body.fromLabel === 'string' ? body.fromLabel.trim().slice(0, 160) : '';
    const toLabel = typeof body.toLabel === 'string' ? body.toLabel.trim().slice(0, 160) : '';
    if (!fromId || !toId || fromId === toId) {
      res.status(400).json({ error: 'দুটি আলাদা তারা নির্বাচন করুন।' });
      return;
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
    await insertConstellationLine(sqlDb, line);
    res.status(201).json({ line });
  } catch {
    res.status(500).json({ error: 'তারা-সংগ্রহ সংরক্ষণ করা যায়নি।' });
  }
});

app.delete('/api/vault/constellations', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    await clearConstellationLines(sqlDb);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'তারা-সংগ্রহ মুছে ফেলা যায়নি।' });
  }
});

app.delete('/api/vault/constellations/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const ok = id ? await deleteConstellationLine(sqlDb, id) : false;
    if (!ok) {
      res.status(404).json({ error: 'সংগ্রহটি পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'সংগ্রহটি মুছে ফেলা যায়নি।' });
  }
});

app.get('/api/vault/bookmarks', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const bookmarks = await listPdfBookmarks(sqlDb);
    res.json({ bookmarks });
  } catch {
    res.status(500).json({ error: 'বুকমার্ক তালিকা আনা যায়নি।' });
  }
});

app.post('/api/vault/bookmarks', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
    const pageNumber = Math.max(1, Math.min(100000, Math.round(Number(body.pageNumber || 1))));
    if (!fileId) {
      res.status(400).json({ error: 'একটি PDF ফাইল নির্বাচন করুন।' });
      return;
    }
    const file = await getFileRecord(sqlDb, fileId);
    if (!file || file.trashed) {
      res.status(404).json({ error: 'নির্বাচিত PDF ফাইলটি পাওয়া যায়নি।' });
      return;
    }
    const saved = await upsertPdfBookmark(sqlDb, {
      id: generateId('bmk'),
      fileId: file.id,
      pageNumber,
      noteBn:
        typeof body.noteBn === 'string' && body.noteBn.trim()
          ? body.noteBn.trim().slice(0, 300)
          : `পৃষ্ঠা ${pageNumber}`,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ bookmark: saved });
  } catch {
    res.status(500).json({ error: 'বুকমার্ক সংরক্ষণ করা যায়নি।' });
  }
});

app.delete('/api/vault/bookmarks/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const ok = id ? await deletePdfBookmark(sqlDb, id) : false;
    if (!ok) {
      res.status(404).json({ error: 'বুকমার্কটি পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'বুকমার্ক মুছে ফেলা যায়নি।' });
  }
});

// ============================================================
// Multi-Storage Pool Management (preserved intact; UI hidden behind flag)
// ============================================================
const MAX_POOL_QUOTA_BYTES = 100 * 1024 * 1024 * 1024 * 1024;
const MIN_POOL_QUOTA_BYTES = 1024 * 1024;

function sanitizeEnvPrefix(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 24);
  return cleaned || undefined;
}

function sanitizeQuotaBytes(raw: unknown, fallback = DEFAULT_QUOTA): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_POOL_QUOTA_BYTES, Math.min(MAX_POOL_QUOTA_BYTES, Math.round(num)));
}

// ============================================================
// Phase 2 Storage Core: Encrypted S3-Compatible Accounts
// ============================================================
app.get('/api/storage-accounts', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const payload = await listPublicStorageAccounts(
      sqlDb,
      B2_CONFIG,
      process.env.STORAGE_MASTER_KEY,
      DEFAULT_QUOTA
    );
    res.json(payload);
  } catch (err) {
    console.error('List storage accounts error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'স্টোরেজ অ্যাকাউন্টের তালিকা আনা যায়নি।' });
  }
});

app.post('/api/storage-accounts/test-draft', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const result = await testDraftStorageAccount((req.body || {}) as Record<string, unknown>);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Test draft storage account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'সংযোগ পরীক্ষা করা যায়নি।' });
  }
});

app.post('/api/storage-accounts', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const result = await createEncryptedStorageAccount(
      sqlDb,
      process.env.STORAGE_MASTER_KEY,
      (req.body || {}) as Record<string, unknown>
    );
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'storage_pool_create',
      targetName: result.account.name,
      targetId: result.account.id,
      targetType: 'security',
      details: `স্টোরেজ অ্যাকাউন্ট যুক্ত (${result.account.provider})`,
    });
    res.status(201).json(result);
  } catch (err) {
    console.error('Create storage account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'স্টোরেজ অ্যাকাউন্ট সংরক্ষণ করা যায়নি।' });
  }
});

app.post('/api/storage-accounts/:id/test', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const targetAcct = await getStorageAccountById(sqlDb, id);
    const result =
      targetAcct?.provider === 'google_drive'
        ? await testGoogleDriveAccount(sqlDb, process.env.STORAGE_MASTER_KEY, id)
        : await testSavedStorageAccount(sqlDb, B2_CONFIG, process.env.STORAGE_MASTER_KEY, id);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Test saved storage account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'সংযোগ পরীক্ষা করা যায়নি।' });
  }
});

// ============================================================
// Phase 4: Google Drive Settings, OAuth Popup Flow & Resumable Uploads
// ============================================================

function getServerAppOrigin(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (raw && /^https?:\/\//i.test(raw)) return raw;
  return `http://localhost:${PORT}`;
}

function parseCookieHeader(header: string | undefined, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function setGoogleNonceCookie(res: Response, value: string, maxAgeSeconds: number, origin: string): void {
  const isHttps = origin.startsWith('https://');
  const attrs = [
    `${GOOGLE_OAUTH_NONCE_COOKIE}=${encodeURIComponent(value)}`,
    'HttpOnly',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Path=/api/google-drive/oauth/callback',
    `Max-Age=${maxAgeSeconds}`,
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

app.get('/api/google-drive/settings', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const redirectUri = `${getServerAppOrigin()}/api/google-drive/oauth/callback`;
    const settings = await getGoogleOAuthSettings(sqlDb, process.env.STORAGE_MASTER_KEY, redirectUri);
    res.json(settings);
  } catch (err) {
    console.error('Google Drive settings error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google Drive সেটিংস পড়া যায়নি।' });
  }
});

app.put('/api/google-drive/settings', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const redirectUri = `${getServerAppOrigin()}/api/google-drive/oauth/callback`;
    const result = await saveGoogleOAuthSettings(
      sqlDb,
      process.env.STORAGE_MASTER_KEY,
      (req.body || {}) as Record<string, unknown>,
      redirectUri
    );
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Save Google Drive settings error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google Drive সেটিংস সংরক্ষণ করা যায়নি।' });
  }
});

app.post('/api/google-drive/oauth/start', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const origin = getServerAppOrigin();
    const redirectUri = `${origin}/api/google-drive/oauth/callback`;
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    const result = await startGoogleOAuthFlow(sqlDb, process.env.STORAGE_MASTER_KEY, {
      redirectUri,
      origin,
      label,
    });
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setGoogleNonceCookie(res, result.nonce, 600, origin);
    res.json({ url: result.url });
  } catch (err) {
    console.error('Start Google OAuth error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google সংযোগ শুরু করা যায়নি।' });
  }
});

app.post('/api/google-drive/accounts/:id/reconnect', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const origin = getServerAppOrigin();
    const redirectUri = `${origin}/api/google-drive/oauth/callback`;
    const result = await startGoogleOAuthFlow(sqlDb, process.env.STORAGE_MASTER_KEY, {
      redirectUri,
      origin,
      reconnectAccountId: id,
    });
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setGoogleNonceCookie(res, result.nonce, 600, origin);
    res.json({ url: result.url });
  } catch (err) {
    console.error('Reconnect Google Drive error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'পুনঃসংযোগ শুরু করা যায়নি।' });
  }
});

const handleGoogleOAuthCallback = async (req: Request, res: Response) => {
  const origin = getServerAppOrigin();
  const redirectUri = `${origin}/api/google-drive/oauth/callback`;
  setGoogleNonceCookie(res, '', 0, origin);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
    if (oauthErr) {
      res.status(400).send(
        buildOAuthCallbackHtml({
          type: 'MJ_GDRIVE_OAUTH_ERROR',
          error: `Google অনুমোদন বাতিল হয়েছে: ${oauthErr}`,
        })
      );
      return;
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const cookieNonce = parseCookieHeader(req.headers.cookie, GOOGLE_OAUTH_NONCE_COOKIE);
    const result = await completeGoogleOAuthCallback(sqlDb, process.env.STORAGE_MASTER_KEY, {
      code,
      state,
      cookieNonce,
      redirectUri,
    });
    if (!result.ok) {
      res.status(result.status >= 500 ? 500 : 400).send(
        buildOAuthCallbackHtml({ type: 'MJ_GDRIVE_OAUTH_ERROR', error: result.error })
      );
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'storage_pool_create',
      targetName: result.account.name,
      targetId: result.account.id,
      targetType: 'security',
      details: 'Google Drive OAuth সংযুক্ত হয়েছে (drive.file)',
    });
    res.status(200).send(buildOAuthCallbackHtml({ type: 'MJ_GDRIVE_OAUTH_SUCCESS' }));
  } catch (err) {
    console.error('Google OAuth callback error:', err instanceof Error ? err.message : String(err));
    res.status(500).send(
      buildOAuthCallbackHtml({
        type: 'MJ_GDRIVE_OAUTH_ERROR',
        error: 'Google সংযোগ সম্পন্ন করা যায়নি।',
      })
    );
  }
};

app.get('/api/google-drive/oauth/callback', handleGoogleOAuthCallback);
app.get('/api/google-drive/oauth/callback/', handleGoogleOAuthCallback);

app.post('/api/google-drive/accounts/:id/test', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const result = await testGoogleDriveAccount(sqlDb, process.env.STORAGE_MASTER_KEY, id);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Test Google Drive account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google Drive পরীক্ষা ব্যর্থ হয়েছে।' });
  }
});

app.post('/api/google-drive/upload/init', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const accountId = typeof body.accountId === 'string' ? sanitizeId(body.accountId) : null;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 240) : '';
    if (!accountId || !name) {
      res.status(400).json({ error: 'Google Drive অ্যাকাউন্ট ও ফাইলের নাম দিন।' });
      return;
    }
    const result = await initGoogleDriveResumableUpload(sqlDb, process.env.STORAGE_MASTER_KEY, {
      accountId,
      name,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'application/octet-stream',
      totalSize: Number(body.totalSize || 0),
      folderId: typeof body.folderId === 'string' ? body.folderId : '',
      preferredChunkBytes: body.chunkSize != null ? Number(body.chunkSize) : undefined,
    });
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Google Drive upload init error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Google Drive আপলোড শুরু করা যায়নি।' });
  }
});

app.post('/api/google-drive/upload/abort', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const accountId = typeof body.accountId === 'string' ? sanitizeId(body.accountId) : null;
    const sessionUrl = typeof body.sessionUrl === 'string' ? body.sessionUrl : '';
    if (accountId && sessionUrl) {
      await abortGoogleDriveResumableUpload(sqlDb, process.env.STORAGE_MASTER_KEY, accountId, sessionUrl);
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

app.patch('/api/storage-accounts/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const result = await updateEncryptedStorageAccount(
      sqlDb,
      process.env.STORAGE_MASTER_KEY,
      id,
      (req.body || {}) as Record<string, unknown>
    );
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Update storage account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'অ্যাকাউন্ট হালনাগাদ করা যায়নি।' });
  }
});

app.delete('/api/storage-accounts/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const confirmUnlink = Boolean((req.body as Record<string, unknown> | undefined)?.confirmUnlink);
    const result = await removeStorageAccountSafe(sqlDb, id, confirmUnlink);
    if (isServiceError(result)) {
      res.status(result.status).json({
        error: result.error,
        ...(result.requiresConfirmation ? { requiresConfirmation: true, fileCount: result.fileCount } : {}),
      });
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'storage_pool_delete',
      targetName: id,
      targetId: id,
      targetType: 'security',
      details: result.unlinkedFiles > 0 ? `${result.unlinkedFiles} টি ফাইল আনলিংক হয়েছে (ফাইল মোছা হয়নি)` : undefined,
    });
    res.json(result);
  } catch (err) {
    console.error('Delete storage account error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'অ্যাকাউন্ট সরানো যায়নি।' });
  }
});

// ============================================================
// Phase 6: Storage Routing, Folder Backups, Transfer Jobs & Scanner
// ============================================================
app.get('/api/storage-routing', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const saved = await getAppSetting<UploadRoutingConfig>(sqlDb, ROUTING_SETTING_KEY);
    res.json({ config: sanitizeRoutingConfig(saved || DEFAULT_ROUTING_CONFIG) });
  } catch (err) {
    res.status(500).json({ error: 'রাউটিং নিয়ম লোড করা যায়নি।' });
  }
});

app.put('/api/storage-routing', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const sanitized = sanitizeRoutingConfig(body.config ?? body);
    await setAppSetting(sqlDb, ROUTING_SETTING_KEY, sanitized);
    res.json({ config: sanitized });
  } catch (err) {
    res.status(500).json({ error: 'রাউটিং নিয়ম সংরক্ষণ করা যায়নি।' });
  }
});

app.post('/api/storage-routing/resolve', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const saved = await getAppSetting<UploadRoutingConfig>(sqlDb, ROUTING_SETTING_KEY);
    const config = sanitizeRoutingConfig(saved || DEFAULT_ROUTING_CONFIG);
    const listed = await listPublicStorageAccounts(
      sqlDb,
      B2_CONFIG,
      process.env.STORAGE_MASTER_KEY,
      DEFAULT_QUOTA
    );
    const resolution = selectUploadDestination({
      config,
      accounts: listed.accounts,
      file: {
        category: typeof body.category === 'string' ? body.category : 'other',
        size: Number(body.size || 0),
        folderId: typeof body.folderId === 'string' ? body.folderId : '',
      },
    });
    res.json(resolution);
  } catch (err) {
    res.status(500).json({ error: 'আপলোড গন্তব্য নির্ধারণ করা যায়নি।' });
  }
});

app.get('/api/transfer-jobs', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const jobs = await listPublicTransferJobs(sqlDb);
    res.json({ jobs });
  } catch (err) {
    res.status(500).json({ error: 'ট্রান্সফার কাজের তালিকা লোড করা যায়নি।' });
  }
});

app.post('/api/transfer-jobs', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const fileId = typeof body.fileId === 'string' ? sanitizeId(body.fileId) : null;
    const targetStorageId =
      typeof body.targetStorageId === 'string' ? sanitizeId(body.targetStorageId) : null;
    const kind = body.kind === 'move' || body.kind === 'backup' ? body.kind : 'copy';
    if (!fileId || !targetStorageId) {
      res.status(400).json({ error: 'সঠিক ফাইল ও গন্তব্য অ্যাকাউন্ট নির্বাচন করুন।' });
      return;
    }
    const result = await createTransferJob(sqlDb, { kind, fileId, targetStorageId });
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: 'ট্রান্সফার কাজ তৈরি করা যায়নি।' });
  }
});

app.post('/api/transfer-jobs/:id/step', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const jobId = sanitizeId(String(req.params.id || ''));
    if (!jobId) {
      res.status(400).json({ error: 'সঠিক জব আইডি দিন।' });
      return;
    }
    const result = await stepTransferJob(sqlDb, B2_CONFIG, process.env.STORAGE_MASTER_KEY, jobId);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'ট্রান্সফার ধাপ সম্পন্ন করা যায়নি।' });
  }
});

app.post('/api/transfer-jobs/:id/pause', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const jobId = sanitizeId(String(req.params.id || ''));
    if (!jobId) {
      res.status(400).json({ error: 'সঠিক জব আইডি দিন।' });
      return;
    }
    const result = await pauseTransferJob(sqlDb, jobId);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'ট্রান্সফার বিরত করা যায়নি।' });
  }
});

app.post('/api/transfer-jobs/:id/cancel', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const jobId = sanitizeId(String(req.params.id || ''));
    if (!jobId) {
      res.status(400).json({ error: 'সঠিক জব আইডি দিন।' });
      return;
    }
    const result = await cancelTransferJob(sqlDb, B2_CONFIG, process.env.STORAGE_MASTER_KEY, jobId);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'ট্রান্সফার বাতিল করা যায়নি।' });
  }
});

app.post('/api/storage-accounts/:id/scan', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const result = await scanStorageAccount(sqlDb, B2_CONFIG, process.env.STORAGE_MASTER_KEY, id);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'স্টোরেজ স্ক্যান করা যায়নি।' });
  }
});

app.post('/api/storage-accounts/:id/import-orphans', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'সঠিক অ্যাকাউন্ট আইডি দিন।' });
      return;
    }
    const body = (req.body || {}) as { items?: ImportOrphanRequestItem[] };
    const result = await importOrphanObjects(sqlDb, id, Array.isArray(body.items) ? body.items : []);
    if (isServiceError(result)) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'অবশিষ্ট ফাইল ইমপোর্ট করা যায়নি।' });
  }
});

app.get('/api/storage-pools', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  try {
    const pools = await listStoragePools(sqlDb);
    res.json({
      pools,
      envPools: detectConfiguredEnvPools(process.env),
      primaryPool: {
        provider: 'backblaze_b2',
        configured: Boolean(B2_CONFIG),
        backend: B2_CONFIG ? 'b2' : 'local',
        bucketName: B2_CONFIG?.bucket || 'local-preview',
        quotaBytes: DEFAULT_QUOTA,
      },
    });
  } catch {
    res.status(500).json({ error: 'স্টোরেজ পুলের তথ্য আনা যায়নি।' });
  }
});

app.post('/api/storage-pools', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    if (!name) {
      res.status(400).json({ error: 'স্টোরেজ পুলের একটি নাম দিন।' });
      return;
    }
    const provider =
      typeof body.provider === 'string' &&
      (ALLOWED_POOL_PROVIDERS as readonly string[]).includes(body.provider)
        ? (body.provider as StoredStoragePool['provider'])
        : null;
    if (!provider) {
      res.status(400).json({ error: 'সঠিক স্টোরেজ প্রোভাইডার নির্বাচন করুন।' });
      return;
    }
    const routingRule =
      typeof body.routingRule === 'string' &&
      (ALLOWED_ROUTING_RULES as readonly string[]).includes(body.routingRule)
        ? (body.routingRule as StoredStoragePool['routingRule'])
        : 'backup';
    const rawUrl = typeof body.externalUrl === 'string' ? body.externalUrl.trim() : '';
    const externalUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : undefined;
    if (rawUrl && !externalUrl) {
      res.status(400).json({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' });
      return;
    }
    const existingPools = await listStoragePools(sqlDb);
    if (existingPools.length >= 30) {
      res.status(400).json({ error: 'সর্বোচ্চ ৩০টি স্টোরেজ পুল সংরক্ষণ করা যাবে।' });
      return;
    }

    const now = new Date().toISOString();
    const pool: StoredStoragePool = {
      id: generateId('pool'),
      ownerId: 'owner',
      name,
      provider,
      quotaBytes: sanitizeQuotaBytes(body.quotaBytes),
      envPrefix: sanitizeEnvPrefix(body.envPrefix),
      bucketName: typeof body.bucketName === 'string' ? body.bucketName.trim().slice(0, 100) || undefined : undefined,
      endpointHost: typeof body.endpointHost === 'string' ? body.endpointHost.trim().slice(0, 180) || undefined : undefined,
      externalUrl,
      routingRule,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) || undefined : undefined,
      enabled: body.enabled !== false,
      createdAt: now,
      updatedAt: now,
    };
    await insertStoragePoolRecord(sqlDb, pool);
    await appendActivityRow(sqlDb, {
      action: 'storage_pool_create',
      targetName: pool.name,
      targetId: pool.id,
      targetType: 'security',
    });
    res.status(201).json({ pool });
  } catch {
    res.status(500).json({ error: 'স্টোরেজ পুল সংরক্ষণ করা যায়নি।' });
  }
});

app.patch('/api/storage-pools/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const pool = id ? await getStoragePoolRecord(sqlDb, id) : null;
    if (!pool) {
      res.status(404).json({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' });
      return;
    }
    const patch = (req.body || {}) as Record<string, unknown>;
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
    if (patch.quotaBytes !== undefined) {
      pool.quotaBytes = sanitizeQuotaBytes(patch.quotaBytes, pool.quotaBytes);
    }
    if (patch.envPrefix !== undefined) {
      pool.envPrefix = sanitizeEnvPrefix(patch.envPrefix);
    }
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
        if (!safe) {
          res.status(400).json({ error: 'শুধুমাত্র নিরাপদ http:// বা https:// লিংক দেওয়া যাবে।' });
          return;
        }
        pool.externalUrl = safe;
      } else {
        pool.externalUrl = undefined;
      }
    }
    if (typeof patch.notes === 'string') {
      pool.notes = patch.notes.trim().slice(0, 400) || undefined;
    }
    if (typeof patch.enabled === 'boolean') {
      pool.enabled = patch.enabled;
    }
    pool.updatedAt = new Date().toISOString();
    await insertStoragePoolRecord(sqlDb, pool);
    res.json({ pool });
  } catch {
    res.status(500).json({ error: 'স্টোরেজ পুল হালনাগাদ করা যায়নি।' });
  }
});

app.delete('/api/storage-pools/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeId(String(req.params.id || ''));
    const removed = id ? await deleteStoragePoolRecord(sqlDb, id) : null;
    if (!removed) {
      res.status(404).json({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' });
      return;
    }
    await appendActivityRow(sqlDb, {
      action: 'storage_pool_delete',
      targetName: removed.name,
      targetId: removed.id,
      targetType: 'security',
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'স্টোরেজ পুলটি মুছে ফেলা যায়নি।' });
  }
});

// ============================================================
// Optional Consented Private AI Metadata Search
// ============================================================

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

app.post('/api/ai-search', rateLimit(20), requirePinSession, async (req: AuthedRequest, res: Response) => {
  const { query, consent, files } = req.body as {
    query?: unknown;
    consent?: unknown;
    files?: unknown;
  };

  if (consent !== true) {
    res.status(400).json({ error: 'AI খোঁজ ব্যবহারের জন্য আপনার সুস্পষ্ট অনুমতি প্রয়োজন।' });
    return;
  }
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 240) {
    res.status(400).json({ error: 'অনুগ্রহ করে একটি সঠিক খোঁজার বাক্য লিখুন।' });
    return;
  }
  if (!Array.isArray(files)) {
    res.status(400).json({ error: 'ফাইলের তালিকা সঠিক নয়।' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'AI খোঁজ এই মুহূর্তে সক্রিয় নেই। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' });
    return;
  }

  const sanitizedMetadata = files.slice(0, 120).map((f) => {
    const item = f as Record<string, unknown>;
    return {
      id: typeof item.id === 'string' ? item.id.slice(0, 128) : '',
      name: typeof item.name === 'string' ? item.name.slice(0, 200) : '',
      extension: typeof item.extension === 'string' ? item.extension.slice(0, 20) : '',
      category: typeof item.category === 'string' ? item.category.slice(0, 30) : '',
      folderName: typeof item.folderName === 'string' ? item.folderName.slice(0, 120) : '',
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 8).map((t) => String(t).slice(0, 32)) : [],
      description: typeof item.description === 'string' ? item.description.slice(0, 160) : '',
      starred: Boolean(item.starred),
      size: typeof item.size === 'number' ? Math.round(item.size) : 0,
    };
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `User search request (Bengali/English): "${query.trim()}"\n\nAvailable file metadata JSON:\n${JSON.stringify(sanitizedMetadata)}`,
      system_instruction:
        'You are a private file metadata search matcher for a Bengali personal cloud drive called মেঘঝাঁপি. Match the user request ONLY against the provided metadata array. Return JSON matching the schema with matchedIds (most relevant first) and a short 1-sentence Bengali explanation (reasonBn). Never invent IDs not in the provided list.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            matchedIds: { type: 'array', items: { type: 'string' } },
            reasonBn: { type: 'string' },
          },
          required: ['matchedIds', 'reasonBn'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"matchedIds":[],"reasonBn":"কোনো মিল পাওয়া যায়নি।"}';
    const parsed = JSON.parse(rawText) as { matchedIds?: string[]; reasonBn?: string };
    const validIds = new Set(sanitizedMetadata.map((m) => m.id));
    const matchedIds = Array.isArray(parsed.matchedIds)
      ? parsed.matchedIds.filter((id) => typeof id === 'string' && validIds.has(id))
      : [];

    res.json({
      matchedIds,
      reasonBn: typeof parsed.reasonBn === 'string' ? parsed.reasonBn : 'মেটাডেটা থেকে মিল খুঁজে পাওয়া গেছে।',
    });
  } catch (err) {
    console.error('AI search error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'AI খোঁজ এই মুহূর্তে সাড়া দিচ্ছে না। সাধারণ স্মার্ট খোঁজ ব্যবহার করুন।' });
  }
});

// ============================================================
// Startup: initialize SQLite schema + safe backup & auto-migration
// ============================================================

async function bootstrapDatabase(): Promise<void> {
  await ensureSchema(sqlDb);

  const [state, existingPinHash] = await Promise.all([
    getVaultState(sqlDb, DEFAULT_QUOTA),
    getPinHash(sqlDb),
  ]);
  const isEmpty =
    state.files.length === 0 &&
    state.folders.length === 0 &&
    state.notes.length === 0 &&
    state.activities.length === 0 &&
    state.devices.length === 0 &&
    !existingPinHash;

  if (!isEmpty) return;

  if (fs.existsSync(LEGACY_JSON_PATH)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(BACKUPS_DIR, `vault-db.${stamp}.backup.json`);
    fs.copyFileSync(LEGACY_JSON_PATH, backupPath);

    const raw = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf8')) as Partial<VaultDb>;
    const normalizedSource = normalizeVaultDb(raw, DEFAULT_QUOTA);
    await importVaultJsonToSql(sqlDb, raw, DEFAULT_QUOTA);
    const exported = await exportSqlToVaultJson(sqlDb, DEFAULT_QUOTA);
    const parity = verifyMigrationParity(normalizedSource, exported);
    if (!parity.ok) {
      throw new Error(`SQLite migration parity failed: ${parity.mismatches.join('; ')}`);
    }
    console.log(`Migrated legacy vault-db.json to SQLite (backup preserved at ${path.relative(process.cwd(), backupPath)}).`);
    return;
  }

  if (B2_CONFIG) {
    try {
      const remoteDb = await b2ReadJson<Partial<VaultDb>>(B2_CONFIG, B2_DB_KEY);
      if (remoteDb) {
        await importVaultJsonToSql(sqlDb, remoteDb, DEFAULT_QUOTA);
        console.log('Imported Backblaze B2 vault-db.json into local SQLite mirror.');
      }
    } catch (err) {
      console.error('Failed to import vault DB from Backblaze B2:', err instanceof Error ? err.message : String(err));
    }
  }
}

async function startServer(): Promise<void> {
  await bootstrapDatabase();
  if (B2_CONFIG) {
    console.log('Backblaze B2 object storage active.');
  }

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const safeClient = transformed.code
          .replaceAll('await wsTransport.connect(handlers);', 'return;')
          .replace('ws.send(JSON.stringify(data));', 'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));');
        res.type('application/javascript').send(safeClient);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDist = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(publicDist));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(publicDist, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meghjhanpi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

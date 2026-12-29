import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  b2DeleteObject,
  b2GetObject,
  b2PutObject,
  b2ReadJson,
  b2WriteJson,
  readB2Config,
} from './shared/b2Storage';
import {
  ALLOWED_POOL_PROVIDERS,
  ALLOWED_ROUTING_RULES,
  B2_DB_KEY,
  B2_FILES_PREFIX,
  DEFAULT_QUOTA_BYTES,
  detectConfiguredEnvPools,
  sanitizeExternalUrl,
  type StoredStoragePool,
} from './shared/vaultCore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_QUOTA = Number(process.env.STORAGE_QUOTA_BYTES) || DEFAULT_QUOTA_BYTES;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB per file upload
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const B2_CONFIG = readB2Config(process.env);
const PIN_LOCK_ENABLED = process.env.PIN_LOCK_ENABLED === 'true';

// Ephemeral signing secret fallback when SESSION_SECRET isn't configured in env
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Data persistence directories (resolved relative to workspace root)
const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_FILES_DIR = path.resolve(DATA_DIR, 'vault-files');
const DB_PATH = path.resolve(DATA_DIR, 'vault-db.json');

fs.mkdirSync(VAULT_FILES_DIR, { recursive: true });

app.set('trust proxy', 1);

// ============================================================
// Cryptographic helpers for PIN verification & Bearer sessions
// ============================================================

function hashPin(pin: string, salt?: string): string {
  const realSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, realSalt, 32).toString('hex');
  return `${realSalt}:${derived}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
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

function sanitizeId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return null;
  return raw;
}

function safeFileName(raw: string): string {
  const base = raw
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .slice(0, 140);
  return base || 'file';
}

function safeResolveVaultFile(storagePath: string): string | null {
  const resolved = path.resolve(VAULT_FILES_DIR, storagePath);
  if (!resolved.startsWith(VAULT_FILES_DIR + path.sep)) return null;
  return resolved;
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

// ============================================================
// Vault JSON Store (atomic writes via temp file + rename)
// ============================================================

interface StoredFolder {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  color: string;
  icon: string;
  parentId: string;
  starred: boolean;
  trashed: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredFileItem {
  id: string;
  ownerId: string;
  name: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  extension: string;
  category: string;
  size: number;
  folderId: string;
  starred: boolean;
  trashed: boolean;
  tags: string[];
  description?: string;
  checksum?: string;
  width?: number;
  height?: number;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string | null;
}

interface StoredQuickNote {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  color: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredActivity {
  id: string;
  ownerId: string;
  action: string;
  targetName: string;
  targetId?: string;
  targetType: 'file' | 'folder' | 'note' | 'security';
  details?: string;
  createdAt: string;
}

interface StoredDevice {
  id: string;
  ownerId: string;
  deviceLabel: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
  revoked: boolean;
  lastSeenAt: string;
  createdAt: string;
}

interface StoredPreferences {
  ownerId: string;
  theme: 'dark' | 'light';
  defaultView: 'grid' | 'list' | 'mosaic';
  storageQuotaBytes: number;
  aiSearchConsent: boolean;
  autoLockMinutes: 0 | 5 | 15 | 30;
  ownerDisplayName: string;
  updatedAt: string;
}

interface VaultDb {
  pinHash?: string;
  folders: StoredFolder[];
  files: StoredFileItem[];
  notes: StoredQuickNote[];
  activities: StoredActivity[];
  devices: StoredDevice[];
  storagePools: StoredStoragePool[];
  preferences: StoredPreferences;
}

function createEmptyDb(): VaultDb {
  return {
    folders: [],
    files: [],
    notes: [],
    activities: [],
    devices: [],
    storagePools: [],
    preferences: {
      ownerId: 'owner',
      theme: 'dark',
      defaultView: 'grid',
      storageQuotaBytes: DEFAULT_QUOTA,
      aiSearchConsent: false,
      autoLockMinutes: 15,
      ownerDisplayName: 'মালিক',
      updatedAt: new Date().toISOString(),
    },
  };
}

let vaultDb: VaultDb = createEmptyDb();
try {
  if (fs.existsSync(DB_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as Partial<VaultDb>;
    vaultDb = {
      ...createEmptyDb(),
      ...parsed,
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      devices: Array.isArray(parsed.devices) ? parsed.devices : [],
      storagePools: Array.isArray(parsed.storagePools) ? parsed.storagePools : [],
      preferences: {
        ...createEmptyDb().preferences,
        ...(parsed.preferences || {}),
      },
    };
  }
} catch {
  vaultDb = createEmptyDb();
}

function persistDb(): void {
  if (B2_CONFIG) {
    void b2WriteJson(B2_CONFIG, B2_DB_KEY, vaultDb).catch((err) => {
      console.error('Backblaze B2 DB sync error:', err instanceof Error ? err.message : String(err));
    });
    return;
  }
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(vaultDb, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function appendActivity(entry: {
  action: string;
  targetName: string;
  targetId?: string;
  targetType: 'file' | 'folder' | 'note' | 'security';
  details?: string;
}): void {
  vaultDb.activities.unshift({
    id: generateId('act'),
    ownerId: 'owner',
    action: entry.action,
    targetName: entry.targetName.slice(0, 255),
    targetId: entry.targetId?.slice(0, 128),
    targetType: entry.targetType,
    details: entry.details?.slice(0, 300),
    createdAt: new Date().toISOString(),
  });
  if (vaultDb.activities.length > 250) {
    vaultDb.activities = vaultDb.activities.slice(0, 250);
  }
}

function checkConfiguredPin(candidatePin: string): boolean {
  if (vaultDb.pinHash) {
    return verifyPinHash(candidatePin, vaultDb.pinHash);
  }
  return verifyPinHash(candidatePin, DEFAULT_BOOT_PIN_HASH);
}

// ============================================================
// Signed Bearer Token Sessions (never stored in localStorage)
// ============================================================

interface TokenPayload {
  sub: 'owner';
  devId?: string;
  exp: number;
  nonce: string;
}

const revokedTokenNonces = new Set<string>();

function signSessionToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): TokenPayload | null {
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
    if (revokedTokenNonces.has(payload.nonce)) return null;
    if (payload.devId) {
      const device = vaultDb.devices.find((d) => d.id === payload.devId);
      if (device?.revoked) return null;
    }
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
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' });
    return;
  }
  req.session = payload;
  next();
}

// ============================================================
// Rate limiter & PIN brute-force lockout protection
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

const pinLockouts = new Map<string, { fails: number; lockedUntil: number }>();
const MAX_PIN_FAILS = 5;
const PIN_LOCK_DURATION_MS = 15 * 60 * 1000;

function checkPinLock(key: string): { locked: boolean; minutesLeft: number } {
  const rec = pinLockouts.get(key);
  if (!rec) return { locked: false, minutesLeft: 0 };
  if (rec.lockedUntil > Date.now()) {
    return { locked: true, minutesLeft: Math.ceil((rec.lockedUntil - Date.now()) / 60_000) };
  }
  if (rec.lockedUntil > 0 && rec.lockedUntil <= Date.now()) {
    pinLockouts.delete(key);
  }
  return { locked: false, minutesLeft: 0 };
}

function recordPinFail(key: string): { remaining: number; locked: boolean } {
  const rec = pinLockouts.get(key) || { fails: 0, lockedUntil: 0 };
  rec.fails += 1;
  if (rec.fails >= MAX_PIN_FAILS) {
    rec.lockedUntil = Date.now() + PIN_LOCK_DURATION_MS;
    pinLockouts.set(key, rec);
    return { remaining: 0, locked: true };
  }
  pinLockouts.set(key, rec);
  return { remaining: MAX_PIN_FAILS - rec.fails, locked: false };
}

function classifyExt(mime: string, ext: string): string {
  const m = mime.toLowerCase();
  const e = ext.toLowerCase();
  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'heic', 'avif'].includes(e)) return 'image';
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'].includes(e)) return 'video';
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(e)) return 'audio';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(e)) return 'archive';
  if (
    m.includes('pdf') ||
    m.startsWith('text/') ||
    ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'xml'].includes(e)
  ) return 'document';
  return 'other';
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase().slice(0, 24);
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
        folderId: folderId && vaultDb.folders.some((f) => f.id === folderId) ? folderId : '',
        starred: false,
        trashed: false,
        tags: [],
        checksum,
        width: widthHdr > 0 && widthHdr < 50000 ? Math.round(widthHdr) : undefined,
        height: heightHdr > 0 && heightHdr < 50000 ? Math.round(heightHdr) : undefined,
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };

      vaultDb.files.unshift(item);
      appendActivity({
        action: 'upload',
        targetName: item.name,
        targetId: item.id,
        targetType: 'file',
      });
      persistDb();

      res.status(201).json({ file: item });
    } catch (err) {
      console.error('Upload error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'ফাইল সংরক্ষণ করা যায়নি।' });
    }
  }
);

app.use(express.json({ limit: '2mb' }));

// ============================================================
// Public health & config endpoints
// ============================================================

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'meghjhanpi' });
});

app.get('/api/config/public', (_req: Request, res: Response) => {
  res.json({
    defaultQuotaBytes: DEFAULT_QUOTA,
    aiSearchAvailable: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    authMode: PIN_LOCK_ENABLED ? 'pin' : 'open',
    pinLockEnabled: PIN_LOCK_ENABLED,
    storageBackend: B2_CONFIG ? 'b2' : 'local',
  });
});

// Auto-session endpoint (only active when PIN_LOCK_ENABLED is false for testing)
app.post('/api/auth/auto-session', rateLimit(30), (req: Request, res: Response) => {
  if (PIN_LOCK_ENABLED) {
    res.status(403).json({ error: 'পিন লক চালু আছে। অনুগ্রহ করে সিকিউরিটি পিন দিয়ে প্রবেশ করুন।' });
    return;
  }

  const { deviceLabel, deviceType, browser, os, deviceId } = (req.body || {}) as {
    deviceLabel?: unknown;
    deviceType?: unknown;
    browser?: unknown;
    os?: unknown;
    deviceId?: unknown;
  };

  const now = new Date().toISOString();
  const safeDevId = typeof deviceId === 'string' && sanitizeId(deviceId) ? deviceId : generateId('dev');
  const existingDevice = vaultDb.devices.find((d) => d.id === safeDevId);
  const devType: 'desktop' | 'mobile' | 'tablet' =
    deviceType === 'mobile' || deviceType === 'tablet' ? deviceType : 'desktop';

  if (existingDevice) {
    existingDevice.deviceLabel = String(deviceLabel || existingDevice.deviceLabel).slice(0, 120);
    existingDevice.browser = String(browser || existingDevice.browser).slice(0, 80);
    existingDevice.os = String(os || existingDevice.os).slice(0, 80);
    existingDevice.revoked = false;
    existingDevice.lastSeenAt = now;
  } else {
    vaultDb.devices.unshift({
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
    if (vaultDb.devices.length > 30) vaultDb.devices = vaultDb.devices.slice(0, 30);
  }

  persistDb();

  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signSessionToken({
    sub: 'owner',
    devId: safeDevId,
    exp: expiresAt,
    nonce: crypto.randomBytes(12).toString('hex'),
  });

  res.json({
    token,
    displayName: vaultDb.preferences.ownerDisplayName || 'মালিক',
    deviceId: safeDevId,
    expiresAt,
  });
});

// ============================================================
// Security PIN Authentication Routes
// ============================================================

app.post('/api/auth/pin-login', rateLimit(15), (req: Request, res: Response) => {
  const { pin, deviceLabel, deviceType, browser, os, deviceId } = req.body as {
    pin?: unknown;
    deviceLabel?: unknown;
    deviceType?: unknown;
    browser?: unknown;
    os?: unknown;
    deviceId?: unknown;
  };

  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin.trim())) {
    res.status(400).json({ error: 'অনুগ্রহ করে ৪ সংখ্যার সঠিক সিকিউরিটি পিন লিখুন।' });
    return;
  }

  const lockKey = `${req.ip || 'anon'}:pin`;
  const lockStatus = checkPinLock(lockKey);
  if (lockStatus.locked) {
    res.status(429).json({
      error: `অনেকবার ভুল পিন দেওয়া হয়েছে। অনুগ্রহ করে ${lockStatus.minutesLeft} মিনিট পর আবার চেষ্টা করুন।`,
    });
    return;
  }

  if (!checkConfiguredPin(pin.trim())) {
    const fail = recordPinFail(lockKey);
    res.status(401).json({
      error: fail.locked
        ? 'অনেকবার ভুল পিন দেওয়া হয়েছে। ১৫ মিনিটের জন্য লগইন বন্ধ করা হলো।'
        : `সিকিউরিটি পিন মেলেনি। আবার চেষ্টা করুন। (বাকি চেষ্টা: ${fail.remaining} বার)`,
    });
    return;
  }

  pinLockouts.delete(lockKey);

  // Register/update device session
  const now = new Date().toISOString();
  const safeDevId = typeof deviceId === 'string' && sanitizeId(deviceId) ? deviceId : generateId('dev');
  const existingDevice = vaultDb.devices.find((d) => d.id === safeDevId);
  const devType: 'desktop' | 'mobile' | 'tablet' =
    deviceType === 'mobile' || deviceType === 'tablet' ? deviceType : 'desktop';

  if (existingDevice) {
    existingDevice.deviceLabel = String(deviceLabel || existingDevice.deviceLabel).slice(0, 120);
    existingDevice.browser = String(browser || existingDevice.browser).slice(0, 80);
    existingDevice.os = String(os || existingDevice.os).slice(0, 80);
    existingDevice.revoked = false;
    existingDevice.lastSeenAt = now;
  } else {
    vaultDb.devices.unshift({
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
    if (vaultDb.devices.length > 30) vaultDb.devices = vaultDb.devices.slice(0, 30);
  }

  appendActivity({
    action: 'login',
    targetName: 'সিকিউরিটি পিন',
    targetType: 'security',
    details: String(deviceLabel || 'পিন লগইন'),
  });
  persistDb();

  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signSessionToken({
    sub: 'owner',
    devId: safeDevId,
    exp: expiresAt,
    nonce: crypto.randomBytes(12).toString('hex'),
  });

  res.json({
    token,
    displayName: vaultDb.preferences.ownerDisplayName || 'মালিক',
    deviceId: safeDevId,
    expiresAt,
  });
});

app.post('/api/auth/logout', requirePinSession, (req: AuthedRequest, res: Response) => {
  if (req.session?.nonce) {
    revokedTokenNonces.add(req.session.nonce);
  }
  res.json({ ok: true });
});

app.post('/api/auth/change-pin', requirePinSession, rateLimit(10), (req: AuthedRequest, res: Response) => {
  const { currentPin, newPin } = req.body as { currentPin?: unknown; newPin?: unknown };
  if (typeof currentPin !== 'string' || typeof newPin !== 'string') {
    res.status(400).json({ error: 'বর্তমান এবং নতুন পিন লিখুন।' });
    return;
  }
  if (!/^\d{4}$/.test(newPin.trim())) {
    res.status(400).json({ error: 'নতুন সিকিউরিটি পিন অবশ্যই ৪ সংখ্যার হতে হবে।' });
    return;
  }
  if (!checkConfiguredPin(currentPin.trim())) {
    res.status(401).json({ error: 'বর্তমান সিকিউরিটি পিনটি সঠিক নয়।' });
    return;
  }

  vaultDb.pinHash = hashPin(newPin.trim());
  appendActivity({
    action: 'pin_change',
    targetName: 'সিকিউরিটি পিন',
    targetType: 'security',
    details: 'নতুন ৪ সংখ্যার পিন সংরক্ষিত হয়েছে',
  });
  persistDb();

  res.json({ ok: true });
});

// ============================================================
// Authenticated Vault State & CRUD Routes
// ============================================================

app.get('/api/vault/state', requirePinSession, (_req: AuthedRequest, res: Response) => {
  res.json({
    folders: vaultDb.folders,
    files: vaultDb.files,
    notes: vaultDb.notes,
    activities: vaultDb.activities,
    devices: vaultDb.devices,
    preferences: vaultDb.preferences,
  });
});

// Create starter Bengali folder set in one click
app.post('/api/vault/folders/starter', requirePinSession, (_req: AuthedRequest, res: Response) => {
  const starterDefs = [
    { name: 'ব্যক্তিগত', description: 'নিজের প্রয়োজনীয় ফাইল ও তথ্য', color: 'indigo', icon: 'heart' },
    { name: 'ছবি ও স্মৃতি', description: 'প্রিয় মুহূর্ত ও অ্যালবাম', color: 'teal', icon: 'image' },
    { name: 'গুরুত্বপূর্ণ ডকুমেন্ট', description: 'PDF, সার্টিফিকেট ও কাগজপত্র', color: 'amber', icon: 'briefcase' },
    { name: 'পড়াশোনা ও নোট', description: 'লেকচার শিট, বই ও খসড়া', color: 'emerald', icon: 'book' },
  ];
  const now = new Date().toISOString();
  const created: StoredFolder[] = [];
  for (const def of starterDefs) {
    if (vaultDb.folders.some((f) => !f.trashed && f.name === def.name)) continue;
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
    vaultDb.folders.push(fld);
    created.push(fld);
  }
  if (created.length > 0) {
    appendActivity({
      action: 'folder_create',
      targetName: `${created.length} টি প্রাথমিক খোপ`,
      targetType: 'folder',
      details: created.map((c) => c.name).join(', '),
    });
    persistDb();
  }
  res.json({ created });
});

// Folders CRUD
app.post('/api/vault/folders', requirePinSession, (req: AuthedRequest, res: Response) => {
  const { name, description, color, icon, parentId } = req.body as Record<string, unknown>;
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  if (!cleanName) {
    res.status(400).json({ error: 'খোপের একটি নাম লিখুন।' });
    return;
  }
  const allowedColors = ['indigo', 'teal', 'amber', 'rose', 'slate', 'emerald', 'violet'];
  const allowedIcons = ['folder', 'book', 'image', 'film', 'music', 'archive', 'briefcase', 'heart', 'star', 'code'];
  const now = new Date().toISOString();
  const folder: StoredFolder = {
    id: generateId('fld'),
    ownerId: 'owner',
    name: cleanName,
    description: typeof description === 'string' ? description.trim().slice(0, 400) || undefined : undefined,
    color: typeof color === 'string' && allowedColors.includes(color) ? color : 'indigo',
    icon: typeof icon === 'string' && allowedIcons.includes(icon) ? icon : 'folder',
    parentId: typeof parentId === 'string' ? parentId.slice(0, 128) : '',
    starred: false,
    trashed: false,
    createdAt: now,
    updatedAt: now,
  };
  vaultDb.folders.push(folder);
  appendActivity({ action: 'folder_create', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
  persistDb();
  res.status(201).json({ folder });
});

app.patch('/api/vault/folders/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const folder = id ? vaultDb.folders.find((f) => f.id === id) : undefined;
  if (!folder) {
    res.status(404).json({ error: 'খোপটি পাওয়া যায়নি।' });
    return;
  }
  const patch = req.body as Record<string, unknown>;
  const oldName = folder.name;
  if (typeof patch.name === 'string' && patch.name.trim()) folder.name = patch.name.trim().slice(0, 120);
  if (typeof patch.description === 'string') folder.description = patch.description.trim().slice(0, 400);
  if (typeof patch.color === 'string') folder.color = patch.color;
  if (typeof patch.icon === 'string') folder.icon = patch.icon;
  if (typeof patch.parentId === 'string') folder.parentId = patch.parentId.slice(0, 128);
  if (typeof patch.starred === 'boolean') folder.starred = patch.starred;
  if (typeof patch.trashed === 'boolean') folder.trashed = patch.trashed;
  folder.updatedAt = new Date().toISOString();

  if (typeof patch.name === 'string' && folder.name !== oldName) {
    appendActivity({ action: 'folder_rename', targetName: folder.name, targetId: folder.id, targetType: 'folder', details: `${oldName} থেকে পরিবর্তন` });
  } else if (typeof patch.starred === 'boolean') {
    appendActivity({ action: patch.starred ? 'star' : 'unstar', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
  } else if (typeof patch.trashed === 'boolean') {
    appendActivity({ action: patch.trashed ? 'delete' : 'restore', targetName: folder.name, targetId: folder.id, targetType: 'folder' });
  }
  persistDb();
  res.json({ folder });
});

app.delete('/api/vault/folders/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const idx = id ? vaultDb.folders.findIndex((f) => f.id === id) : -1;
  if (idx === -1) {
    res.status(404).json({ error: 'খোপটি পাওয়া যায়নি।' });
    return;
  }
  const [removed] = vaultDb.folders.splice(idx, 1);
  // Move files inside deleted folder safely back to root
  for (const file of vaultDb.files) {
    if (file.folderId === removed.id) file.folderId = '';
  }
  appendActivity({ action: 'folder_delete', targetName: removed.name, targetId: removed.id, targetType: 'folder' });
  persistDb();
  res.json({ ok: true });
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
  } catch (err) {
    console.error('Text upload error:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'টেক্সট ফাইলটি সংরক্ষণ করা যায়নি।' });
    return;
  }

  const now = new Date().toISOString();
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
    folderId: typeof folderId === 'string' && vaultDb.folders.some((f) => f.id === folderId) ? folderId : '',
    starred: false,
    trashed: false,
    tags: ['নোট'],
    checksum: crypto.createHash('sha256').update(buf).digest('hex'),
    createdAt: now,
    updatedAt: now,
    trashedAt: null,
  };
  vaultDb.files.unshift(item);
  appendActivity({ action: 'upload', targetName: item.name, targetId: item.id, targetType: 'file', details: 'নতুন টেক্সট ফাইল তৈরি' });
  persistDb();
  res.status(201).json({ file: item });
});

// Download / stream real file content (authenticated via Bearer header)
app.get('/api/vault/files/:id/content', requirePinSession, async (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const file = id ? vaultDb.files.find((f) => f.id === id) : undefined;
  if (!file) {
    res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
    return;
  }
  const activeUnsafe = ['svg', 'html', 'htm', 'xhtml', 'xml'].includes(file.extension.toLowerCase());
  res.setHeader('Content-Type', activeUnsafe ? 'text/plain; charset=utf-8' : file.mimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${activeUnsafe || req.query.download === '1' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);

  if (B2_CONFIG) {
    try {
      const b2Res = await b2GetObject(B2_CONFIG, file.storagePath);
      if (!b2Res.ok) {
        res.status(404).json({ error: 'Backblaze B2-তে ফাইলটি পাওয়া যায়নি।' });
        return;
      }
      const ab = await b2Res.arrayBuffer();
      res.send(Buffer.from(ab));
    } catch {
      res.status(502).json({ error: 'Backblaze B2 থেকে ফাইল আনা যায়নি।' });
    }
    return;
  }

  const fullPath = safeResolveVaultFile(file.storagePath);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'সার্ভারে ফাইলটির মূল ডেটা পাওয়া যায়নি।' });
    return;
  }
  fs.createReadStream(fullPath).pipe(res);
});

// Update file metadata (rename, star, trash, move, tags, description)
app.patch('/api/vault/files/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const file = id ? vaultDb.files.find((f) => f.id === id) : undefined;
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
  file.updatedAt = new Date().toISOString();

  if (typeof patch.name === 'string' && file.name !== oldName) {
    appendActivity({ action: 'rename', targetName: file.name, targetId: file.id, targetType: 'file', details: `${oldName} থেকে পরিবর্তন` });
  } else if (typeof patch.starred === 'boolean') {
    appendActivity({ action: patch.starred ? 'star' : 'unstar', targetName: file.name, targetId: file.id, targetType: 'file' });
  } else if (typeof patch.trashed === 'boolean') {
    appendActivity({ action: patch.trashed ? 'delete' : 'restore', targetName: file.name, targetId: file.id, targetType: 'file' });
  }
  persistDb();
  res.json({ file });
});

app.post('/api/vault/files/bulk-move', requirePinSession, (req: AuthedRequest, res: Response) => {
  const { fileIds, targetFolderId } = req.body as { fileIds?: unknown; targetFolderId?: unknown };
  if (!Array.isArray(fileIds)) {
    res.status(400).json({ error: 'ফাইলের তালিকা সঠিক নয়।' });
    return;
  }
  const dest = typeof targetFolderId === 'string' ? targetFolderId.slice(0, 128) : '';
  const now = new Date().toISOString();
  let moved = 0;
  for (const rawId of fileIds) {
    const file = vaultDb.files.find((f) => f.id === rawId);
    if (file) {
      file.folderId = dest;
      file.updatedAt = now;
      moved += 1;
    }
  }
  if (moved > 0) {
    appendActivity({ action: 'move', targetName: `${moved} টি ফাইল`, targetType: 'file' });
    persistDb();
  }
  res.json({ ok: true, moved });
});

app.post('/api/vault/files/bulk-trash', requirePinSession, (req: AuthedRequest, res: Response) => {
  const { fileIds } = req.body as { fileIds?: unknown };
  if (!Array.isArray(fileIds)) {
    res.status(400).json({ error: 'ফাইলের তালিকা সঠিক নয়।' });
    return;
  }
  const now = new Date().toISOString();
  let count = 0;
  for (const rawId of fileIds) {
    const file = vaultDb.files.find((f) => f.id === rawId);
    if (file) {
      file.trashed = true;
      file.trashedAt = now;
      file.updatedAt = now;
      count += 1;
    }
  }
  if (count > 0) {
    appendActivity({ action: 'delete', targetName: `${count} টি ফাইল`, targetType: 'file' });
    persistDb();
  }
  res.json({ ok: true, count });
});

app.delete('/api/vault/files/:id', requirePinSession, async (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const idx = id ? vaultDb.files.findIndex((f) => f.id === id) : -1;
  if (idx === -1) {
    res.status(404).json({ error: 'ফাইলটি পাওয়া যায়নি।' });
    return;
  }
  const [removed] = vaultDb.files.splice(idx, 1);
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
  appendActivity({ action: 'permanent_delete', targetName: removed.name, targetId: removed.id, targetType: 'file' });
  persistDb();
  res.json({ ok: true });
});

app.post('/api/vault/trash/empty', requirePinSession, async (_req: AuthedRequest, res: Response) => {
  const trashedFiles = vaultDb.files.filter((f) => f.trashed);
  const trashedFolders = vaultDb.folders.filter((f) => f.trashed);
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
  vaultDb.files = vaultDb.files.filter((f) => !f.trashed);
  vaultDb.folders = vaultDb.folders.filter((f) => !f.trashed);
  appendActivity({
    action: 'permanent_delete',
    targetName: `${trashedFiles.length + trashedFolders.length} টি আইটেম`,
    targetType: 'file',
    details: 'ফেলে রাখা অংশ খালি করা হয়েছে',
  });
  persistDb();
  res.json({ ok: true });
});

// Quick Notes (দ্রুত নোট) CRUD
app.post('/api/vault/notes', requirePinSession, (req: AuthedRequest, res: Response) => {
  const { title, content, color, pinned } = req.body as Record<string, unknown>;
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 140) : '';
  const cleanContent = typeof content === 'string' ? content.trim().slice(0, 4000) : '';
  if (!cleanTitle && !cleanContent) {
    res.status(400).json({ error: 'নোটের শিরোনাম বা লেখা লিখুন।' });
    return;
  }
  const allowedColors = ['indigo', 'teal', 'amber', 'rose', 'emerald', 'slate'];
  const now = new Date().toISOString();
  const note: StoredQuickNote = {
    id: generateId('not'),
    ownerId: 'owner',
    title: cleanTitle || 'শিরোনামহীন নোট',
    content: cleanContent,
    color: typeof color === 'string' && allowedColors.includes(color) ? color : 'indigo',
    pinned: Boolean(pinned),
    createdAt: now,
    updatedAt: now,
  };
  vaultDb.notes.unshift(note);
  appendActivity({ action: 'note_create', targetName: note.title, targetId: note.id, targetType: 'note' });
  persistDb();
  res.status(201).json({ note });
});

app.patch('/api/vault/notes/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const note = id ? vaultDb.notes.find((n) => n.id === id) : undefined;
  if (!note) {
    res.status(404).json({ error: 'নোটটি পাওয়া যায়নি।' });
    return;
  }
  const patch = req.body as Record<string, unknown>;
  if (typeof patch.title === 'string') note.title = patch.title.trim().slice(0, 140) || 'শিরোনামহীন নোট';
  if (typeof patch.content === 'string') note.content = patch.content.trim().slice(0, 4000);
  if (typeof patch.color === 'string') note.color = patch.color;
  if (typeof patch.pinned === 'boolean') note.pinned = patch.pinned;
  note.updatedAt = new Date().toISOString();
  appendActivity({ action: 'note_update', targetName: note.title, targetId: note.id, targetType: 'note' });
  persistDb();
  res.json({ note });
});

app.delete('/api/vault/notes/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const idx = id ? vaultDb.notes.findIndex((n) => n.id === id) : -1;
  if (idx === -1) {
    res.status(404).json({ error: 'নোটটি পাওয়া যায়নি।' });
    return;
  }
  const [removed] = vaultDb.notes.splice(idx, 1);
  appendActivity({ action: 'note_delete', targetName: removed.title, targetId: removed.id, targetType: 'note' });
  persistDb();
  res.json({ ok: true });
});

// Clear activities
app.delete('/api/vault/activities', requirePinSession, (_req: AuthedRequest, res: Response) => {
  vaultDb.activities = [];
  persistDb();
  res.json({ ok: true });
});

// Preferences update
app.patch('/api/vault/preferences', requirePinSession, (req: AuthedRequest, res: Response) => {
  const patch = req.body as Record<string, unknown>;
  if (patch.theme === 'dark' || patch.theme === 'light') vaultDb.preferences.theme = patch.theme;
  if (patch.defaultView === 'grid' || patch.defaultView === 'list' || patch.defaultView === 'mosaic') {
    vaultDb.preferences.defaultView = patch.defaultView;
  }
  if (typeof patch.aiSearchConsent === 'boolean') vaultDb.preferences.aiSearchConsent = patch.aiSearchConsent;
  if (patch.autoLockMinutes === 0 || patch.autoLockMinutes === 5 || patch.autoLockMinutes === 15 || patch.autoLockMinutes === 30) {
    vaultDb.preferences.autoLockMinutes = patch.autoLockMinutes;
  }
  if (typeof patch.ownerDisplayName === 'string' && patch.ownerDisplayName.trim()) {
    vaultDb.preferences.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 120);
  }
  vaultDb.preferences.updatedAt = new Date().toISOString();
  persistDb();
  res.json({ preferences: vaultDb.preferences });
});

// Revoke device session
app.post('/api/vault/devices/:id/revoke', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const dev = id ? vaultDb.devices.find((d) => d.id === id) : undefined;
  if (!dev) {
    res.status(404).json({ error: 'ডিভাইসটি পাওয়া যায়নি।' });
    return;
  }
  dev.revoked = true;
  dev.lastSeenAt = new Date().toISOString();
  persistDb();
  res.json({ ok: true });
});

// ============================================================
// Multi-Storage Pool Management (No private secrets ever stored)
// ============================================================
const MAX_POOL_QUOTA_BYTES = 100 * 1024 * 1024 * 1024 * 1024; // 100 TB upper bound
const MIN_POOL_QUOTA_BYTES = 1024 * 1024; // 1 MB lower bound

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

app.get('/api/storage-pools', requirePinSession, (_req: AuthedRequest, res: Response) => {
  res.json({
    pools: vaultDb.storagePools || [],
    envPools: detectConfiguredEnvPools(process.env),
    primaryPool: {
      provider: 'backblaze_b2',
      configured: Boolean(B2_CONFIG),
      backend: B2_CONFIG ? 'b2' : 'local',
      bucketName: B2_CONFIG?.bucket || 'local-preview',
      quotaBytes: DEFAULT_QUOTA,
    },
  });
});

app.post('/api/storage-pools', requirePinSession, (req: AuthedRequest, res: Response) => {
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
  if ((vaultDb.storagePools || []).length >= 30) {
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
  if (!Array.isArray(vaultDb.storagePools)) vaultDb.storagePools = [];
  vaultDb.storagePools.unshift(pool);
  appendActivity({
    action: 'storage_pool_create',
    targetName: pool.name,
    targetId: pool.id,
    targetType: 'security',
  });
  persistDb();
  res.status(201).json({ pool });
});

app.patch('/api/storage-pools/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const pool = id ? (vaultDb.storagePools || []).find((p) => p.id === id) : undefined;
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
  persistDb();
  res.json({ pool });
});

app.delete('/api/storage-pools/:id', requirePinSession, (req: AuthedRequest, res: Response) => {
  const id = sanitizeId(String(req.params.id || ''));
  const list = vaultDb.storagePools || [];
  const idx = id ? list.findIndex((p) => p.id === id) : -1;
  if (idx === -1) {
    res.status(404).json({ error: 'স্টোরেজ পুলটি পাওয়া যায়নি।' });
    return;
  }
  const [removed] = list.splice(idx, 1);
  appendActivity({
    action: 'storage_pool_delete',
    targetName: removed.name,
    targetId: removed.id,
    targetType: 'security',
  });
  persistDb();
  res.json({ ok: true });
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

async function startServer(): Promise<void> {
  if (B2_CONFIG) {
    try {
      const remoteDb = await b2ReadJson<Partial<VaultDb>>(B2_CONFIG, B2_DB_KEY);
      if (remoteDb) {
        vaultDb = {
          ...createEmptyDb(),
          ...remoteDb,
          folders: Array.isArray(remoteDb.folders) ? remoteDb.folders : [],
          files: Array.isArray(remoteDb.files) ? remoteDb.files : [],
          notes: Array.isArray(remoteDb.notes) ? remoteDb.notes : [],
          activities: Array.isArray(remoteDb.activities) ? remoteDb.activities : [],
          devices: Array.isArray(remoteDb.devices) ? remoteDb.devices : [],
          storagePools: Array.isArray(remoteDb.storagePools) ? remoteDb.storagePools : [],
          preferences: {
            ...createEmptyDb().preferences,
            ...(remoteDb.preferences || {}),
          },
        };
      }
      console.log('Backblaze B2 storage active.');
    } catch (err) {
      console.error('Failed to load vault DB from Backblaze B2:', err instanceof Error ? err.message : String(err));
    }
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

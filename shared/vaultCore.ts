/**
 * Pure Web Standards vault domain types, PBKDF2 PIN hashing, HMAC Bearer tokens,
 * and sanitization helpers shared between server.ts (Express) and
 * functions/api/[[path]].ts (Cloudflare Pages Functions).
 */

export const DEFAULT_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB (Backblaze B2 free tier)
export const MAX_UPLOAD_BYTES_NODE = 100 * 1024 * 1024; // 100 MB single-request Express ceiling
export const MAX_UPLOAD_BYTES_EDGE = 90 * 1024 * 1024; // 90 MB single-request Cloudflare ceiling (multipart has NO 90/500 MB cap)
export const MIN_PIN_LENGTH = 4;
export const MAX_PIN_LENGTH = 64;
export const DOWNLOAD_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const STREAM_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours for inline photo/video/audio playback
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
export const MAX_PIN_FAILS = 5;
export const PIN_LOCK_DURATION_MS = 15 * 60 * 1000;
export const B2_DB_KEY = '_meghjhanpi/vault-db.json';
export const B2_FILES_PREFIX = 'files/';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();
const PBKDF2_ITERATIONS = 25_000;

export interface StoredFolder {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  color: string;
  icon: string;
  parentId: string;
  starred: boolean;
  trashed: boolean;
  trashedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFileItem {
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
  thumbKey?: string;
  thumbDataUrl?: string;
  dominantColor?: string;
  capturedAt?: string;
  offlinePinned?: boolean;
  indexedText?: string;
  storageId?: string;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string | null;
}

export type StorageAccountStatus = 'connected' | 'error' | 'untested' | 'paused';
export type StorageAccountSource = 'env_primary' | 'user';
export type StorageAccountProvider =
  | 'backblaze_b2'
  | 'cloudflare_r2'
  | 'mega_s4'
  | 'custom_s3'
  | 'google_drive';

export interface StoredStorageAccount {
  id: string;
  name: string;
  provider: StorageAccountProvider;
  source: StorageAccountSource;
  endpointHost: string;
  region: string;
  bucket: string;
  pathPrefix: string;
  quotaBytes: number;
  enabled: boolean;
  status: StorageAccountStatus;
  lastError?: string | null;
  lastTestedAt?: string | null;
  usedBytesCache?: number | null;
  credentialsEnc?: string | null;
  hasCredentials: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Public view of a storage account — NEVER contains credentials or encrypted blobs. */
export interface PublicStorageAccount {
  id: string;
  name: string;
  provider: StorageAccountProvider;
  source: StorageAccountSource;
  endpointHost: string;
  region: string;
  bucket: string;
  pathPrefix: string;
  quotaBytes: number;
  enabled: boolean;
  status: StorageAccountStatus;
  lastError?: string | null;
  lastTestedAt?: string | null;
  usedBytesCache?: number | null;
  hasCredentials: boolean;
  fileCount: number;
  usedBytesByFiles: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredUploadSession {
  id: string;
  storageId: string;
  storagePath: string;
  uploadId: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  partSize: number;
  totalParts: number;
  partsJson: string;
  folderId: string;
  status: 'active' | 'paused' | 'completed' | 'aborted' | 'failed';
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTransferJob {
  id: string;
  kind: 'copy' | 'move' | 'backup';
  fileId: string;
  sourceStorageId: string;
  targetStorageId: string;
  sourcePath: string;
  targetPath: string;
  targetUploadId?: string | null;
  totalSize: number;
  partSize: number;
  transferredBytes: number;
  nextPartNumber: number;
  partsJson: string;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toPublicStorageAccount(
  account: StoredStorageAccount,
  fileStats: { fileCount?: number; usedBytesByFiles?: number } = {}
): PublicStorageAccount {
  return {
    id: account.id,
    name: account.name,
    provider: account.provider,
    source: account.source,
    endpointHost: account.endpointHost,
    region: account.region,
    bucket: account.bucket,
    pathPrefix: account.pathPrefix,
    quotaBytes: account.quotaBytes,
    enabled: account.enabled,
    status: account.enabled ? account.status : 'paused',
    lastError: account.lastError ?? null,
    lastTestedAt: account.lastTestedAt ?? null,
    usedBytesCache: account.usedBytesCache ?? null,
    hasCredentials: account.hasCredentials,
    fileCount: fileStats.fileCount ?? 0,
    usedBytesByFiles: fileStats.usedBytesByFiles ?? 0,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export interface StoredFileShare {
  id: string;
  token: string;
  fileId: string;
  title: string;
  messageBn: string;
  accentHex: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface StoredTimeCapsule {
  id: string;
  title: string;
  letter: string;
  fileIds: string[];
  unlockDateIso: string; // YYYY-MM-DD
  createdAt: string;
  openedAt?: string | null;
}

export interface PublicTimeCapsuleView {
  id: string;
  title: string;
  letter?: string;
  fileIds: string[];
  fileCount: number;
  unlockDateIso: string;
  unlocked: boolean;
  createdAt: string;
  openedAt?: string | null;
}

export interface StoredConstellationLine {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  createdAt: string;
}

export interface StoredPdfBookmark {
  id: string;
  fileId: string;
  pageNumber: number;
  noteBn: string;
  createdAt: string;
}

export interface DownloadTokenPayload {
  sub: 'download';
  fileId: string;
  download: boolean;
  exp: number;
  shareToken?: string;
}

export interface StoredQuickNote {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  color: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredActivity {
  id: string;
  ownerId: string;
  action: string;
  targetName: string;
  targetId?: string;
  targetType: 'file' | 'folder' | 'note' | 'security';
  details?: string;
  createdAt: string;
}

export interface StoredDevice {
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

export interface StoredPreferences {
  ownerId: string;
  theme: 'dark' | 'light';
  defaultView: 'grid' | 'list' | 'mosaic';
  storageQuotaBytes: number;
  aiSearchConsent: boolean;
  autoLockMinutes: 0 | 5 | 15 | 30;
  ownerDisplayName: string;
  fontChoice?: string;
  updatedAt: string;
}

export interface PinLockState {
  fails: number;
  lockedUntil: number;
}

export interface StoredStoragePool {
  id: string;
  ownerId: string;
  name: string;
  provider:
    | 'backblaze_b2'
    | 'google_drive'
    | 'cloudflare_r2'
    | 'mega'
    | 'proton_drive'
    | 'mediafire'
    | 'github_releases'
    | 'custom_s3'
    | 'webdav';
  quotaBytes: number;
  envPrefix?: string;
  bucketName?: string;
  endpointHost?: string;
  externalUrl?: string;
  routingRule: 'all' | 'image' | 'video' | 'document' | 'audio' | 'archive' | 'backup';
  notes?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultDb {
  pinHash?: string;
  revokedNonces?: string[];
  lockout?: PinLockState;
  folders: StoredFolder[];
  files: StoredFileItem[];
  notes: StoredQuickNote[];
  activities: StoredActivity[];
  devices: StoredDevice[];
  storagePools?: StoredStoragePool[];
  preferences: StoredPreferences;
}

export interface TokenPayload {
  sub: 'owner';
  devId?: string;
  exp: number;
  nonce: string;
}

export const STARTER_FOLDER_DEFS = [
  { name: 'ব্যক্তিগত', description: 'নিজের প্রয়োজনীয় ফাইল ও তথ্য', color: 'indigo', icon: 'heart' },
  { name: 'ছবি ও স্মৃতি', description: 'প্রিয় মুহূর্ত ও অ্যালবাম', color: 'teal', icon: 'image' },
  { name: 'গুরুত্বপূর্ণ ডকুমেন্ট', description: 'PDF, সার্টিফিকেট ও কাগজপত্র', color: 'amber', icon: 'briefcase' },
  { name: 'পড়াশোনা ও নোট', description: 'লেকচার শিট, বই ও খসড়া', color: 'emerald', icon: 'book' },
] as const;

export const ALLOWED_FOLDER_COLORS = ['indigo', 'teal', 'amber', 'rose', 'slate', 'emerald', 'violet'];
export const ALLOWED_FOLDER_ICONS = ['folder', 'book', 'image', 'film', 'music', 'archive', 'briefcase', 'heart', 'star', 'code'];
export const ALLOWED_NOTE_COLORS = ['indigo', 'teal', 'amber', 'rose', 'emerald', 'slate'];
export const ACTIVE_UNSAFE_EXTENSIONS = ['svg', 'html', 'htm', 'xhtml', 'xml'];

export const ALLOWED_POOL_PROVIDERS = [
  'backblaze_b2',
  'google_drive',
  'cloudflare_r2',
  'mega',
  'proton_drive',
  'mediafire',
  'github_releases',
  'custom_s3',
  'webdav',
] as const;

export const ALLOWED_ROUTING_RULES = ['all', 'image', 'video', 'document', 'audio', 'archive', 'backup'] as const;

export function sanitizeExternalUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function detectConfiguredEnvPools(env: Record<string, string | undefined>): Array<{
  prefix: string;
  provider: 'backblaze_b2' | 'cloudflare_r2' | 'custom_s3';
  configured: boolean;
  bucketName?: string;
}> {
  const candidates: Array<{ prefix: string; provider: 'backblaze_b2' | 'cloudflare_r2' | 'custom_s3' }> = [
    { prefix: 'B2_POOL_2', provider: 'backblaze_b2' },
    { prefix: 'B2_POOL_3', provider: 'backblaze_b2' },
    { prefix: 'B2_POOL_4', provider: 'backblaze_b2' },
    { prefix: 'B2_POOL_5', provider: 'backblaze_b2' },
    { prefix: 'R2', provider: 'cloudflare_r2' },
    { prefix: 'S3_POOL_2', provider: 'custom_s3' },
  ];
  return candidates.map(({ prefix, provider }) => {
    const keyId = (env[`${prefix}_KEY_ID`] || '').trim();
    const appKey = (env[`${prefix}_APPLICATION_KEY`] || '').trim();
    const bucket = (env[`${prefix}_BUCKET_NAME`] || '').trim();
    const endpoint = (env[`${prefix}_ENDPOINT`] || '').trim();
    const configured = Boolean(keyId && appKey && bucket && endpoint);
    return {
      prefix,
      provider,
      configured,
      ...(configured ? { bucketName: bucket } : {}),
    };
  });
}

export function createEmptyVaultDb(quotaBytes = DEFAULT_QUOTA_BYTES): VaultDb {
  return {
    folders: [],
    files: [],
    notes: [],
    activities: [],
    devices: [],
    storagePools: [],
    revokedNonces: [],
    preferences: {
      ownerId: 'owner',
      theme: 'dark',
      defaultView: 'grid',
      storageQuotaBytes: quotaBytes,
      aiSearchConsent: false,
      autoLockMinutes: 15,
      ownerDisplayName: 'মালিক',
      updatedAt: new Date().toISOString(),
    },
  };
}

export function normalizeVaultDb(parsed: Partial<VaultDb> | null | undefined, quotaBytes = DEFAULT_QUOTA_BYTES): VaultDb {
  const empty = createEmptyVaultDb(quotaBytes);
  if (!parsed || typeof parsed !== 'object') return empty;
  return {
    ...empty,
    ...parsed,
    folders: Array.isArray(parsed.folders) ? parsed.folders : [],
    files: Array.isArray(parsed.files) ? parsed.files : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    activities: Array.isArray(parsed.activities) ? parsed.activities : [],
    devices: Array.isArray(parsed.devices) ? parsed.devices : [],
    storagePools: Array.isArray(parsed.storagePools) ? parsed.storagePools : [],
    revokedNonces: Array.isArray(parsed.revokedNonces) ? parsed.revokedNonces.slice(-100) : [],
    preferences: {
      ...empty.preferences,
      ...(parsed.preferences || {}),
      storageQuotaBytes: quotaBytes,
    },
  };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomHex(5)}`;
}

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export async function timingSafeEqualPin(candidate: string, expected: string): Promise<boolean> {
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(`mj-pin:${candidate}`) as BufferSource));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(`mj-pin:${expected}`) as BufferSource));
  return timingSafeEqualBytes(a, b);
}

export async function hashPinWeb(pin: string, saltHex?: string): Promise<string> {
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  if (!salt) throw new Error('Invalid salt');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(pin) as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export function isPbkdf2PinHash(stored: string): boolean {
  return stored.startsWith('pbkdf2$') || stored.startsWith('pbkdf2:');
}

export async function verifyPinWeb(pin: string, stored: string): Promise<boolean> {
  const sep = stored.startsWith('pbkdf2:') ? ':' : '$';
  const parts = stored.split(sep);
  let iterations = 100_000;
  let saltHex = '';
  let expectedHex = '';
  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    iterations = Number(parts[1]) || PBKDF2_ITERATIONS;
    saltHex = parts[2];
    expectedHex = parts[3];
  } else if (parts.length === 3 && parts[0] === 'pbkdf2') {
    saltHex = parts[1];
    expectedHex = parts[2];
  } else {
    return false;
  }
  const expected = hexToBytes(expectedHex);
  const salt = hexToBytes(saltHex);
  if (!salt || !expected) return false;
  try {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      TEXT_ENCODER.encode(pin) as BufferSource,
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
      keyMaterial,
      256
    );
    return timingSafeEqualBytes(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

export async function verifyEdgePin(candidate: string, pinHash: string | null): Promise<boolean> {
  if (pinHash) {
    if (isPbkdf2PinHash(pinHash)) {
      return verifyPinWeb(candidate, pinHash);
    }
    // Non-PBKDF2 hashes (such as Node scrypt) cannot be verified inside Workers
    return false;
  }
  return timingSafeEqualPin(candidate, '8815');
}

export interface MigrationNeededInfo {
  needed: true;
  sourceKey: string;
  counts: {
    folders: number;
    files: number;
    notes: number;
    storagePools: number;
  };
}

export function countLegacyVaultRecords(db: Partial<VaultDb> | null | undefined): {
  folders: number;
  files: number;
  notes: number;
  storagePools: number;
  total: number;
} {
  if (!db || typeof db !== 'object') {
    return { folders: 0, files: 0, notes: 0, storagePools: 0, total: 0 };
  }
  const folders = Array.isArray(db.folders) ? db.folders.length : 0;
  const files = Array.isArray(db.files) ? db.files.length : 0;
  const notes = Array.isArray(db.notes) ? db.notes.length : 0;
  const storagePools = Array.isArray(db.storagePools) ? db.storagePools.length : 0;
  return { folders, files, notes, storagePools, total: folders + files + notes + storagePools };
}

export function detectUnimportedB2Migration(
  sqlCounts: { folders: number; files: number; notes: number; storagePools?: number },
  b2LegacyDb: Partial<VaultDb> | null | undefined
): MigrationNeededInfo | null {
  const sqlTotal =
    sqlCounts.folders + sqlCounts.files + sqlCounts.notes + (sqlCounts.storagePools ?? 0);
  if (sqlTotal > 0) return null;
  const legacy = countLegacyVaultRecords(b2LegacyDb);
  if (legacy.total === 0) return null;
  return {
    needed: true,
    sourceKey: B2_DB_KEY,
    counts: {
      folders: legacy.folders,
      files: legacy.files,
      notes: legacy.notes,
      storagePools: legacy.storagePools,
    },
  };
}

export async function deriveSigningSecretHex(env: {
  SESSION_SECRET?: string;
  B2_APPLICATION_KEY?: string;
}): Promise<string> {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim()) {
    return env.SESSION_SECRET.trim();
  }
  if (env.B2_APPLICATION_KEY && env.B2_APPLICATION_KEY.trim()) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      TEXT_ENCODER.encode(`meghjhanpi-session-v1:${env.B2_APPLICATION_KEY.trim()}`) as BufferSource
    );
    return bytesToHex(new Uint8Array(digest));
  }
  return randomHex(32);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

export async function signTokenWeb(payload: TokenPayload, secret: string): Promise<string> {
  const encoded = toBase64Url(TEXT_ENCODER.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(encoded) as BufferSource);
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyTokenWeb(
  token: string,
  secret: string,
  db?: VaultDb
): Promise<TokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sigB64] = parts;
  if (!encoded || !sigB64) return null;
  const providedSig = fromBase64Url(sigB64);
  if (!providedSig) return null;

  try {
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(encoded) as BufferSource)
    );
    if (!timingSafeEqualBytes(providedSig, expectedSig)) return null;

    const payloadBytes = fromBase64Url(encoded);
    if (!payloadBytes) return null;
    const payload = JSON.parse(TEXT_DECODER.decode(payloadBytes)) as TokenPayload;
    if (!payload || payload.sub !== 'owner' || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    if (db?.revokedNonces?.includes(payload.nonce)) return null;
    if (payload.devId && db) {
      const device = db.devices.find((d) => d.id === payload.devId);
      if (device?.revoked) return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function isValidPinOrPassphrase(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= MIN_PIN_LENGTH && trimmed.length <= MAX_PIN_LENGTH;
}

export function isCapsuleUnlockDateReached(unlockDateIso: string, nowMs = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(unlockDateIso)) return false;
  const unlockMs = Date.parse(`${unlockDateIso}T00:00:00.000Z`);
  if (!Number.isFinite(unlockMs)) return false;
  return nowMs >= unlockMs;
}

/**
 * Strictly redacts a time capsule's letter and attached fileIds before its unlock date.
 */
export function redactTimeCapsule(
  capsule: StoredTimeCapsule,
  nowMs = Date.now()
): PublicTimeCapsuleView {
  const unlocked = isCapsuleUnlockDateReached(capsule.unlockDateIso, nowMs);
  return {
    id: capsule.id,
    title: capsule.title,
    ...(unlocked ? { letter: capsule.letter } : {}),
    fileIds: unlocked ? capsule.fileIds : [],
    fileCount: capsule.fileIds.length,
    unlockDateIso: capsule.unlockDateIso,
    unlocked,
    createdAt: capsule.createdAt,
    openedAt: capsule.openedAt ?? null,
  };
}

export async function signDownloadTokenWeb(
  payload: DownloadTokenPayload,
  secret: string
): Promise<string> {
  const encoded = toBase64Url(TEXT_ENCODER.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(encoded) as BufferSource);
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyDownloadTokenWeb(
  token: string,
  secret: string,
  nowMs = Date.now()
): Promise<DownloadTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sigB64] = parts;
  if (!encoded || !sigB64) return null;
  const providedSig = fromBase64Url(sigB64);
  if (!providedSig) return null;
  try {
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(encoded) as BufferSource)
    );
    if (!timingSafeEqualBytes(providedSig, expectedSig)) return null;
    const payloadBytes = fromBase64Url(encoded);
    if (!payloadBytes) return null;
    const payload = JSON.parse(TEXT_DECODER.decode(payloadBytes)) as DownloadTokenPayload;
    if (
      !payload ||
      payload.sub !== 'download' ||
      typeof payload.fileId !== 'string' ||
      !sanitizeId(payload.fileId) ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (nowMs > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return null;
  return raw;
}

export function safeFileName(raw: string): string {
  const base = raw
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .slice(0, 140);
  return base || 'file';
}

export function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase().slice(0, 24);
}

export function classifyExt(mime: string, ext: string): string {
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

export function appendActivityToDb(
  db: VaultDb,
  entry: {
    action: string;
    targetName: string;
    targetId?: string;
    targetType: 'file' | 'folder' | 'note' | 'security';
    details?: string;
  }
): void {
  db.activities.unshift({
    id: generateId('act'),
    ownerId: 'owner',
    action: entry.action,
    targetName: entry.targetName.slice(0, 255),
    targetId: entry.targetId?.slice(0, 128),
    targetType: entry.targetType,
    details: entry.details?.slice(0, 300),
    createdAt: new Date().toISOString(),
  });
  if (db.activities.length > 250) {
    db.activities = db.activities.slice(0, 250);
  }
}

import type {
  ActivityLog,
  AuthSession,
  AutoLockMinutes,
  DeviceSession,
  EnvPoolStatus,
  FileItem,
  Folder,
  FolderColor,
  FolderIconName,
  NoteColor,
  PoolRoutingRule,
  QuickNote,
  StoragePool,
  StoragePoolProvider,
  ThemeMode,
  UserPreferences,
  ViewMode,
} from '../types/cloud';
import { detectDeviceMeta, generateEntityId } from '../utils/fileHelpers';
import { getOfflineCachedBlob } from '../utils/offlineCache';
import {
  computeRetryBackoffMs,
  isRetryableUploadError,
  parsePendingResumeEntries,
  type PendingResumeEntry,
} from '../utils/uploadResilience';
import { buildZipArchive, type ZipEntryInput } from '../utils/zipBuilder';

const DEVICE_STORAGE_KEY = 'meghjhanpi_device_id';
const MULTIPART_RESUME_KEY = 'meghjhanpi_multipart_resume_v1';
const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MiB

export class UnauthorizedError extends Error {
  constructor(message = 'সেশনের মেয়াদ শেষ হয়েছে। আবার সিকিউরিটি পিন দিয়ে প্রবেশ করুন।') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export function getLocalDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) return existing;
    const created = generateEntityId('dev');
    localStorage.setItem(DEVICE_STORAGE_KEY, created);
    return created;
  } catch {
    return generateEntityId('dev');
  }
}

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

function mapFolder(raw: Record<string, unknown>): Folder {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    name: String(raw.name || ''),
    description: typeof raw.description === 'string' ? raw.description : undefined,
    color: (raw.color as FolderColor) || 'indigo',
    icon: (raw.icon as FolderIconName) || 'folder',
    parentId: typeof raw.parentId === 'string' ? raw.parentId : '',
    starred: Boolean(raw.starred),
    trashed: Boolean(raw.trashed),
    trashedAt: raw.trashedAt ? toDate(raw.trashedAt) : null,
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

function mapFile(raw: Record<string, unknown>): FileItem {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    name: String(raw.name || ''),
    originalName: String(raw.originalName || raw.name || ''),
    storagePath: String(raw.storagePath || ''),
    mimeType: String(raw.mimeType || 'application/octet-stream'),
    extension: String(raw.extension || ''),
    category: (raw.category as FileItem['category']) || 'other',
    size: Number(raw.size || 0),
    folderId: typeof raw.folderId === 'string' ? raw.folderId : '',
    starred: Boolean(raw.starred),
    trashed: Boolean(raw.trashed),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    description: typeof raw.description === 'string' ? raw.description : undefined,
    checksum: typeof raw.checksum === 'string' ? raw.checksum : undefined,
    width: typeof raw.width === 'number' ? raw.width : undefined,
    height: typeof raw.height === 'number' ? raw.height : undefined,
    thumbDataUrl: typeof raw.thumbDataUrl === 'string' ? raw.thumbDataUrl : undefined,
    dominantColor: typeof raw.dominantColor === 'string' ? raw.dominantColor : undefined,
    capturedAt: raw.capturedAt ? toDate(raw.capturedAt) : null,
    offlinePinned: Boolean(raw.offlinePinned),
    indexedText: typeof raw.indexedText === 'string' && raw.indexedText.trim() ? raw.indexedText : undefined,
    storageId: typeof raw.storageId === 'string' && raw.storageId.trim() ? raw.storageId : undefined,
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
    trashedAt: raw.trashedAt ? toDate(raw.trashedAt) : null,
  };
}

function mapNote(raw: Record<string, unknown>): QuickNote {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    title: String(raw.title || ''),
    content: String(raw.content || ''),
    color: (raw.color as NoteColor) || 'indigo',
    pinned: Boolean(raw.pinned),
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

function mapActivity(raw: Record<string, unknown>): ActivityLog {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    action: (raw.action as ActivityLog['action']) || 'upload',
    targetName: String(raw.targetName || ''),
    targetId: typeof raw.targetId === 'string' ? raw.targetId : undefined,
    targetType: (raw.targetType as ActivityLog['targetType']) || 'file',
    details: typeof raw.details === 'string' ? raw.details : undefined,
    createdAt: toDate(raw.createdAt),
  };
}

function mapDevice(raw: Record<string, unknown>): DeviceSession {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    deviceLabel: String(raw.deviceLabel || 'ব্যক্তিগত ডিভাইস'),
    deviceType: (raw.deviceType as DeviceSession['deviceType']) || 'desktop',
    browser: String(raw.browser || 'Browser'),
    os: String(raw.os || 'OS'),
    revoked: Boolean(raw.revoked),
    lastSeenAt: toDate(raw.lastSeenAt),
    createdAt: toDate(raw.createdAt),
  };
}

export function mapPreferences(raw: Record<string, unknown>): UserPreferences {
  const autoLock = raw.autoLockMinutes;
  const validAutoLock: AutoLockMinutes =
    autoLock === 0 || autoLock === 5 || autoLock === 15 || autoLock === 30 ? autoLock : 15;
  const viewRaw = raw.defaultView;
  const defaultView: ViewMode =
    viewRaw === 'list' ? 'list' : viewRaw === 'mosaic' ? 'mosaic' : 'grid';
  return {
    ownerId: String(raw.ownerId || 'owner'),
    theme: raw.theme === 'light' ? 'light' : 'dark',
    defaultView,
    storageQuotaBytes: Number(raw.storageQuotaBytes || 10 * 1024 * 1024 * 1024),
    aiSearchConsent: Boolean(raw.aiSearchConsent),
    autoLockMinutes: validAutoLock,
    ownerDisplayName: typeof raw.ownerDisplayName === 'string' ? raw.ownerDisplayName : 'মালিক',
    updatedAt: toDate(raw.updatedAt),
  };
}

async function apiJson<T>(
  url: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }

  if (res.status === 401 && options.token) {
    throw new UnauthorizedError(typeof data.error === 'string' ? data.error : undefined);
  }
  if (!res.ok) {
    if (typeof data.error === 'string' && data.error.trim()) {
      throw new Error(data.error);
    }
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        `এই ঠিকানায় সার্ভার API চালু নেই (HTTP ${res.status})। অনুগ্রহ করে মূল Cloudflare Pages লিংকটি ব্যবহার করুন।`
      );
    }
    if (res.status >= 500) {
      throw new Error(
        `সার্ভারে সাময়িক ত্রুটি হয়েছে (HTTP ${res.status})। Backblaze B2 সেটিংস ও ডিপ্লয়মেন্ট যাচাই করুন।`
      );
    }
    throw new Error('সার্ভারের সাথে যোগাযোগ করা যায়নি।');
  }
  return data as T;
}

export async function fetchPublicConfig(): Promise<{
  defaultQuotaBytes: number;
  aiSearchAvailable: boolean;
  authMode: string;
  storageBackend?: 'b2' | 'local' | 'unconfigured';
}> {
  return apiJson('/api/config/public');
}

export async function pinLogin(pin: string): Promise<AuthSession> {
  const meta = detectDeviceMeta();
  const deviceId = getLocalDeviceId();
  const data = await apiJson<{
    token: string;
    displayName: string;
    deviceId: string;
    expiresAt: number;
  }>('/api/auth/pin-login', {
    method: 'POST',
    body: {
      pin,
      deviceId,
      deviceLabel: meta.deviceLabel,
      deviceType: meta.deviceType,
      browser: meta.browser,
      os: meta.os,
    },
  });
  return {
    token: data.token,
    displayName: data.displayName,
    expiresAt: data.expiresAt,
  };
}

export async function logoutSession(token: string): Promise<void> {
  await apiJson('/api/auth/logout', { method: 'POST', token }).catch(() => {
    // ignore errors when clearing local session
  });
}

export async function changePin(token: string, currentPin: string, newPin: string): Promise<void> {
  await apiJson('/api/auth/change-pin', {
    method: 'POST',
    token,
    body: { currentPin, newPin },
  });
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

export interface VaultStateResponse {
  folders: Folder[];
  files: FileItem[];
  notes: QuickNote[];
  activities: ActivityLog[];
  devices: DeviceSession[];
  preferences: UserPreferences;
  migrationNeeded?: MigrationNeededInfo | null;
}

export async function fetchVaultState(token: string): Promise<VaultStateResponse> {
  const data = await apiJson<{
    folders: Record<string, unknown>[];
    files: Record<string, unknown>[];
    notes: Record<string, unknown>[];
    activities: Record<string, unknown>[];
    devices: Record<string, unknown>[];
    preferences: Record<string, unknown>;
    migrationNeeded?: MigrationNeededInfo | null;
  }>('/api/vault/state', { token });
  return {
    folders: (data.folders || []).map(mapFolder),
    files: (data.files || []).map(mapFile),
    notes: (data.notes || []).map(mapNote),
    activities: (data.activities || []).map(mapActivity),
    devices: (data.devices || []).map(mapDevice),
    preferences: mapPreferences(data.preferences || {}),
    migrationNeeded: data.migrationNeeded || null,
  };
}

// Folders
export async function createStarterFolders(token: string): Promise<Folder[]> {
  const data = await apiJson<{ created: Record<string, unknown>[] }>('/api/vault/folders/starter', {
    method: 'POST',
    token,
  });
  return (data.created || []).map(mapFolder);
}

export async function createVaultFolder(
  token: string,
  payload: {
    name: string;
    description?: string;
    color: FolderColor;
    icon: FolderIconName;
    parentId: string;
  }
): Promise<Folder> {
  const data = await apiJson<{ folder: Record<string, unknown> }>('/api/vault/folders', {
    method: 'POST',
    token,
    body: payload,
  });
  return mapFolder(data.folder);
}

export async function updateVaultFolder(
  token: string,
  folderId: string,
  patch: Partial<Pick<Folder, 'name' | 'description' | 'color' | 'icon' | 'parentId' | 'starred' | 'trashed'>>
): Promise<Folder> {
  const data = await apiJson<{ folder: Record<string, unknown> }>(`/api/vault/folders/${encodeURIComponent(folderId)}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
  return mapFolder(data.folder);
}

export async function deleteVaultFolder(token: string, folderId: string): Promise<void> {
  await apiJson(`/api/vault/folders/${encodeURIComponent(folderId)}`, {
    method: 'DELETE',
    token,
  });
}

// Files
function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return Promise.resolve({});
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || undefined, height: img.naturalHeight || undefined };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({});
    };
    img.src = objectUrl;
  });
}

export interface UploadProgressInfo {
  progress: number;
  bytesTransferred: number;
  totalBytes: number;
}

export interface UploadVaultOptions {
  useMultipart?: boolean;
}

interface MultipartResumeRecord {
  fileId: string;
  uploadId: string;
  storagePath: string;
  partSize: number;
  totalParts: number;
  name: string;
  size: number;
  lastModified: number;
  folderId: string;
  updatedAt: number;
}

function readMultipartResumeMap(): Record<string, MultipartResumeRecord> {
  try {
    const raw = localStorage.getItem(MULTIPART_RESUME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, MultipartResumeRecord>;
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const fresh: Record<string, MultipartResumeRecord> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.uploadId === 'string' && v.updatedAt > cutoff) {
        fresh[k] = v;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

export function listPendingMultipartResumeRecords(): PendingResumeEntry[] {
  try {
    return parsePendingResumeEntries(localStorage.getItem(MULTIPART_RESUME_KEY));
  } catch {
    return [];
  }
}

export function removeMultipartResumeRecord(resumeKey: string): void {
  saveMultipartResumeRecord(resumeKey, null);
}

export async function fetchUnfinishedUploadSessions(
  token: string
): Promise<Array<{ id: string; fileName: string; totalSize: number; folderId: string; status: string }>> {
  const data = await apiJson<{
    sessions: Array<{ id: string; fileName: string; totalSize: number; folderId: string; status: string }>;
  }>('/api/vault/files/multipart/sessions', { token });
  return Array.isArray(data.sessions) ? data.sessions : [];
}

function saveMultipartResumeRecord(key: string, rec: MultipartResumeRecord | null): void {
  try {
    const map = readMultipartResumeMap();
    if (rec) map[key] = rec;
    else delete map[key];
    localStorage.setItem(MULTIPART_RESUME_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const MULTIPART_PARALLEL_WORKERS = 3;
const MULTIPART_MAX_RETRIES = 3;

function uploadChunkThroughProxy(
  token: string,
  storagePath: string,
  uploadId: string,
  partNumber: number,
  chunk: Blob,
  onProgress: (loaded: number) => void,
  registerXhr: (xhr: XMLHttpRequest) => void,
  unregisterXhr: (xhr: XMLHttpRequest) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({
      storagePath,
      uploadId,
      partNumber: String(partNumber),
    });
    const xhr = new XMLHttpRequest();
    registerXhr(xhr);
    xhr.open('POST', `/api/vault/files/multipart/upload-part?${qs.toString()}`, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('x-part-size', String(chunk.size));
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) onProgress(evt.loaded);
    };
    xhr.onload = () => {
      unregisterXhr(xhr);
      if (xhr.status === 401) {
        reject(new UnauthorizedError());
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          partNumber?: number;
          etag?: string;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.etag) {
          resolve(String(parsed.etag).replace(/^"|"$/g, ''));
          return;
        }
        reject(new Error(parsed.error || `পার্ট আপলোড ব্যর্থ হয়েছে (HTTP ${xhr.status})।`));
      } catch {
        reject(new Error(`পার্ট আপলোড ব্যর্থ হয়েছে (HTTP ${xhr.status})।`));
      }
    };
    xhr.onerror = () => {
      unregisterXhr(xhr);
      reject(new Error('নেটওয়ার্ক ত্রুটির কারণে পার্ট আপলোড ব্যর্থ হয়েছে।'));
    };
    xhr.onabort = () => {
      unregisterXhr(xhr);
      const err = new Error('আপলোড বাতিল করা হয়েছে।') as Error & { code?: string };
      err.code = 'upload/canceled';
      reject(err);
    };
    xhr.send(chunk);
  });
}

function uploadVaultFileDirect(
  token: string,
  file: File,
  resolvedName: string,
  targetFolderId: string,
  dims: { width?: number; height?: number },
  onProgress: (info: UploadProgressInfo) => void,
  registerXhr: (xhr: XMLHttpRequest | null) => void
): Promise<FileItem> {
  return new Promise<FileItem>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    registerXhr(xhr);
    xhr.open('POST', '/api/vault/files/upload', true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('x-file-name', encodeURIComponent(resolvedName));
    xhr.setRequestHeader('x-original-name', encodeURIComponent(file.name));
    xhr.setRequestHeader('x-folder-id', targetFolderId || '');
    xhr.setRequestHeader('x-mime-type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('x-file-size', String(file.size));
    if (dims.width) xhr.setRequestHeader('x-image-width', String(dims.width));
    if (dims.height) xhr.setRequestHeader('x-image-height', String(dims.height));

    xhr.upload.onprogress = (evt) => {
      const total = evt.lengthComputable && evt.total > 0 ? evt.total : file.size || 1;
      const pct = Math.min(99, Math.round((evt.loaded / total) * 100));
      onProgress({ progress: pct, bytesTransferred: evt.loaded, totalBytes: total });
    };

    xhr.onload = () => {
      registerXhr(null);
      if (xhr.status === 401) {
        reject(new UnauthorizedError());
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as { file?: Record<string, unknown>; error?: string };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.file) {
          onProgress({ progress: 100, bytesTransferred: file.size, totalBytes: file.size });
          resolve(mapFile(parsed.file));
        } else {
          reject(new Error(parsed.error || 'ফাইল আপলোড সম্পন্ন করা যায়নি।'));
        }
      } catch {
        reject(new Error('সার্ভারের উত্তর পড়া যায়নি।'));
      }
    };

    xhr.onerror = () => {
      registerXhr(null);
      reject(new Error('নেটওয়ার্ক ত্রুটির কারণে আপলোড ব্যর্থ হয়েছে।'));
    };

    xhr.onabort = () => {
      registerXhr(null);
      const err = new Error('আপলোড বাতিল করা হয়েছে।') as Error & { code?: string };
      err.code = 'upload/canceled';
      reject(err);
    };

    xhr.send(file);
  });
}

export function uploadVaultFile(
  token: string,
  file: File,
  resolvedName: string,
  targetFolderId: string,
  onProgress: (info: UploadProgressInfo) => void,
  options: UploadVaultOptions = {}
): { promise: Promise<FileItem>; cancel: () => void; pause: () => void } {
  const activeXhrs = new Set<XMLHttpRequest>();
  let cancelled = false;
  let paused = false;
  let activeMultipart: { storagePath: string; uploadId: string; resumeKey: string } | null = null;

  const makeCanceledError = () => {
    const err = new Error('আপলোড বাতিল করা হয়েছে।') as Error & { code?: string };
    err.code = 'upload/canceled';
    return err;
  };

  const makePausedError = () => {
    const err = new Error('আপলোড বিরতিতে রাখা হয়েছে।') as Error & { code?: string };
    err.code = 'upload/paused';
    return err;
  };

  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  const promise = (async () => {
    const dims = await readImageDimensions(file);
    if (paused) throw makePausedError();
    if (cancelled) throw makeCanceledError();

    const shouldTryMultipart = options.useMultipart !== false && file.size >= MULTIPART_THRESHOLD_BYTES;
    if (shouldTryMultipart) {
      const resumeKey = `${file.name}|${file.size}|${file.lastModified}|${targetFolderId || ''}`;
      let session: MultipartResumeRecord | null = readMultipartResumeMap()[resumeKey] || null;
      let existingParts: Array<{ partNumber: number; etag: string }> = [];

      if (session) {
        try {
          const listed = await apiJson<{ parts: Array<{ partNumber: number; etag: string }> }>(
            '/api/vault/files/multipart/list-parts',
            {
              method: 'POST',
              token,
              body: { storagePath: session.storagePath, uploadId: session.uploadId },
            }
          );
          existingParts = Array.isArray(listed.parts) ? listed.parts : [];
        } catch {
          session = null;
          saveMultipartResumeRecord(resumeKey, null);
        }
      }

      if (!session) {
        const initRes = await apiJson<{
          mode: 'direct-fallback' | 'b2-multipart' | 'proxy-multipart';
          fileId?: string;
          uploadId?: string;
          storagePath?: string;
          partSize?: number;
          totalParts?: number;
        }>('/api/vault/files/multipart/init', {
          method: 'POST',
          token,
          body: {
            name: resolvedName,
            size: file.size,
            mimeType: file.type || 'application/octet-stream',
            folderId: targetFolderId || '',
          },
        });

        if (initRes.mode === 'direct-fallback' || !initRes.fileId || !initRes.uploadId || !initRes.storagePath) {
          if (cancelled) throw makeCanceledError();
          return uploadVaultFileDirect(token, file, resolvedName, targetFolderId, dims, onProgress, (x) => {
            if (x) activeXhrs.add(x);
            else activeXhrs.clear();
          });
        }

        const defaultPartSize = 16 * 1024 * 1024;
        session = {
          fileId: initRes.fileId,
          uploadId: initRes.uploadId,
          storagePath: initRes.storagePath,
          partSize: initRes.partSize || defaultPartSize,
          totalParts: initRes.totalParts || Math.max(1, Math.ceil(file.size / (initRes.partSize || defaultPartSize))),
          name: resolvedName,
          size: file.size,
          lastModified: file.lastModified,
          folderId: targetFolderId || '',
          updatedAt: Date.now(),
        };
        saveMultipartResumeRecord(resumeKey, session);
      }

      activeMultipart = {
        storagePath: session.storagePath,
        uploadId: session.uploadId,
        resumeKey,
      };

      const completedMap = new Map<number, string>();
      const partLoadedMap = new Map<number, number>();
      for (const p of existingParts) {
        if (p.partNumber >= 1 && p.etag) {
          completedMap.set(p.partNumber, p.etag.replace(/^"|"$/g, ''));
          const start = (p.partNumber - 1) * session.partSize;
          partLoadedMap.set(p.partNumber, Math.min(session.partSize, Math.max(0, file.size - start)));
        }
      }

      const emitAggregateProgress = () => {
        let sum = 0;
        for (const v of partLoadedMap.values()) sum += v;
        const clamped = Math.min(file.size, sum);
        onProgress({
          progress: Math.min(99, Math.round((clamped / Math.max(1, file.size)) * 100)),
          bytesTransferred: clamped,
          totalBytes: file.size,
        });
      };

      if (partLoadedMap.size > 0) emitAggregateProgress();

      const pendingParts: number[] = [];
      for (let partNumber = 1; partNumber <= session.totalParts; partNumber++) {
        if (!completedMap.has(partNumber)) pendingParts.push(partNumber);
      }

      const currentSession = session;
      let cursor = 0;
      let firstError: unknown = null;

      const worker = async () => {
        while (!cancelled && !paused && !firstError) {
          const idx = cursor;
          cursor += 1;
          if (idx >= pendingParts.length) return;
          const partNumber = pendingParts[idx];
          const start = (partNumber - 1) * currentSession.partSize;
          const end = Math.min(file.size, start + currentSession.partSize);
          const chunk = file.slice(start, end);

          let lastErr: unknown = null;
          for (let attempt = 1; attempt <= MULTIPART_MAX_RETRIES; attempt++) {
            if (cancelled || paused || firstError) return;
            try {
              const etag = await uploadChunkThroughProxy(
                token,
                currentSession.storagePath,
                currentSession.uploadId,
                partNumber,
                chunk,
                (loaded) => {
                  partLoadedMap.set(partNumber, Math.min(chunk.size, loaded));
                  emitAggregateProgress();
                },
                (xhr) => activeXhrs.add(xhr),
                (xhr) => activeXhrs.delete(xhr)
              );
              completedMap.set(partNumber, etag);
              partLoadedMap.set(partNumber, chunk.size);
              emitAggregateProgress();
              currentSession.updatedAt = Date.now();
              saveMultipartResumeRecord(resumeKey, currentSession);
              lastErr = null;
              break;
            } catch (err) {
              lastErr = err;
              partLoadedMap.set(partNumber, 0);
              emitAggregateProgress();
              if (paused) throw makePausedError();
              if (cancelled || !isRetryableUploadError(err)) {
                throw err;
              }
              if (attempt < MULTIPART_MAX_RETRIES) {
                await sleep(computeRetryBackoffMs(attempt));
              }
            }
          }
          if (lastErr) {
            firstError = lastErr;
            throw lastErr;
          }
        }
      };

      const workerCount = Math.min(MULTIPART_PARALLEL_WORKERS, Math.max(1, pendingParts.length));
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (paused) throw makePausedError();
      if (cancelled) throw makeCanceledError();
      if (firstError) throw firstError;

      const partsPayload = Array.from(completedMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([partNumber, etag]) => ({ partNumber, etag }));

      const done = await apiJson<{ file: Record<string, unknown> }>('/api/vault/files/multipart/complete', {
        method: 'POST',
        token,
        body: {
          fileId: currentSession.fileId,
          uploadId: currentSession.uploadId,
          storagePath: currentSession.storagePath,
          name: resolvedName,
          originalName: file.name,
          folderId: targetFolderId || '',
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          width: dims.width,
          height: dims.height,
          parts: partsPayload,
        },
      });

      saveMultipartResumeRecord(resumeKey, null);
      activeMultipart = null;
      onProgress({ progress: 100, bytesTransferred: file.size, totalBytes: file.size });
      return mapFile(done.file);
    }

    return uploadVaultFileDirect(token, file, resolvedName, targetFolderId, dims, onProgress, (x) => {
      if (x) activeXhrs.add(x);
      else activeXhrs.clear();
    });
  })();

  const abortActiveXhrs = () => {
    for (const xhr of Array.from(activeXhrs)) {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    }
    activeXhrs.clear();
  };

  return {
    promise,
    pause: () => {
      paused = true;
      abortActiveXhrs();
      // Keep activeMultipart & localStorage resume record intact so resume skips uploaded parts
    },
    cancel: () => {
      cancelled = true;
      abortActiveXhrs();
      if (activeMultipart) {
        const toAbort = activeMultipart;
        activeMultipart = null;
        saveMultipartResumeRecord(toAbort.resumeKey, null);
        apiJson('/api/vault/files/multipart/abort', {
          method: 'POST',
          token,
          body: { storagePath: toAbort.storagePath, uploadId: toAbort.uploadId },
        }).catch(() => {
          // ignore best-effort abort errors
        });
      }
    },
  };
}

export interface B2CorsConfigResponse {
  configured: boolean;
  bucket: string | null;
  endpoint: string | null;
  rules: Array<Record<string, unknown>>;
}

export async function fetchB2CorsConfig(token: string): Promise<B2CorsConfigResponse> {
  return apiJson<B2CorsConfigResponse>('/api/vault/storage/cors-config', { token });
}

export async function createTextFile(
  token: string,
  payload: { name: string; content: string; folderId: string }
): Promise<FileItem> {
  const data = await apiJson<{ file: Record<string, unknown> }>('/api/vault/files/text', {
    method: 'POST',
    token,
    body: payload,
  });
  return mapFile(data.file);
}

export async function fetchFileBlob(token: string, fileId: string, download = false): Promise<Blob> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cachedOffline = await getOfflineCachedBlob(fileId);
    if (cachedOffline) return cachedOffline;
    throw new Error('অফলাইন মোডে আছেন — এই ফাইলটি অফলাইনের জন্য সংরক্ষিত নেই।');
  }

  try {
    const res = await fetch(
      `/api/vault/files/${encodeURIComponent(fileId)}/content${download ? '?download=1' : ''}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw new UnauthorizedError();
    if (!res.ok) {
      let msg = download ? 'ফাইলটি নামিয়ে নেওয়া যায়নি।' : 'ফাইলটি খোলা যায়নি।';
      try {
        const errBody = (await res.json()) as { error?: string };
        if (errBody.error) msg = errBody.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return await res.blob();
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    const cachedFallback = await getOfflineCachedBlob(fileId);
    if (cachedFallback) return cachedFallback;
    throw err instanceof Error ? err : new Error('ফাইলটি আনা যায়নি।');
  }
}

export async function fetchFileBlobUrl(token: string, fileId: string): Promise<string> {
  const blob = await fetchFileBlob(token, fileId, false);
  return URL.createObjectURL(blob);
}

export async function fetchSignedDownloadUrl(
  token: string,
  fileId: string,
  download = false
): Promise<{ url: string; expiresAt: number }> {
  return apiJson<{ url: string; expiresAt: number }>(
    `/api/vault/files/${encodeURIComponent(fileId)}/download-url`,
    {
      method: 'POST',
      token,
      body: { download },
    }
  );
}

export async function downloadVaultFile(token: string, file: FileItem): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cachedOffline = await getOfflineCachedBlob(file.id);
    if (!cachedOffline) {
      throw new Error('অফলাইন মোডে আছেন — এই ফাইলটি অফলাইনের জন্য সংরক্ষিত নেই।');
    }
    const objUrl = URL.createObjectURL(cachedOffline);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    return;
  }

  // Stream directly via short-lived signed URL with HTTP Range support (no whole-file memory buffering)
  const { url } = await fetchSignedDownloadUrl(token, file.id, true);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadFilesAsZip(
  token: string,
  files: FileItem[],
  zipName: string,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  if (files.length === 0) return;
  const entries: ZipEntryInput[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i + 1, files.length);
    const blob = await fetchFileBlob(token, file.id, true);
    const buf = await blob.arrayBuffer();
    entries.push({
      name: file.name,
      data: new Uint8Array(buf),
      lastModified: file.updatedAt instanceof Date ? file.updatedAt : new Date(file.updatedAt),
    });
  }
  const zipBytes = buildZipArchive(entries);
  const zipBlob = new Blob([zipBytes as BlobPart], { type: 'application/zip' });
  const finalName = zipName.toLowerCase().endsWith('.zip') ? zipName : `${zipName}.zip`;
  const objUrl = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 3000);
}

export async function updateVaultFile(
  token: string,
  fileId: string,
  patch: Partial<Pick<FileItem, 'name' | 'folderId' | 'starred' | 'trashed' | 'tags' | 'description' | 'width' | 'height' | 'thumbDataUrl' | 'dominantColor' | 'offlinePinned'>> & { capturedAt?: string }
): Promise<FileItem> {
  const data = await apiJson<{ file: Record<string, unknown> }>(`/api/vault/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
  return mapFile(data.file);
}

export async function bulkMoveVaultFiles(
  token: string,
  fileIds: string[],
  targetFolderId: string
): Promise<void> {
  await apiJson('/api/vault/files/bulk-move', {
    method: 'POST',
    token,
    body: { fileIds, targetFolderId },
  });
}

export async function bulkTrashVaultFiles(token: string, fileIds: string[]): Promise<void> {
  await apiJson('/api/vault/files/bulk-trash', {
    method: 'POST',
    token,
    body: { fileIds },
  });
}

export async function deleteVaultFile(token: string, fileId: string): Promise<void> {
  await apiJson(`/api/vault/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    token,
  });
}

export async function emptyVaultTrash(token: string): Promise<void> {
  await apiJson('/api/vault/trash/empty', {
    method: 'POST',
    token,
  });
}

// Quick Notes (দ্রুত নোট)
export async function createQuickNote(
  token: string,
  payload: { title: string; content: string; color: NoteColor; pinned?: boolean }
): Promise<QuickNote> {
  const data = await apiJson<{ note: Record<string, unknown> }>('/api/vault/notes', {
    method: 'POST',
    token,
    body: payload,
  });
  return mapNote(data.note);
}

export async function updateQuickNote(
  token: string,
  noteId: string,
  patch: Partial<Pick<QuickNote, 'title' | 'content' | 'color' | 'pinned'>>
): Promise<QuickNote> {
  const data = await apiJson<{ note: Record<string, unknown> }>(`/api/vault/notes/${encodeURIComponent(noteId)}`, {
    method: 'PATCH',
    token,
    body: patch,
  });
  return mapNote(data.note);
}

export async function deleteQuickNote(token: string, noteId: string): Promise<void> {
  await apiJson(`/api/vault/notes/${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
    token,
  });
}

// Activities
export async function clearVaultActivities(token: string): Promise<void> {
  await apiJson('/api/vault/activities', {
    method: 'DELETE',
    token,
  });
}

// Preferences
export async function saveVaultPreferences(
  token: string,
  patch: Partial<Pick<UserPreferences, 'theme' | 'defaultView' | 'aiSearchConsent' | 'autoLockMinutes' | 'ownerDisplayName'>>
): Promise<UserPreferences> {
  const data = await apiJson<{ preferences: Record<string, unknown> }>('/api/vault/preferences', {
    method: 'PATCH',
    token,
    body: patch,
  });
  return mapPreferences(data.preferences);
}

// Devices
export async function revokeVaultDevice(token: string, deviceId: string): Promise<void> {
  await apiJson(`/api/vault/devices/${encodeURIComponent(deviceId)}/revoke`, {
    method: 'POST',
    token,
  });
}

// Multi-Storage Pools
export interface PrimaryPoolInfo {
  provider: StoragePoolProvider;
  configured: boolean;
  backend: 'b2' | 'local';
  bucketName: string;
  quotaBytes: number;
}

export interface StoragePoolsResponse {
  pools: StoragePool[];
  envPools: EnvPoolStatus[];
  primaryPool: PrimaryPoolInfo;
}

function mapStoragePool(raw: Record<string, unknown>): StoragePool {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || 'owner'),
    name: String(raw.name || ''),
    provider: (raw.provider as StoragePoolProvider) || 'backblaze_b2',
    quotaBytes: Number(raw.quotaBytes || 10 * 1024 * 1024 * 1024),
    envPrefix: typeof raw.envPrefix === 'string' ? raw.envPrefix : undefined,
    bucketName: typeof raw.bucketName === 'string' ? raw.bucketName : undefined,
    endpointHost: typeof raw.endpointHost === 'string' ? raw.endpointHost : undefined,
    externalUrl: typeof raw.externalUrl === 'string' ? raw.externalUrl : undefined,
    routingRule: (raw.routingRule as PoolRoutingRule) || 'backup',
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
    enabled: raw.enabled !== false,
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
  };
}

export async function fetchStoragePools(token: string): Promise<StoragePoolsResponse> {
  const data = await apiJson<{
    pools: Record<string, unknown>[];
    envPools: EnvPoolStatus[];
    primaryPool: PrimaryPoolInfo;
  }>('/api/storage-pools', { token });
  return {
    pools: (data.pools || []).map(mapStoragePool),
    envPools: Array.isArray(data.envPools) ? data.envPools : [],
    primaryPool: data.primaryPool,
  };
}

export interface CreateStoragePoolPayload {
  name: string;
  provider: StoragePoolProvider;
  quotaBytes: number;
  envPrefix?: string;
  bucketName?: string;
  endpointHost?: string;
  externalUrl?: string;
  routingRule: PoolRoutingRule;
  notes?: string;
  enabled?: boolean;
}

export async function createStoragePool(
  token: string,
  payload: CreateStoragePoolPayload
): Promise<StoragePool> {
  const data = await apiJson<{ pool: Record<string, unknown> }>('/api/storage-pools', {
    method: 'POST',
    token,
    body: payload,
  });
  return mapStoragePool(data.pool);
}

export async function updateStoragePool(
  token: string,
  poolId: string,
  patch: Partial<CreateStoragePoolPayload>
): Promise<StoragePool> {
  const data = await apiJson<{ pool: Record<string, unknown> }>(
    `/api/storage-pools/${encodeURIComponent(poolId)}`,
    {
      method: 'PATCH',
      token,
      body: patch,
    }
  );
  return mapStoragePool(data.pool);
}

export async function deleteStoragePool(token: string, poolId: string): Promise<void> {
  await apiJson(`/api/storage-pools/${encodeURIComponent(poolId)}`, {
    method: 'DELETE',
    token,
  });
}

// Optional consented AI metadata search
export async function runAiMetadataSearch(
  token: string,
  query: string,
  files: Array<{
    id: string;
    name: string;
    extension: string;
    category: string;
    folderName: string;
    tags: string[];
    description: string;
    starred: boolean;
    size: number;
  }>
): Promise<{ matchedIds: string[]; reasonBn: string }> {
  return apiJson('/api/ai-search', {
    method: 'POST',
    token,
    body: { query, consent: true, files },
  });
}

// Phase 1: B2 -> D1 additive in-app migration
export interface ImportB2MigrationResult {
  ok: boolean;
  imported: {
    folders: number;
    files: number;
    notes: number;
    storagePools: number;
    activities: number;
    devices: number;
    revokedNonces: number;
    hasPinHash: boolean;
    hasLockout: boolean;
  };
  preservedSourceKey: string;
}

export async function importB2MigrationToD1(token: string): Promise<ImportB2MigrationResult> {
  return apiJson<ImportB2MigrationResult>('/api/vault/migration/import-b2', {
    method: 'POST',
    token,
  });
}

// Phase 1: Save extracted PDF / OCR text in D1
export async function saveFileIndexedText(
  token: string,
  fileId: string,
  text: string
): Promise<FileItem> {
  const data = await apiJson<{ file: Record<string, unknown> }>(
    `/api/vault/files/${encodeURIComponent(fileId)}/index-text`,
    {
      method: 'POST',
      token,
      body: { text },
    }
  );
  return mapFile(data.file);
}

// Phase 1: Real D1 Postcard Sharing
export interface VaultFileShare {
  id: string;
  fileId: string;
  token: string;
  title: string;
  messageBn: string;
  accentHex: string;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
  publicPath?: string;
}

export async function fetchVaultShares(token: string): Promise<VaultFileShare[]> {
  const data = await apiJson<{ shares: VaultFileShare[] }>('/api/vault/shares', { token });
  return Array.isArray(data.shares) ? data.shares : [];
}

export async function createVaultShare(
  token: string,
  payload: {
    fileId: string;
    title: string;
    messageBn: string;
    accentHex?: string;
    expiryDays: 1 | 7 | 30;
  }
): Promise<VaultFileShare> {
  const data = await apiJson<{ share: VaultFileShare; publicPath?: string }>('/api/vault/shares', {
    method: 'POST',
    token,
    body: payload,
  });
  return { ...data.share, ...(data.publicPath ? { publicPath: data.publicPath } : {}) };
}

export async function revokeVaultShare(token: string, shareId: string): Promise<void> {
  await apiJson(`/api/vault/shares/${encodeURIComponent(shareId)}/revoke`, {
    method: 'POST',
    token,
  });
}

export interface PublicSharePayload {
  share: {
    id: string;
    title: string;
    messageBn: string;
    accentHex: string;
    expiresAt: string;
    createdAt: string;
  };
  file: {
    id: string;
    name: string;
    extension: string;
    category: FileItem['category'];
    mimeType: string;
    size: number;
    previewUrl: string;
    downloadUrl: string;
  };
}

export async function fetchPublicShare(shareToken: string): Promise<PublicSharePayload> {
  return apiJson<PublicSharePayload>(`/api/public/share/${encodeURIComponent(shareToken)}`);
}

// Phase 1: Real D1 Time Capsules
export interface VaultTimeCapsule {
  id: string;
  title: string;
  unlockDateIso: string;
  createdAt: string;
  openedAt?: string | null;
  unlocked: boolean;
  fileCount: number;
  letter?: string;
  fileIds: string[];
}

export async function fetchVaultCapsules(token: string): Promise<VaultTimeCapsule[]> {
  const data = await apiJson<{ capsules: VaultTimeCapsule[] }>('/api/vault/capsules', { token });
  return Array.isArray(data.capsules) ? data.capsules : [];
}

export async function createVaultCapsule(
  token: string,
  payload: {
    title: string;
    letter: string;
    fileIds: string[];
    unlockDateIso: string;
  }
): Promise<VaultTimeCapsule> {
  const data = await apiJson<{ capsule: VaultTimeCapsule }>('/api/vault/capsules', {
    method: 'POST',
    token,
    body: payload,
  });
  return data.capsule;
}

export async function openVaultCapsule(token: string, capsuleId: string): Promise<VaultTimeCapsule> {
  const data = await apiJson<{ capsule: VaultTimeCapsule }>(
    `/api/vault/capsules/${encodeURIComponent(capsuleId)}/open`,
    {
      method: 'POST',
      token,
    }
  );
  return data.capsule;
}

export async function deleteVaultCapsule(token: string, capsuleId: string): Promise<void> {
  await apiJson(`/api/vault/capsules/${encodeURIComponent(capsuleId)}`, {
    method: 'DELETE',
    token,
  });
}

// Phase 1: Real D1 Constellation Lines
export interface VaultConstellationLine {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  createdAt: string;
}

export async function fetchConstellationLines(token: string): Promise<VaultConstellationLine[]> {
  const data = await apiJson<{ lines: VaultConstellationLine[] }>('/api/vault/constellations', { token });
  return Array.isArray(data.lines) ? data.lines : [];
}

export async function createConstellationLine(
  token: string,
  payload: { fromId: string; toId: string; fromLabel: string; toLabel: string; name?: string }
): Promise<VaultConstellationLine> {
  const data = await apiJson<{ line: VaultConstellationLine }>('/api/vault/constellations', {
    method: 'POST',
    token,
    body: payload,
  });
  return data.line;
}

export async function deleteConstellationLine(token: string, lineId: string): Promise<void> {
  await apiJson(`/api/vault/constellations/${encodeURIComponent(lineId)}`, {
    method: 'DELETE',
    token,
  });
}

export async function clearVaultConstellationLines(token: string): Promise<void> {
  await apiJson('/api/vault/constellations', {
    method: 'DELETE',
    token,
  });
}

// Phase 1: Real D1 PDF Bookmarks
export interface VaultPdfBookmark {
  id: string;
  fileId: string;
  pageNumber: number;
  noteBn: string;
  createdAt: string;
}

export async function fetchPdfBookmarks(token: string, fileId?: string): Promise<VaultPdfBookmark[]> {
  const qs = fileId ? `?fileId=${encodeURIComponent(fileId)}` : '';
  const data = await apiJson<{ bookmarks: VaultPdfBookmark[] }>(`/api/vault/bookmarks${qs}`, { token });
  return Array.isArray(data.bookmarks) ? data.bookmarks : [];
}

export async function savePdfBookmark(
  token: string,
  payload: { fileId: string; pageNumber: number; noteBn: string }
): Promise<VaultPdfBookmark> {
  const data = await apiJson<{ bookmark: VaultPdfBookmark }>('/api/vault/bookmarks', {
    method: 'POST',
    token,
    body: payload,
  });
  return data.bookmark;
}

export async function deletePdfBookmark(token: string, bookmarkId: string): Promise<void> {
  await apiJson(`/api/vault/bookmarks/${encodeURIComponent(bookmarkId)}`, {
    method: 'DELETE',
    token,
  });
}

// ============================================================
// Phase 2 Storage Core: Encrypted S3-Compatible Accounts
// ============================================================
export type StorageAccountProvider =
  | 'backblaze_b2'
  | 'cloudflare_r2'
  | 'mega_s4'
  | 'custom_s3'
  | 'google_drive';
export type StorageAccountStatus = 'connected' | 'error' | 'untested' | 'paused';

export interface StorageAccountItem {
  id: string;
  name: string;
  provider: StorageAccountProvider;
  source: 'env_primary' | 'user';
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

export interface StorageTestResult {
  ok: boolean;
  latencyMs: number;
  messageBn: string;
  steps: {
    write: boolean;
    read: boolean;
    delete: boolean;
  };
  error?: string;
  needsReconnect?: boolean;
}

export interface StorageAccountsResponse {
  masterKeyConfigured: boolean;
  masterKeyStatus: 'ok' | 'missing' | 'too_short';
  masterKeyMessageBn?: string;
  assignedLegacyFiles: number;
  accounts: StorageAccountItem[];
}

export async function fetchStorageAccounts(token: string): Promise<StorageAccountsResponse> {
  return apiJson<StorageAccountsResponse>('/api/storage-accounts', { token });
}

export async function testDraftStorageAccountApi(
  token: string,
  payload: {
    provider: StorageAccountProvider;
    endpointHost: string;
    region?: string;
    bucket: string;
    pathPrefix?: string;
    keyId: string;
    applicationKey: string;
  }
): Promise<StorageTestResult> {
  const data = await apiJson<{ ok: boolean; result: StorageTestResult }>(
    '/api/storage-accounts/test-draft',
    { method: 'POST', token, body: payload }
  );
  return data.result;
}

export async function createStorageAccountApi(
  token: string,
  payload: {
    name: string;
    provider: StorageAccountProvider;
    endpointHost: string;
    region?: string;
    bucket: string;
    pathPrefix?: string;
    quotaBytes: number;
    keyId: string;
    applicationKey: string;
    runTest?: boolean;
  }
): Promise<{ account: StorageAccountItem; testResult?: StorageTestResult }> {
  return apiJson<{ account: StorageAccountItem; testResult?: StorageTestResult }>(
    '/api/storage-accounts',
    { method: 'POST', token, body: payload }
  );
}

export async function updateStorageAccountApi(
  token: string,
  id: string,
  patch: {
    name?: string;
    quotaBytes?: number;
    enabled?: boolean;
    endpointHost?: string;
    region?: string;
    bucket?: string;
    pathPrefix?: string;
    keyId?: string;
    applicationKey?: string;
  }
): Promise<StorageAccountItem> {
  const data = await apiJson<{ account: StorageAccountItem }>(
    `/api/storage-accounts/${encodeURIComponent(id)}`,
    { method: 'PATCH', token, body: patch }
  );
  return data.account;
}

export async function testStorageAccountApi(
  token: string,
  id: string
): Promise<{ account: StorageAccountItem; testResult: StorageTestResult; usageTruncated?: boolean }> {
  return apiJson<{ account: StorageAccountItem; testResult: StorageTestResult; usageTruncated?: boolean }>(
    `/api/storage-accounts/${encodeURIComponent(id)}/test`,
    { method: 'POST', token }
  );
}

export async function deleteStorageAccountApi(
  token: string,
  id: string,
  confirmUnlink = false
): Promise<{ ok: boolean; unlinkedFiles: number }> {
  return apiJson<{ ok: boolean; unlinkedFiles: number }>(
    `/api/storage-accounts/${encodeURIComponent(id)}`,
    { method: 'DELETE', token, body: { confirmUnlink } }
  );
}

// ============================================================
// Phase 4: Google Drive OAuth & Resumable Chunked Upload API
// ============================================================

export interface GoogleDriveSettingsResponse {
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

export async function fetchGoogleDriveSettings(token: string): Promise<GoogleDriveSettingsResponse> {
  return apiJson<GoogleDriveSettingsResponse>('/api/google-drive/settings', { token });
}

export async function saveGoogleDriveSettings(
  token: string,
  payload: { clientId?: string; clientSecret?: string }
): Promise<GoogleDriveSettingsResponse> {
  return apiJson<GoogleDriveSettingsResponse>('/api/google-drive/settings', {
    method: 'PUT',
    token,
    body: payload,
  });
}

export async function startGoogleDriveOAuth(token: string, label?: string): Promise<string> {
  const data = await apiJson<{ url: string }>('/api/google-drive/oauth/start', {
    method: 'POST',
    token,
    body: label ? { label } : {},
  });
  return data.url;
}

export async function reconnectGoogleDriveAccount(token: string, accountId: string): Promise<string> {
  const data = await apiJson<{ url: string }>(
    `/api/google-drive/accounts/${encodeURIComponent(accountId)}/reconnect`,
    { method: 'POST', token }
  );
  return data.url;
}

export async function testGoogleDriveAccountApi(
  token: string,
  accountId: string
): Promise<{ account: StorageAccountItem; testResult: StorageTestResult }> {
  return apiJson<{ account: StorageAccountItem; testResult: StorageTestResult }>(
    `/api/google-drive/accounts/${encodeURIComponent(accountId)}/test`,
    { method: 'POST', token }
  );
}

/**
 * Sequential resumable upload to Google Drive in exact 256 KiB-multiple chunks.
 */
export async function uploadFileToGoogleDriveResumable(
  token: string,
  accountId: string,
  file: File,
  folderId = '',
  onProgress?: (info: { bytesTransferred: number; totalBytes: number; progress: number }) => void
): Promise<FileItem> {
  const init = await apiJson<{
    fileId: string;
    storageId: string;
    sessionUrl: string;
    chunkSize: number;
    totalParts: number;
  }>('/api/google-drive/upload/init', {
    method: 'POST',
    token,
    body: {
      accountId,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSize: file.size,
      folderId,
    },
  });

  const chunkSize = Math.max(256 * 1024, Math.floor(init.chunkSize / (256 * 1024)) * (256 * 1024));
  let offset = 0;
  try {
    while (offset < file.size || (file.size === 0 && offset === 0)) {
      const end = Math.min(file.size, offset + chunkSize);
      const blob = file.slice(offset, end);
      const params = new URLSearchParams({
        accountId,
        fileId: init.fileId,
        sessionUrl: init.sessionUrl,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        folderId,
        start: String(offset),
        totalSize: String(file.size),
        chunkLength: String(blob.size),
      });
      const res = await fetch(`/api/google-drive/upload/chunk?${params.toString()}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: blob,
      });
      const data = (await res.json().catch(() => ({}))) as {
        done?: boolean;
        nextByte?: number;
        file?: FileItem;
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 401) throw new UnauthorizedError(data.error);
        throw new Error(data.error || `Google Drive আপলোড ব্যর্থ (${res.status})।`);
      }
      if (data.done && data.file) {
        onProgress?.({ bytesTransferred: file.size, totalBytes: file.size, progress: 100 });
        return data.file;
      }
      offset = typeof data.nextByte === 'number' && data.nextByte > offset ? data.nextByte : end;
      onProgress?.({
        bytesTransferred: Math.min(file.size, offset),
        totalBytes: file.size,
        progress: file.size > 0 ? Math.min(99, Math.round((offset / file.size) * 100)) : 100,
      });
      if (file.size === 0) break;
    }
    throw new Error('Google Drive আপলোড অসম্পূর্ণ রয়ে গেছে।');
  } catch (err) {
    await apiJson('/api/google-drive/upload/abort', {
      method: 'POST',
      token,
      body: { accountId, sessionUrl: init.sessionUrl },
    }).catch(() => undefined);
    throw err;
  }
}

// ============================================================
// Phase 6: Storage Routing, Backup Rules, Transfer Jobs & Scanner
// ============================================================

export type UploadDestinationMode = 'auto' | 'manual';
export type AutoStrategy = 'most_free' | 'priority_order';
export type RoutingCategory = 'any' | 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';

export interface RoutingRuleItem {
  id: string;
  label: string;
  enabled: boolean;
  category: RoutingCategory;
  folderId: string;
  minSizeBytes: number;
  maxSizeBytes: number;
  targetStorageId: string;
}

export interface FolderBackupRuleItem {
  id: string;
  folderId: string;
  targetStorageId: string;
  enabled: boolean;
}

export interface UploadRoutingConfigDto {
  mode: UploadDestinationMode;
  manualStorageId: string;
  autoStrategy: AutoStrategy;
  priorityOrder: string[];
  rules: RoutingRuleItem[];
  folderBackups: FolderBackupRuleItem[];
}

export interface DestinationResolutionDto {
  selectedAccount: StorageAccountItem | null;
  matchedBy: 'rule' | 'manual' | 'most_free' | 'priority_order' | 'fallback' | 'none';
  matchedRuleId?: string;
  reasonBn: string;
  backupTargetIds: string[];
  skippedAccounts: Array<{ id: string; name: string; reason: 'paused' | 'unhealthy' | 'full' }>;
}

export async function fetchStorageRouting(token: string): Promise<UploadRoutingConfigDto> {
  const data = await apiJson<{ config: UploadRoutingConfigDto }>('/api/storage-routing', { token });
  return data.config;
}

export async function saveStorageRouting(
  token: string,
  config: UploadRoutingConfigDto
): Promise<UploadRoutingConfigDto> {
  const data = await apiJson<{ config: UploadRoutingConfigDto }>('/api/storage-routing', {
    method: 'PUT',
    token,
    body: { config },
  });
  return data.config;
}

export async function resolveUploadDestinationApi(
  token: string,
  file: { category: string; size: number; folderId?: string }
): Promise<DestinationResolutionDto> {
  return apiJson<DestinationResolutionDto>('/api/storage-routing/resolve', {
    method: 'POST',
    token,
    body: file,
  });
}

export interface TransferJobItem {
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
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchTransferJobs(token: string): Promise<TransferJobItem[]> {
  const data = await apiJson<{ jobs: TransferJobItem[] }>('/api/transfer-jobs', { token });
  return Array.isArray(data.jobs) ? data.jobs : [];
}

export async function createTransferJobApi(
  token: string,
  payload: { kind: 'copy' | 'move' | 'backup'; fileId: string; targetStorageId: string }
): Promise<TransferJobItem> {
  const data = await apiJson<{ job: TransferJobItem }>('/api/transfer-jobs', {
    method: 'POST',
    token,
    body: payload,
  });
  return data.job;
}

export async function stepTransferJobApi(
  token: string,
  jobId: string
): Promise<{
  job: TransferJobItem;
  done: boolean;
  verifiedSize?: number;
  copiedFile?: Record<string, unknown>;
  warning?: string;
}> {
  return apiJson(`/api/transfer-jobs/${encodeURIComponent(jobId)}/step`, {
    method: 'POST',
    token,
  });
}

export async function pauseTransferJobApi(token: string, jobId: string): Promise<TransferJobItem> {
  const data = await apiJson<{ job: TransferJobItem }>(
    `/api/transfer-jobs/${encodeURIComponent(jobId)}/pause`,
    { method: 'POST', token }
  );
  return data.job;
}

export async function cancelTransferJobApi(token: string, jobId: string): Promise<TransferJobItem> {
  const data = await apiJson<{ job: TransferJobItem }>(
    `/api/transfer-jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST', token }
  );
  return data.job;
}

export interface ScannedOrphanDto {
  storagePath: string;
  name: string;
  size: number;
  mimeType: string;
  category: string;
  modifiedAt?: string;
}

export interface ScannedMissingDto {
  id: string;
  name: string;
  storagePath: string;
  size: number;
  category: string;
  createdAt: string;
}

export interface StorageScanResultDto {
  storageId: string;
  accountName: string;
  provider: string;
  scannedObjectCount: number;
  truncated: boolean;
  orphans: ScannedOrphanDto[];
  missingFromStorage: ScannedMissingDto[];
  missingCheckNoteBn?: string;
}

export async function scanStorageAccountApi(
  token: string,
  storageId: string
): Promise<StorageScanResultDto> {
  return apiJson<StorageScanResultDto>(
    `/api/storage-accounts/${encodeURIComponent(storageId)}/scan`,
    { method: 'POST', token }
  );
}

export async function importOrphanObjectsApi(
  token: string,
  storageId: string,
  items: Array<{ storagePath: string; name: string; size: number; mimeType?: string; folderId?: string }>
): Promise<{ imported: Record<string, unknown>[]; skipped: number }> {
  return apiJson(`/api/storage-accounts/${encodeURIComponent(storageId)}/import-orphans`, {
    method: 'POST',
    token,
    body: { items },
  });
}




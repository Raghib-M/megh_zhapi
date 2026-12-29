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

const DEVICE_STORAGE_KEY = 'meghjhanpi_device_id';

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

function mapPreferences(raw: Record<string, unknown>): UserPreferences {
  const autoLock = raw.autoLockMinutes;
  const validAutoLock: AutoLockMinutes =
    autoLock === 0 || autoLock === 5 || autoLock === 15 || autoLock === 30 ? autoLock : 15;
  return {
    ownerId: String(raw.ownerId || 'owner'),
    theme: raw.theme === 'light' ? 'light' : 'dark',
    defaultView: raw.defaultView === 'list' ? 'list' : 'grid',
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
  pinLockEnabled?: boolean;
  storageBackend?: 'b2' | 'local' | 'unconfigured';
}> {
  return apiJson('/api/config/public');
}

export async function openAutoSession(): Promise<AuthSession> {
  const meta = detectDeviceMeta();
  const deviceId = getLocalDeviceId();
  const data = await apiJson<{
    token: string;
    displayName: string;
    deviceId: string;
    expiresAt: number;
  }>('/api/auth/auto-session', {
    method: 'POST',
    body: {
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

export interface VaultStateResponse {
  folders: Folder[];
  files: FileItem[];
  notes: QuickNote[];
  activities: ActivityLog[];
  devices: DeviceSession[];
  preferences: UserPreferences;
}

export async function fetchVaultState(token: string): Promise<VaultStateResponse> {
  const data = await apiJson<{
    folders: Record<string, unknown>[];
    files: Record<string, unknown>[];
    notes: Record<string, unknown>[];
    activities: Record<string, unknown>[];
    devices: Record<string, unknown>[];
    preferences: Record<string, unknown>;
  }>('/api/vault/state', { token });
  return {
    folders: (data.folders || []).map(mapFolder),
    files: (data.files || []).map(mapFile),
    notes: (data.notes || []).map(mapNote),
    activities: (data.activities || []).map(mapActivity),
    devices: (data.devices || []).map(mapDevice),
    preferences: mapPreferences(data.preferences || {}),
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

export function uploadVaultFile(
  token: string,
  file: File,
  resolvedName: string,
  targetFolderId: string,
  onProgress: (info: UploadProgressInfo) => void
): { promise: Promise<FileItem>; cancel: () => void } {
  const xhr = new XMLHttpRequest();
  let cancelled = false;

  const promise = (async () => {
    const dims = await readImageDimensions(file);
    if (cancelled) {
      const err = new Error('আপলোড বাতিল করা হয়েছে।') as Error & { code?: string };
      err.code = 'upload/canceled';
      throw err;
    }

    return new Promise<FileItem>((resolve, reject) => {
      xhr.open('POST', '/api/vault/files/upload', true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('x-file-name', encodeURIComponent(resolvedName));
      xhr.setRequestHeader('x-original-name', encodeURIComponent(file.name));
      xhr.setRequestHeader('x-folder-id', targetFolderId || '');
      xhr.setRequestHeader('x-mime-type', file.type || 'application/octet-stream');
      if (dims.width) xhr.setRequestHeader('x-image-width', String(dims.width));
      if (dims.height) xhr.setRequestHeader('x-image-height', String(dims.height));

      xhr.upload.onprogress = (evt) => {
        const total = evt.lengthComputable && evt.total > 0 ? evt.total : file.size || 1;
        const pct = Math.min(99, Math.round((evt.loaded / total) * 100));
        onProgress({ progress: pct, bytesTransferred: evt.loaded, totalBytes: total });
      };

      xhr.onload = () => {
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
        reject(new Error('নেটওয়ার্ক ত্রুটির কারণে আপলোড ব্যর্থ হয়েছে।'));
      };

      xhr.onabort = () => {
        const err = new Error('আপলোড বাতিল করা হয়েছে।') as Error & { code?: string };
        err.code = 'upload/canceled';
        reject(err);
      };

      xhr.send(file);
    });
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      xhr.abort();
    },
  };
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

export async function fetchFileBlobUrl(token: string, fileId: string): Promise<string> {
  const res = await fetch(`/api/vault/files/${encodeURIComponent(fileId)}/content`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) {
    let msg = 'ফাইলটি খোলা যায়নি।';
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) msg = errBody.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadVaultFile(token: string, file: FileItem): Promise<void> {
  const res = await fetch(`/api/vault/files/${encodeURIComponent(file.id)}/content?download=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error('ফাইলটি নামিয়ে নেওয়া যায়নি।');
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}

export async function updateVaultFile(
  token: string,
  fileId: string,
  patch: Partial<Pick<FileItem, 'name' | 'folderId' | 'starred' | 'trashed' | 'tags' | 'description'>>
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

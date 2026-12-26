import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  ActivityAction,
  ActivityLog,
  DeviceSession,
  FileCategory,
  FileItem,
  Folder,
  FolderColor,
  FolderIconName,
  ThemeMode,
  UserPreferences,
  ViewMode,
} from '../types/cloud';
import {
  DEFAULT_STORAGE_QUOTA_BYTES,
  detectDeviceMeta,
  generateEntityId,
} from '../utils/fileHelpers';

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function mapFolder(data: Record<string, unknown>, id: string): Folder {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    name: String(data.name || ''),
    description: typeof data.description === 'string' ? data.description : undefined,
    color: (data.color as FolderColor) || 'indigo',
    icon: (data.icon as FolderIconName) || 'folder',
    parentId: typeof data.parentId === 'string' ? data.parentId : '',
    starred: Boolean(data.starred),
    trashed: Boolean(data.trashed),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function mapFile(data: Record<string, unknown>, id: string): FileItem {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    name: String(data.name || ''),
    originalName: String(data.originalName || data.name || ''),
    storagePath: String(data.storagePath || ''),
    downloadUrl: typeof data.downloadUrl === 'string' ? data.downloadUrl : undefined,
    mimeType: String(data.mimeType || 'application/octet-stream'),
    extension: String(data.extension || ''),
    category: (data.category as FileCategory) || 'other',
    size: typeof data.size === 'number' ? data.size : 0,
    folderId: typeof data.folderId === 'string' ? data.folderId : '',
    starred: Boolean(data.starred),
    trashed: Boolean(data.trashed),
    tags: Array.isArray(data.tags) ? data.tags.map((t) => String(t)) : [],
    description: typeof data.description === 'string' ? data.description : undefined,
    checksum: typeof data.checksum === 'string' ? data.checksum : undefined,
    width: typeof data.width === 'number' ? data.width : undefined,
    height: typeof data.height === 'number' ? data.height : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    trashedAt: data.trashedAt ? toDate(data.trashedAt) : null,
  };
}

function mapActivity(data: Record<string, unknown>, id: string): ActivityLog {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    action: (data.action as ActivityAction) || 'upload',
    targetName: String(data.targetName || ''),
    targetId: typeof data.targetId === 'string' ? data.targetId : undefined,
    targetType: data.targetType === 'folder' ? 'folder' : 'file',
    details: typeof data.details === 'string' ? data.details : undefined,
    createdAt: toDate(data.createdAt),
  };
}

function mapDevice(data: Record<string, unknown>, id: string): DeviceSession {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    deviceLabel: String(data.deviceLabel || ''),
    deviceType:
      data.deviceType === 'mobile' || data.deviceType === 'tablet' ? data.deviceType : 'desktop',
    browser: String(data.browser || ''),
    os: String(data.os || ''),
    revoked: Boolean(data.revoked),
    lastSeenAt: toDate(data.lastSeenAt),
    createdAt: toDate(data.createdAt),
  };
}

// Live subscriptions (gated on authenticated owner UID, bounded with limit)
export function subscribeFolders(
  ownerId: string,
  onData: (folders: Folder[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${ownerId}/folders`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', ownerId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapFolder(d.data() as Record<string, unknown>, d.id));
      items.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced through onError callback
      }
    }
  );
}

export function subscribeFiles(
  ownerId: string,
  onData: (files: FileItem[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${ownerId}/files`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', ownerId),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapFile(d.data() as Record<string, unknown>, d.id));
      items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced through onError callback
      }
    }
  );
}

export function subscribeActivities(
  ownerId: string,
  onData: (logs: ActivityLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${ownerId}/activities`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapActivity(d.data() as Record<string, unknown>, d.id)));
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced through onError callback
      }
    }
  );
}

export function subscribeDevices(
  ownerId: string,
  onData: (devices: DeviceSession[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${ownerId}/devices`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', ownerId),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapDevice(d.data() as Record<string, unknown>, d.id));
      items.sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced through onError callback
      }
    }
  );
}

// Activity logging helper
export async function logActivity(
  ownerId: string,
  payload: {
    action: ActivityAction;
    targetName: string;
    targetId?: string;
    targetType: 'file' | 'folder';
    details?: string;
  }
): Promise<void> {
  const id = generateEntityId('act');
  const path = `users/${ownerId}/activities/${id}`;
  try {
    const docData: Record<string, unknown> = {
      id,
      ownerId,
      action: payload.action,
      targetName: payload.targetName.slice(0, 255),
      targetType: payload.targetType,
      createdAt: serverTimestamp(),
    };
    if (payload.targetId) docData.targetId = payload.targetId.slice(0, 128);
    if (payload.details) docData.details = payload.details.slice(0, 300);
    await setDoc(doc(db, path), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Folder CRUD
export async function createFolder(
  ownerId: string,
  input: {
    name: string;
    description?: string;
    color: FolderColor;
    icon: FolderIconName;
    parentId?: string;
  }
): Promise<string> {
  const id = generateEntityId('fld');
  const path = `users/${ownerId}/folders/${id}`;
  const cleanName = input.name.trim().slice(0, 120);
  if (!cleanName) throw new Error('খোপের নাম লিখতে হবে।');

  try {
    const data: Record<string, unknown> = {
      id,
      ownerId,
      name: cleanName,
      color: input.color,
      icon: input.icon,
      parentId: input.parentId || '',
      starred: false,
      trashed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.description && input.description.trim()) {
      data.description = input.description.trim().slice(0, 400);
    }
    await setDoc(doc(db, path), data);
    await logActivity(ownerId, {
      action: 'folder_create',
      targetName: cleanName,
      targetId: id,
      targetType: 'folder',
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFolder(
  ownerId: string,
  folderId: string,
  patch: Partial<Pick<Folder, 'name' | 'description' | 'color' | 'icon' | 'parentId' | 'starred' | 'trashed'>>,
  targetNameForLog?: string
): Promise<void> {
  const path = `users/${ownerId}/folders/${folderId}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) data.name = patch.name.trim().slice(0, 120);
    if (patch.description !== undefined) data.description = patch.description.trim().slice(0, 400);
    if (patch.color !== undefined) data.color = patch.color;
    if (patch.icon !== undefined) data.icon = patch.icon;
    if (patch.parentId !== undefined) data.parentId = patch.parentId;
    if (patch.starred !== undefined) data.starred = patch.starred;
    if (patch.trashed !== undefined) data.trashed = patch.trashed;
    await updateDoc(doc(db, path), data);

    if (patch.name !== undefined && targetNameForLog) {
      await logActivity(ownerId, {
        action: 'folder_rename',
        targetName: String(data.name),
        targetId: folderId,
        targetType: 'folder',
        details: `${targetNameForLog} থেকে নাম পরিবর্তন`,
      });
    } else if (patch.starred !== undefined && targetNameForLog) {
      await logActivity(ownerId, {
        action: patch.starred ? 'star' : 'unstar',
        targetName: targetNameForLog,
        targetId: folderId,
        targetType: 'folder',
      });
    } else if (patch.trashed !== undefined && targetNameForLog) {
      await logActivity(ownerId, {
        action: patch.trashed ? 'delete' : 'restore',
        targetName: targetNameForLog,
        targetId: folderId,
        targetType: 'folder',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFolderPermanently(
  ownerId: string,
  folderId: string,
  folderName: string
): Promise<void> {
  const path = `users/${ownerId}/folders/${folderId}`;
  try {
    await deleteDoc(doc(db, path));
    await logActivity(ownerId, {
      action: 'folder_delete',
      targetName: folderName,
      targetId: folderId,
      targetType: 'folder',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// File metadata CRUD
export async function createFileMetadata(
  ownerId: string,
  fileId: string,
  input: {
    name: string;
    originalName: string;
    storagePath: string;
    downloadUrl?: string;
    mimeType: string;
    extension: string;
    category: FileCategory;
    size: number;
    folderId: string;
    tags?: string[];
    description?: string;
    checksum?: string;
    width?: number;
    height?: number;
  }
): Promise<void> {
  const path = `users/${ownerId}/files/${fileId}`;
  try {
    const data: Record<string, unknown> = {
      id: fileId,
      ownerId,
      name: input.name.trim().slice(0, 255),
      originalName: input.originalName.trim().slice(0, 255),
      storagePath: input.storagePath.slice(0, 512),
      mimeType: (input.mimeType || 'application/octet-stream').slice(0, 128),
      extension: input.extension.slice(0, 24),
      category: input.category,
      size: Math.max(0, Math.round(input.size)),
      folderId: input.folderId || '',
      starred: false,
      trashed: false,
      tags: (input.tags || []).slice(0, 12).map((t) => t.trim().slice(0, 40)).filter(Boolean),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.downloadUrl) data.downloadUrl = input.downloadUrl.slice(0, 2048);
    if (input.description) data.description = input.description.trim().slice(0, 600);
    if (input.checksum) data.checksum = input.checksum.slice(0, 128);
    if (typeof input.width === 'number' && input.width >= 0) data.width = Math.round(input.width);
    if (typeof input.height === 'number' && input.height >= 0) data.height = Math.round(input.height);

    await setDoc(doc(db, path), data);
    await logActivity(ownerId, {
      action: 'upload',
      targetName: String(data.name),
      targetId: fileId,
      targetType: 'file',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFileMetadata(
  ownerId: string,
  fileId: string,
  patch: Partial<Pick<FileItem, 'name' | 'folderId' | 'starred' | 'trashed' | 'tags' | 'description' | 'downloadUrl'>>,
  logMeta?: { action: ActivityAction; targetName: string; details?: string }
): Promise<void> {
  const path = `users/${ownerId}/files/${fileId}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) data.name = patch.name.trim().slice(0, 255);
    if (patch.folderId !== undefined) data.folderId = patch.folderId;
    if (patch.starred !== undefined) data.starred = patch.starred;
    if (patch.trashed !== undefined) {
      data.trashed = patch.trashed;
      data.trashedAt = patch.trashed ? serverTimestamp() : null;
    }
    if (patch.tags !== undefined) {
      data.tags = patch.tags.slice(0, 12).map((t) => t.trim().slice(0, 40)).filter(Boolean);
    }
    if (patch.description !== undefined) {
      data.description = patch.description.trim().slice(0, 600);
    }
    if (patch.downloadUrl !== undefined) {
      data.downloadUrl = patch.downloadUrl.slice(0, 2048);
    }
    await updateDoc(doc(db, path), data);
    if (logMeta) {
      await logActivity(ownerId, {
        action: logMeta.action,
        targetName: logMeta.targetName,
        targetId: fileId,
        targetType: 'file',
        details: logMeta.details,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkMoveFiles(ownerId: string, fileIds: string[], targetFolderId: string): Promise<void> {
  const batch = writeBatch(db);
  for (const id of fileIds) {
    batch.update(doc(db, `users/${ownerId}/files/${id}`), {
      folderId: targetFolderId,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await logActivity(ownerId, {
      action: 'move',
      targetName: `${fileIds.length} টি ফাইল`,
      targetType: 'file',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${ownerId}/files`);
  }
}

export async function bulkTrashFiles(ownerId: string, fileIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const id of fileIds) {
    batch.update(doc(db, `users/${ownerId}/files/${id}`), {
      trashed: true,
      trashedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await logActivity(ownerId, {
      action: 'delete',
      targetName: `${fileIds.length} টি ফাইল`,
      targetType: 'file',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${ownerId}/files`);
  }
}

export async function deleteFileMetadataPermanently(
  ownerId: string,
  fileId: string,
  fileName: string
): Promise<void> {
  const path = `users/${ownerId}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, path));
    await logActivity(ownerId, {
      action: 'permanent_delete',
      targetName: fileName,
      targetId: fileId,
      targetType: 'file',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Preferences
export async function loadOrCreatePreferences(
  ownerId: string,
  displayName?: string | null
): Promise<UserPreferences> {
  const path = `users/${ownerId}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, path));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      return {
        ownerId,
        theme: data.theme === 'light' ? 'light' : 'dark',
        defaultView: data.defaultView === 'list' ? 'list' : 'grid',
        storageQuotaBytes:
          typeof data.storageQuotaBytes === 'number'
            ? data.storageQuotaBytes
            : DEFAULT_STORAGE_QUOTA_BYTES,
        aiSearchConsent: Boolean(data.aiSearchConsent),
        ownerDisplayName: typeof data.ownerDisplayName === 'string' ? data.ownerDisplayName : displayName || undefined,
        updatedAt: toDate(data.updatedAt),
      };
    }

    const defaults: Record<string, unknown> = {
      ownerId,
      theme: 'dark',
      defaultView: 'grid',
      storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
      aiSearchConsent: false,
      ownerDisplayName: (displayName || 'মালিক').slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, path), defaults);
    return {
      ownerId,
      theme: 'dark',
      defaultView: 'grid',
      storageQuotaBytes: DEFAULT_STORAGE_QUOTA_BYTES,
      aiSearchConsent: false,
      ownerDisplayName: displayName || 'মালিক',
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePreferences(
  ownerId: string,
  patch: Partial<{
    theme: ThemeMode;
    defaultView: ViewMode;
    storageQuotaBytes: number;
    aiSearchConsent: boolean;
    ownerDisplayName: string;
  }>
): Promise<void> {
  const path = `users/${ownerId}/preferences/settings`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.theme) data.theme = patch.theme;
    if (patch.defaultView) data.defaultView = patch.defaultView;
    if (patch.storageQuotaBytes !== undefined) data.storageQuotaBytes = Math.round(patch.storageQuotaBytes);
    if (patch.aiSearchConsent !== undefined) data.aiSearchConsent = patch.aiSearchConsent;
    if (patch.ownerDisplayName !== undefined) data.ownerDisplayName = patch.ownerDisplayName.trim().slice(0, 120);
    await updateDoc(doc(db, path), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Active device session registration & revocation
export function getLocalDeviceId(): string {
  const key = 'meghjhanpi_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_\-]{1,128}$/.test(existing)) return existing;
    const created = generateEntityId('dev');
    localStorage.setItem(key, created);
    return created;
  } catch {
    return generateEntityId('dev');
  }
}

export async function registerCurrentDevice(ownerId: string): Promise<string> {
  const deviceId = getLocalDeviceId();
  const path = `users/${ownerId}/devices/${deviceId}`;
  const meta = detectDeviceMeta();
  try {
    const snap = await getDoc(doc(db, path));
    if (snap.exists()) {
      await updateDoc(doc(db, path), {
        deviceLabel: meta.deviceLabel.slice(0, 120),
        browser: meta.browser.slice(0, 80),
        os: meta.os.slice(0, 80),
        revoked: false,
        lastSeenAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        id: deviceId,
        ownerId,
        deviceLabel: meta.deviceLabel.slice(0, 120),
        deviceType: meta.deviceType,
        browser: meta.browser.slice(0, 80),
        os: meta.os.slice(0, 80),
        revoked: false,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
    return deviceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeDeviceSession(ownerId: string, deviceId: string): Promise<void> {
  const path = `users/${ownerId}/devices/${deviceId}`;
  try {
    await updateDoc(doc(db, path), {
      revoked: true,
      lastSeenAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

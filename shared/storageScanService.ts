/**
 * Phase 6: Storage scanner & safe orphan import service.
 *
 * - Scans an S3-compatible account or Google Drive account (bounded safely for Cloudflare Free limits).
 * - Finds stored files missing from the database (orphans) so users can preview & import them.
 * - Reports database records whose stored object is missing (read-only warning; NEVER auto-deletes).
 * - Orphan import is idempotent and never overwrites or deletes existing database rows.
 */

import type { B2Config } from './b2Storage';
import { resolveGoogleDriveProvider } from './googleDriveService';
import type { SqlDatabase } from './sqlAdapter';
import { resolveStorageProvider, type StorageServiceError } from './storageAccountService';
import {
  classifyExt,
  generateId,
  getExt,
  safeFileName,
  type StoredFileItem,
} from './vaultCore';
import {
  findFileByStoragePath,
  getStorageAccountById,
  insertFileRecord,
  listAllFileRecords,
} from './vaultRepository';

const MAX_SCAN_PAGES = 3; // Safe under Cloudflare 50 subrequest ceiling
const MAX_IMPORT_BATCH = 200;

export interface ScannedOrphanItem {
  storagePath: string;
  name: string;
  size: number;
  mimeType: string;
  category: string;
  modifiedAt?: string;
}

export interface ScannedMissingRecord {
  id: string;
  name: string;
  storagePath: string;
  size: number;
  category: string;
  createdAt: string;
}

export interface StorageScanResult {
  storageId: string;
  accountName: string;
  provider: string;
  scannedObjectCount: number;
  truncated: boolean;
  orphans: ScannedOrphanItem[];
  missingFromStorage: ScannedMissingRecord[];
  missingCheckNoteBn?: string;
}

function guessMimeFromName(name: string): string {
  const ext = getExt(name);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'pdf':
      return 'application/pdf';
    case 'txt':
    case 'md':
      return 'text/plain';
    case 'json':
      return 'application/json';
    case 'zip':
      return 'application/zip';
    default:
      return 'application/octet-stream';
  }
}

function displayNameFromKey(key: string): string {
  const last = key.split('/').pop() || key;
  // Strip common generated prefixes like "fil_xxxx_xxxx-" if present
  const cleaned = last.replace(/^[a-z]{2,4}_[a-z0-9]+_[a-f0-9]+-/i, '');
  return (cleaned || last).slice(0, 140);
}

function isInternalSystemKey(key: string): boolean {
  return key.startsWith('_meghjhanpi/') || key.startsWith('.meghjhanpi-healthcheck-');
}

export async function scanStorageAccount(
  sql: SqlDatabase,
  primaryB2: B2Config | null,
  masterKey: string | undefined,
  storageId: string
): Promise<StorageScanResult | StorageServiceError> {
  const account = await getStorageAccountById(sql, storageId);
  if (!account) {
    return { status: 404, error: 'স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }

  const dbFiles = await listAllFileRecords(sql, account.id);
  const dbPathSet = new Set(dbFiles.map((f) => f.storagePath));
  const remoteMap = new Map<string, ScannedOrphanItem>();
  let truncated = false;

  try {
    if (account.provider === 'google_drive') {
      const { adapter } = await resolveGoogleDriveProvider(sql, masterKey, account.id);
      let pageToken: string | undefined;
      for (let i = 0; i < MAX_SCAN_PAGES; i++) {
        const res = await adapter.list({ pageToken, pageSize: 100 });
        for (const f of res.files) {
          if (isInternalSystemKey(f.name)) continue;
          const sp = `gdrive:${f.id}`;
          const mime = f.mimeType || guessMimeFromName(f.name);
          const ext = getExt(f.name);
          remoteMap.set(sp, {
            storagePath: sp,
            name: safeFileName(f.name),
            size: Math.max(0, Number(f.size || 0)),
            mimeType: mime,
            category: classifyExt(mime, ext),
            ...(f.modifiedTime ? { modifiedAt: f.modifiedTime } : {}),
          });
        }
        if (res.nextPageToken) {
          pageToken = res.nextPageToken;
          truncated = i === MAX_SCAN_PAGES - 1;
        } else {
          truncated = false;
          break;
        }
      }
    } else {
      const provider = await resolveStorageProvider(sql, primaryB2, masterKey, account.id);
      let token: string | undefined;
      for (let i = 0; i < MAX_SCAN_PAGES; i++) {
        const res = await provider.list(undefined, { continuationToken: token, maxKeys: 1000 });
        for (const obj of res.objects) {
          if (!obj.key || obj.key.endsWith('/') || isInternalSystemKey(obj.key)) continue;
          const name = displayNameFromKey(obj.key);
          const mime = guessMimeFromName(name);
          const ext = getExt(name);
          remoteMap.set(obj.key, {
            storagePath: obj.key,
            name,
            size: Math.max(0, Number(obj.size || 0)),
            mimeType: mime,
            category: classifyExt(mime, ext),
            ...(obj.lastModified ? { modifiedAt: obj.lastModified } : {}),
          });
        }
        if (res.isTruncated && res.nextContinuationToken) {
          token = res.nextContinuationToken;
          truncated = i === MAX_SCAN_PAGES - 1;
        } else {
          truncated = false;
          break;
        }
      }
    }
  } catch (err) {
    return {
      status: 500,
      error: `স্টোরেজ স্ক্যান করা যায়নি: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const orphans: ScannedOrphanItem[] = [];
  for (const [sp, item] of remoteMap.entries()) {
    if (!dbPathSet.has(sp)) {
      orphans.push(item);
    }
  }

  // Only report missing DB records if listing was NOT truncated, so we never produce false positives
  const missingFromStorage: ScannedMissingRecord[] = [];
  let missingCheckNoteBn: string | undefined;
  if (!truncated) {
    for (const f of dbFiles) {
      if (f.trashed) continue;
      if (!remoteMap.has(f.storagePath)) {
        missingFromStorage.push({
          id: f.id,
          name: f.name,
          storagePath: f.storagePath,
          size: f.size,
          category: f.category,
          createdAt: f.createdAt,
        });
      }
    }
  } else {
    missingCheckNoteBn =
      'অ্যাকাউন্টে অনেক ফাইল থাকায় প্রথম দিকের তালিকা স্ক্যান করা হয়েছে। ভুল সতর্কতা এড়াতে অনুপস্থিত রেকর্ডের তালিকা আপাতত দেখানো হয়নি।';
  }

  return {
    storageId: account.id,
    accountName: account.name,
    provider: account.provider,
    scannedObjectCount: remoteMap.size,
    truncated,
    orphans: orphans.sort((a, b) => (b.modifiedAt || '').localeCompare(a.modifiedAt || '')),
    missingFromStorage,
    ...(missingCheckNoteBn ? { missingCheckNoteBn } : {}),
  };
}

export interface ImportOrphanRequestItem {
  storagePath: string;
  name: string;
  size: number;
  mimeType?: string;
  folderId?: string;
}

export async function importOrphanObjects(
  sql: SqlDatabase,
  storageId: string,
  items: ImportOrphanRequestItem[]
): Promise<{ imported: StoredFileItem[]; skipped: number } | StorageServiceError> {
  const account = await getStorageAccountById(sql, storageId);
  if (!account) {
    return { status: 404, error: 'স্টোরেজ অ্যাকাউন্টটি পাওয়া যায়নি।' };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { status: 400, error: 'ইমপোর্ট করার জন্য অন্তত একটি ফাইল নির্বাচন করুন।' };
  }
  if (items.length > MAX_IMPORT_BATCH) {
    return { status: 400, error: `একবারে সর্বোচ্চ ${MAX_IMPORT_BATCH}টি ফাইল ইমপোর্ট করা যাবে।` };
  }

  const imported: StoredFileItem[] = [];
  let skipped = 0;

  for (const raw of items) {
    const sp = typeof raw?.storagePath === 'string' ? raw.storagePath.trim() : '';
    if (!sp || sp.includes('..') || isInternalSystemKey(sp) || sp.length > 500) {
      skipped += 1;
      continue;
    }
    const existing = await findFileByStoragePath(sql, account.id, sp);
    if (existing) {
      skipped += 1;
      continue;
    }
    const cleanName = safeFileName(typeof raw.name === 'string' && raw.name.trim() ? raw.name : displayNameFromKey(sp));
    const ext = getExt(cleanName);
    const mimeType =
      typeof raw.mimeType === 'string' && raw.mimeType.trim()
        ? raw.mimeType.trim().slice(0, 120)
        : guessMimeFromName(cleanName);
    const now = new Date().toISOString();
    const record: StoredFileItem = {
      id: generateId('fil'),
      ownerId: 'owner',
      name: cleanName,
      originalName: cleanName,
      storagePath: sp,
      storageId: account.id,
      mimeType,
      extension: ext,
      category: classifyExt(mimeType, ext),
      size: Math.max(0, Math.floor(Number(raw.size || 0) || 0)),
      folderId: typeof raw.folderId === 'string' ? raw.folderId.trim().slice(0, 128) : '',
      starred: false,
      trashed: false,
      tags: ['ইমপোর্ট'],
      createdAt: now,
      updatedAt: now,
    };
    await insertFileRecord(sql, record);
    imported.push(record);
  }

  return { imported, skipped };
}

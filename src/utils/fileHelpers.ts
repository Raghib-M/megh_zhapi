import type { FileCategory, FileItem, Folder, StorageStats } from '../types/cloud';

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'avif'];
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'mkv', 'm4v'];
export const DOCUMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'txt', 'csv', 'xlsx', 'xls', 'pptx', 'ppt', 'md', 'json', 'rtf'];
export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'];
export const ARCHIVE_EXTENSIONS = ['zip', 'rar', '7z', 'tar', 'gz'];

// Formats whose active content must never be executed inside preview iframes
export const DANGEROUS_ACTIVE_EXTENSIONS = ['html', 'htm', 'xhtml', 'svg', 'js', 'mjs', 'cjs', 'php', 'sh'];

// Large files (>5 MiB) upload in streamed 16-90 MiB multipart chunks with no 90/500 MB cap.
export const MAX_UPLOAD_SIZE_BYTES = Number.MAX_SAFE_INTEGER;

export const DEFAULT_STORAGE_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB (Backblaze B2 free tier)

export function getFileExtension(filename: string): string {
  const trimmed = filename.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return '';
  return trimmed.slice(lastDot + 1).toLowerCase().slice(0, 24);
}

export function classifyFile(mimeType: string, extension: string): FileCategory {
  const ext = extension.toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (IMAGE_EXTENSIONS.includes(ext) || mime.startsWith('image/')) return 'image';
  if (VIDEO_EXTENSIONS.includes(ext) || mime.startsWith('video/')) return 'video';
  if (AUDIO_EXTENSIONS.includes(ext) || mime.startsWith('audio/')) return 'audio';
  if (ARCHIVE_EXTENSIONS.includes(ext) || mime.includes('zip') || mime.includes('compressed') || mime.includes('tar')) {
    return 'archive';
  }
  if (
    DOCUMENT_EXTENSIONS.includes(ext) ||
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    mime.includes('document')
  ) {
    return 'document';
  }
  return 'other';
}

export function isActiveContentFile(extension: string, mimeType: string): boolean {
  const ext = extension.toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  return (
    DANGEROUS_ACTIVE_EXTENSIONS.includes(ext) ||
    mime === 'text/html' ||
    mime === 'application/xhtml+xml' ||
    mime === 'image/svg+xml' ||
    mime.includes('javascript')
  );
}

export function isTextPreviewable(extension: string, mimeType: string): boolean {
  const ext = extension.toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  return (
    ['txt', 'md', 'csv', 'json', 'log', 'yaml', 'yml', 'xml', 'css', 'ts', 'tsx', 'js', 'py', 'html', 'svg'].includes(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/json'
  );
}

export function sanitizeStorageFileName(filename: string): string {
  const cleaned = filename
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 180);
  return cleaned || 'file';
}

export function resolveDuplicateName(desiredName: string, existingNames: string[]): string {
  const normalizedExisting = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!normalizedExisting.has(desiredName.toLowerCase())) return desiredName;

  const dotIdx = desiredName.lastIndexOf('.');
  const hasExt = dotIdx > 0 && dotIdx < desiredName.length - 1;
  const base = hasExt ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = hasExt ? desiredName.slice(dotIdx) : '';

  let counter = 1;
  while (counter < 1000) {
    const candidate = `${base} (${counter})${ext}`;
    if (!normalizedExisting.has(candidate.toLowerCase())) return candidate;
    counter += 1;
  }
  return `${base}-${Date.now()}${ext}`;
}

export function isValidEntityId(id: string): boolean {
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(id);
}

export function generateEntityId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'item';
  return `${cleanPrefix}_${rand}`;
}

export function validateUploadFile(file: { name: string; size: number }): { valid: boolean; reasonBn?: string } {
  if (!file.name || file.name.trim().length === 0) {
    return { valid: false, reasonBn: 'ফাইলের নাম সঠিক নয়।' };
  }
  if (file.size <= 0) {
    return { valid: false, reasonBn: 'খালি ফাইল আপলোড করা যাবে না।' };
  }
  return { valid: true };
}

export function isSafeDownloadUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true; // add this
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

export function getFolderBreadcrumbs(folderId: string, folders: Folder[]): Folder[] {
  const map = new Map(folders.map((f) => [f.id, f]));
  const chain: Folder[] = [];
  const visited = new Set<string>();
  let currentId = folderId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder = map.get(currentId);
    if (!folder) break;
    chain.unshift(folder);
    currentId = folder.parentId;
  }
  return chain;
}

export function computeStorageStats(
  files: FileItem[],
  folders: Folder[],
  quotaBytes: number
): StorageStats {
  const safeQuota = Math.max(100 * 1024 * 1024, quotaBytes || DEFAULT_STORAGE_QUOTA_BYTES);
  const byCategory: StorageStats['byCategory'] = {
    image: { count: 0, bytes: 0 },
    video: { count: 0, bytes: 0 },
    document: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    archive: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
  };

  let usedBytes = 0;
  let activeFiles = 0;
  let trashedFiles = 0;

  for (const file of files) {
    const safeSize = Math.max(0, Number.isFinite(file.size) ? file.size : 0);
    // Count all stored remote binaries toward quota until permanently deleted
    usedBytes += safeSize;
    if (file.trashed) {
      trashedFiles += 1;
      continue;
    }
    activeFiles += 1;
    const cat = file.category || 'other';
    byCategory[cat].count += 1;
    byCategory[cat].bytes += safeSize;
  }

  const activeFolders = folders.filter((f) => !f.trashed).length;
  const availableBytes = Math.max(0, safeQuota - usedBytes);
  const usagePercent = safeQuota > 0 ? Math.min(100, (usedBytes / safeQuota) * 100) : 0;

  return {
    totalFiles: activeFiles,
    totalFolders: activeFolders,
    trashedFiles,
    usedBytes,
    quotaBytes: safeQuota,
    availableBytes,
    usagePercent,
    byCategory,
  };
}

export async function computeSha256Hex(file: File): Promise<string | undefined> {
  try {
    // Skip expensive hashing for files > 25 MB to keep uploads snappy
    if (file.size > 25 * 1024 * 1024) return undefined;
    if (typeof crypto === 'undefined' || !crypto.subtle) return undefined;
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(hashBuffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

export function detectDeviceMeta(): {
  deviceLabel: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let browser = 'অজানা ব্রাউজার';
  if (/Edg\//.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//.test(ua) && !/Chromium/.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = 'Safari';

  let os = 'অজানা অপারেটিং সিস্টেম';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/iPad|Tablet/i.test(ua)) deviceType = 'tablet';
  else if (/Mobile|Android|iPhone/i.test(ua)) deviceType = 'mobile';

  const typeLabel = deviceType === 'mobile' ? 'মোবাইল' : deviceType === 'tablet' ? 'ট্যাবলেট' : 'কম্পিউটার';
  return {
    deviceLabel: `${browser} · ${os} (${typeLabel})`,
    deviceType,
    browser,
    os,
  };
}

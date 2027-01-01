/**
 * Pure upload resilience helpers for Phase 3 large uploads:
 * - Bengali ETA formatting (seconds / minutes / hours)
 * - Exponential retry backoff
 * - Retryable error classification
 * - Unfinished multipart resume record filtering
 * - Recursive drag-and-drop folder entry traversal
 */

export interface PendingResumeEntry {
  resumeKey: string;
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

export const RESUME_TTL_MS = 48 * 60 * 60 * 1000;

function toBnDigits(n: number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(Math.max(0, Math.floor(n))).replace(/\d/g, (d) => digits[Number(d)] || d);
}

/**
 * Formats estimated time remaining in clean natural Bengali.
 */
export function formatEtaBn(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) {
    return 'গতি পরিমাপ হচ্ছে…';
  }
  const total = Math.max(1, Math.round(seconds));
  if (total < 60) {
    return `আনুমানিক বাকি ${toBnDigits(total)} সেকেন্ড`;
  }
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return mins > 0
      ? `আনুমানিক বাকি ${toBnDigits(hours)} ঘণ্টা ${toBnDigits(mins)} মিনিট`
      : `আনুমানিক বাকি ${toBnDigits(hours)} ঘণ্টা`;
  }
  return secs > 0
    ? `আনুমানিক বাকি ${toBnDigits(mins)} মিনিট ${toBnDigits(secs)} সেকেন্ড`
    : `আনুমানিক বাকি ${toBnDigits(mins)} মিনিট`;
}

/**
 * Computes capped exponential retry backoff delay in milliseconds.
 */
export function computeRetryBackoffMs(attempt: number, baseMs = 600, maxMs = 5000): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(maxMs, Math.round(baseMs * Math.pow(2, safeAttempt - 1)));
}

/**
 * Returns false for user-initiated cancel/pause or auth errors that must not retry.
 */
export function isRetryableUploadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return true;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  if (code === 'upload/canceled' || code === 'upload/paused') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  if (name === 'UnauthorizedError') return false;
  return true;
}

/**
 * Filters fresh unfinished multipart resume entries from serialized localStorage JSON.
 */
export function parsePendingResumeEntries(
  rawJson: string | null | undefined,
  nowMs = Date.now()
): PendingResumeEntry[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson) as Record<string, Partial<PendingResumeEntry>>;
    if (!parsed || typeof parsed !== 'object') return [];
    const cutoff = nowMs - RESUME_TTL_MS;
    const out: PendingResumeEntry[] = [];
    for (const [resumeKey, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val.uploadId === 'string' &&
        typeof val.storagePath === 'string' &&
        typeof val.name === 'string' &&
        typeof val.size === 'number' &&
        typeof val.updatedAt === 'number' &&
        val.updatedAt > cutoff
      ) {
        out.push({
          resumeKey,
          fileId: String(val.fileId || ''),
          uploadId: val.uploadId,
          storagePath: val.storagePath,
          partSize: Math.max(1, Number(val.partSize || 16 * 1024 * 1024)),
          totalParts: Math.max(1, Number(val.totalParts || 1)),
          name: val.name,
          size: val.size,
          lastModified: Number(val.lastModified || 0),
          folderId: String(val.folderId || ''),
          updatedAt: val.updatedAt,
        });
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export interface DroppedFileEntry {
  file: File;
  folderSegments: string[];
}

interface FsEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (file: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: FsEntryLike[]) => void, err?: (e: unknown) => void) => void;
  };
}

function readAllDirectoryEntries(entry: FsEntryLike): Promise<FsEntryLike[]> {
  return new Promise((resolve) => {
    const reader = entry.createReader?.();
    if (!reader) {
      resolve([]);
      return;
    }
    const collected: FsEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          readBatch();
        },
        () => resolve(collected)
      );
    };
    readBatch();
  });
}

function readEntryFile(entry: FsEntryLike): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) {
      resolve(null);
      return;
    }
    entry.file(
      (f) => resolve(f),
      () => resolve(null)
    );
  });
}

async function walkEntry(
  entry: FsEntryLike,
  parentSegments: string[],
  out: DroppedFileEntry[]
): Promise<void> {
  if (entry.isFile) {
    const file = await readEntryFile(entry);
    if (file) out.push({ file, folderSegments: parentSegments });
    return;
  }
  if (entry.isDirectory) {
    const nextSegments = entry.name ? [...parentSegments, entry.name] : parentSegments;
    const children = await readAllDirectoryEntries(entry);
    for (const child of children) {
      await walkEntry(child, nextSegments, out);
    }
  }
}

/**
 * Extracts dropped files AND recursively walks dropped folders using webkitGetAsEntry.
 * Falls back cleanly to dataTransfer.files when folder entry APIs are unavailable.
 */
export async function extractDroppedEntries(dataTransfer: DataTransfer): Promise<DroppedFileEntry[]> {
  const items = dataTransfer.items;
  if (items && items.length > 0) {
    const entries: FsEntryLike[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as DataTransferItem & { webkitGetAsEntry?: () => FsEntryLike | null };
      if (item.kind !== 'file') continue;
      const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
      if (entry) entries.push(entry);
    }
    if (entries.length > 0) {
      const out: DroppedFileEntry[] = [];
      for (const entry of entries) {
        await walkEntry(entry, [], out);
      }
      if (out.length > 0) return out;
    }
  }

  return Array.from(dataTransfer.files || []).map((file) => ({ file, folderSegments: [] }));
}

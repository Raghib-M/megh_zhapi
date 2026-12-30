/**
 * Reads & clears incoming payloads intercepted by public/share-target-sw.js
 * when the user shares files, links, or text to মেঘঝাঁপি via Android/PWA Share Sheet.
 */

export const SHARE_TARGET_CACHE_NAME = 'meghjhanpi-share-target-v1';

export interface PendingSharedPayload {
  title: string;
  text: string;
  url: string;
  files: File[];
}

export async function consumePendingShareTarget(): Promise<PendingSharedPayload | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const exists = await caches.has(SHARE_TARGET_CACHE_NAME);
    if (!exists) return null;

    const cache = await caches.open(SHARE_TARGET_CACHE_NAME);
    const metaRes = await cache.match('/__mj_share__/meta.json');
    let title = '';
    let text = '';
    let url = '';
    let fileCount = 0;

    if (metaRes) {
      const meta = (await metaRes.json().catch(() => ({}))) as {
        title?: string;
        text?: string;
        url?: string;
        fileCount?: number;
      };
      title = typeof meta.title === 'string' ? meta.title.trim() : '';
      text = typeof meta.text === 'string' ? meta.text.trim() : '';
      url = typeof meta.url === 'string' ? meta.url.trim() : '';
      fileCount = Number(meta.fileCount || 0);
    }

    const files: File[] = [];
    for (let i = 0; i < fileCount; i++) {
      const fileRes = await cache.match(`/__mj_share__/file-${i}`);
      if (!fileRes) continue;
      const blob = await fileRes.blob();
      const rawName = fileRes.headers.get('X-MJ-File-Name') || '';
      const decodedName = rawName ? decodeURIComponent(rawName) : `shared-${Date.now()}-${i + 1}`;
      const mimeType = fileRes.headers.get('Content-Type') || blob.type || 'application/octet-stream';
      files.push(new File([blob], decodedName, { type: mimeType }));
    }

    await caches.delete(SHARE_TARGET_CACHE_NAME);

    if (files.length === 0 && !title && !text && !url) return null;
    return { title, text, url, files };
  } catch {
    return null;
  }
}

/**
 * Splits a File's relative folder path (from webkitdirectory or drag-drop directory entries)
 * into sanitized folder segments.
 */
export function parseRelativeFolderPath(relativePath: string): string[] {
  if (!relativePath) return [];
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return [];
  return parts
    .slice(0, -1)
    .map((p) => p.trim().slice(0, 80))
    .filter((p) => p && p !== '.' && p !== '..');
}

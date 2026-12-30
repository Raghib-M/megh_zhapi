/**
 * Browser Cache API storage for owner-pinned offline favourite files.
 * Keeps binaries strictly on the owner's device without exposing credentials.
 */

const OFFLINE_CACHE_NAME = 'meghjhanpi-offline-files-v1';

function cacheKeyForFile(fileId: string): string {
  return `/__mj_offline__/${encodeURIComponent(fileId)}`;
}

export function isOfflineCacheSupported(): boolean {
  return typeof window !== 'undefined' && 'caches' in window;
}

export async function cacheFileOffline(fileId: string, blob: Blob, mimeType?: string): Promise<boolean> {
  if (!isOfflineCacheSupported() || !fileId) return false;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const headers = new Headers({
      'Content-Type': mimeType || blob.type || 'application/octet-stream',
      'X-MJ-Cached-At': new Date().toISOString(),
      'X-MJ-Size': String(blob.size),
    });
    await cache.put(cacheKeyForFile(fileId), new Response(blob, { status: 200, headers }));
    return true;
  } catch {
    return false;
  }
}

export async function removeOfflineCachedFile(fileId: string): Promise<void> {
  if (!isOfflineCacheSupported() || !fileId) return;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.delete(cacheKeyForFile(fileId));
  } catch {
    // ignore cache errors
  }
}

export async function getOfflineCachedBlob(fileId: string): Promise<Blob | null> {
  if (!isOfflineCacheSupported() || !fileId) return null;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const match = await cache.match(cacheKeyForFile(fileId));
    if (!match) return null;
    return await match.blob();
  } catch {
    return null;
  }
}

export async function getOfflineCachedBlobUrl(fileId: string): Promise<string | null> {
  const blob = await getOfflineCachedBlob(fileId);
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

export async function listOfflineCachedFileIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  if (!isOfflineCacheSupported()) return ids;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const keys = await cache.keys();
    for (const req of keys) {
      const url = new URL(req.url);
      if (url.pathname.startsWith('/__mj_offline__/')) {
        ids.add(decodeURIComponent(url.pathname.slice('/__mj_offline__/'.length)));
      }
    }
  } catch {
    // ignore
  }
  return ids;
}

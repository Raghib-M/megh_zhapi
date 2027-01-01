/**
 * Shared HTTP media streaming helper for Cloudflare Pages Functions and Express preview.
 *
 * Fixes:
 *   1. Routes reads across ALL providers: primary B2, secondary S3-compatible accounts
 *      (B2 #2, R2, MEGA S4, custom S3), and Google Drive.
 *   2. Allows streaming existing files from paused accounts (`allowPaused: true`).
 *   3. Validates single-range HTTP `Range` headers safely and preserves `206` and `416`
 *      responses instead of turning `416` into `404`.
 *   4. Infers accurate media MIME types when files were stored as `application/octet-stream`.
 *   5. Sets `Accept-Ranges`, `Content-Range`, `Content-Length`, `ETag`, `Cache-Control`,
 *      `Vary: Range`, and `X-Content-Type-Options: nosniff`, and supports `HEAD`.
 */

import type { B2Config } from './b2Storage';
import { readGoogleDriveFile } from './googleDriveService';
import type { SqlDatabase } from './sqlAdapter';
import { resolveStorageProvider } from './storageAccountService';
import { ACTIVE_UNSAFE_EXTENSIONS, type StoredFileItem } from './vaultCore';

const EXTENSION_MIME_MAP: Record<string, string> = {
  // Video
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
  // Audio
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  // Image
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  heif: 'image/heif',
  // Documents
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
};

/**
 * Validates a single HTTP byte-range header. Rejects multi-range or malformed values.
 */
export function sanitizeRangeHeader(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes(',')) return null;
  const m = trimmed.match(/^bytes=(\d*)-(\d*)$/i);
  if (!m) return null;
  const [, startStr, endStr] = m;
  if (!startStr && !endStr) return null;
  if (startStr && endStr) {
    const start = Number(startStr);
    const end = Number(endStr);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
      return null;
    }
    return `bytes=${start}-${end}`;
  }
  if (startStr) {
    const start = Number(startStr);
    if (!Number.isSafeInteger(start) || start < 0) return null;
    return `bytes=${start}-`;
  }
  const suffix = Number(endStr);
  if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
  return `bytes=-${suffix}`;
}

/**
 * Resolves a safe, browser-playable MIME type for streaming.
 * Active HTML/SVG/JS formats are always neutralized to `text/plain`.
 */
export function resolveStreamMimeType(file: Pick<StoredFileItem, 'extension' | 'mimeType'>): string {
  const ext = (file.extension || '').toLowerCase().replace(/^\./, '');
  if (ACTIVE_UNSAFE_EXTENSIONS.includes(ext)) {
    return 'text/plain; charset=utf-8';
  }
  const stored = (file.mimeType || '').trim().toLowerCase();
  if (stored && stored !== 'application/octet-stream' && stored !== 'binary/octet-stream') {
    return file.mimeType.trim();
  }
  return EXTENSION_MIME_MAP[ext] || file.mimeType?.trim() || 'application/octet-stream';
}

export interface OpenMediaResult {
  response: Response;
  providerLabel: string;
}

/**
 * Opens an upstream media response from Google Drive, primary B2, or any secondary
 * S3-compatible account (including paused accounts so existing media remains viewable).
 */
export async function openMediaUpstream(params: {
  sql: SqlDatabase;
  primaryB2: B2Config | null;
  masterKey?: string;
  file: StoredFileItem;
  rangeHeader?: string | null;
}): Promise<OpenMediaResult> {
  const { sql, primaryB2, masterKey, file } = params;
  const safeRange = sanitizeRangeHeader(params.rangeHeader);

  if (file.storagePath.startsWith('gdrive:') && file.storageId) {
    const response = await readGoogleDriveFile(
      sql,
      masterKey,
      file.storageId,
      file.storagePath,
      safeRange
    );
    return { response, providerLabel: 'Google Drive' };
  }

  const provider = await resolveStorageProvider(sql, primaryB2, masterKey, file.storageId, {
    allowPaused: true,
  });
  const response = await provider.read(file.storagePath, safeRange);
  return {
    response,
    providerLabel:
      provider.provider === 'backblaze_b2'
        ? 'Backblaze B2'
        : provider.provider === 'cloudflare_r2'
          ? 'Cloudflare R2'
          : provider.provider === 'mega_s4'
            ? 'MEGA S4'
            : 'S3 স্টোরেজ',
  };
}

/**
 * Builds consistent HTTP streaming headers for both `GET` and `HEAD` responses.
 */
export function buildMediaResponseHeaders(params: {
  file: StoredFileItem;
  upstreamHeaders: Headers;
  status: number;
  forceDownload: boolean;
}): Headers {
  const { file, upstreamHeaders, status, forceDownload } = params;
  const ext = (file.extension || '').toLowerCase().replace(/^\./, '');
  const activeUnsafe = ACTIVE_UNSAFE_EXTENSIONS.includes(ext);
  const mustDownload = activeUnsafe || forceDownload;

  const headers = new Headers();
  headers.set('Content-Type', resolveStreamMimeType(file));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Accept-Ranges', 'bytes');
  headers.set(
    'Content-Disposition',
    `${mustDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`
  );
  headers.set('Vary', 'Range');
  headers.set(
    'Cache-Control',
    mustDownload ? 'private, no-store' : 'private, max-age=3600'
  );

  const contentLen = upstreamHeaders.get('content-length');
  const contentRange = upstreamHeaders.get('content-range');
  const etag = upstreamHeaders.get('etag');
  const lastMod = upstreamHeaders.get('last-modified');

  if (contentLen) headers.set('Content-Length', contentLen);
  if (contentRange) headers.set('Content-Range', contentRange);
  if (etag) {
    headers.set('ETag', etag);
  } else if (file.checksum && status === 200) {
    headers.set('ETag', `"${file.checksum.slice(0, 32)}"`);
  }
  if (lastMod) headers.set('Last-Modified', lastMod);
  return headers;
}

/**
 * Produces a streaming Web `Response` for Cloudflare Pages Functions (`GET` or `HEAD`).
 */
export async function handleEdgeMediaStream(params: {
  sql: SqlDatabase;
  primaryB2: B2Config | null;
  masterKey?: string;
  file: StoredFileItem;
  rangeHeader?: string | null;
  forceDownload: boolean;
  isHead?: boolean;
}): Promise<Response> {
  const { sql, primaryB2, masterKey, file, rangeHeader, forceDownload, isHead } = params;

  // For HEAD requests, probe only the first byte so upstream never sends a full body.
  const effectiveRange = isHead ? sanitizeRangeHeader(rangeHeader) || 'bytes=0-0' : rangeHeader;
  const { response: upstream, providerLabel } = await openMediaUpstream({
    sql,
    primaryB2,
    masterKey,
    file,
    rangeHeader: effectiveRange,
  });

  if (upstream.status === 416) {
    // Discard body safely to release socket/subrequest.
    void upstream.body?.cancel().catch(() => undefined);
    const headers = new Headers();
    const cr = upstream.headers.get('content-range') || `bytes */${Math.max(0, file.size || 0)}`;
    headers.set('Content-Range', cr);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Vary', 'Range');
    return new Response(null, { status: 416, headers });
  }

  if (!upstream.ok && upstream.status !== 206) {
    void upstream.body?.cancel().catch(() => undefined);
    const status = upstream.status === 404 ? 404 : 502;
    return new Response(
      JSON.stringify({
        error:
          upstream.status === 404
            ? `${providerLabel}-এ ফাইলটি পাওয়া যায়নি।`
            : `${providerLabel} থেকে ফাইলটি আনা যায়নি (${upstream.status})।`,
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const outStatus = isHead ? (rangeHeader ? 206 : 200) : upstream.status === 206 ? 206 : 200;
  const headers = buildMediaResponseHeaders({
    file,
    upstreamHeaders: upstream.headers,
    status: outStatus,
    forceDownload,
  });

  if (isHead) {
    // Recover full file length from Content-Range when we probed bytes=0-0.
    const cr = upstream.headers.get('content-range');
    const totalMatch = cr?.match(/\/(\d+)$/);
    if (!rangeHeader && totalMatch) {
      headers.set('Content-Length', totalMatch[1]);
      headers.delete('Content-Range');
    } else if (!rangeHeader && file.size > 0) {
      headers.set('Content-Length', String(file.size));
      headers.delete('Content-Range');
    }
    void upstream.body?.cancel().catch(() => undefined);
    return new Response(null, { status: outStatus, headers });
  }

  return new Response(upstream.body, {
    status: outStatus,
    headers,
  });
}

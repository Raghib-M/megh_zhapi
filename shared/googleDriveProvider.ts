/**
 * Pure Web Standards Google Drive REST v3 adapter for Phase 4.
 * Runs identically on Cloudflare Pages Functions (Workers runtime) and Node.js 22+.
 *
 * Scope policy:
 *   - Requests ONLY `https://www.googleapis.com/auth/drive.file` with offline access.
 *   - Google automatically restricts listing/reading to files created by this app.
 *
 * Resumable uploads:
 *   - Sequential chunks in exact multiples of 256 KiB (<= 80 MiB per chunk, safe for
 *     Cloudflare's 100 MB request body ceiling).
 *   - Streams chunk bodies without buffering full files in Worker memory.
 */

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
export const GOOGLE_DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const GOOGLE_CHUNK_GRANULARITY = 256 * 1024; // 256 KiB
export const GOOGLE_DEFAULT_CHUNK_SIZE = 16 * 1024 * 1024; // 16 MiB (64 × 256 KiB)
export const GOOGLE_MAX_CHUNK_SIZE = 80 * 1024 * 1024; // 80 MiB (320 × 256 KiB, safely under 100 MB limit)

export class GoogleAuthError extends Error {
  readonly code: 'invalid_grant' | 'unauthorized' | 'missing_token';
  constructor(message: string, code: 'invalid_grant' | 'unauthorized' | 'missing_token' = 'invalid_grant') {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

export function isGoogleAuthError(err: unknown): err is GoogleAuthError {
  return (
    err instanceof GoogleAuthError ||
    (Boolean(err) && typeof err === 'object' && (err as { name?: unknown }).name === 'GoogleAuthError')
  );
}

/**
 * Computes a chunk size that is ALWAYS an exact multiple of 256 KiB,
 * clamped between 256 KiB and 80 MiB.
 */
export function computeGoogleChunkSize(preferredBytes = GOOGLE_DEFAULT_CHUNK_SIZE): number {
  const safe = Number.isFinite(preferredBytes) ? preferredBytes : GOOGLE_DEFAULT_CHUNK_SIZE;
  const clamped = Math.max(GOOGLE_CHUNK_GRANULARITY, Math.min(GOOGLE_MAX_CHUNK_SIZE, Math.floor(safe)));
  return Math.floor(clamped / GOOGLE_CHUNK_GRANULARITY) * GOOGLE_CHUNK_GRANULARITY;
}

/**
 * Formats the Content-Range header for Google Drive resumable upload chunks.
 */
export function computeGoogleContentRange(start: number, chunkLength: number, totalSize: number): string {
  const safeStart = Math.max(0, Math.floor(start));
  const safeLen = Math.max(0, Math.floor(chunkLength));
  const safeTotal = Math.max(0, Math.floor(totalSize));
  if (safeTotal === 0) return 'bytes */0';
  const end = safeStart + safeLen - 1;
  return `bytes ${safeStart}-${end}/${safeTotal}`;
}

/**
 * Parses Google's `Range: bytes=0-16777215` response header on HTTP 308 Resume Incomplete
 * and returns the next byte offset expected by Google Drive.
 */
export function parseGoogleResumeNextByte(rangeHeader: string | null | undefined): number {
  if (!rangeHeader) return 0;
  const match = String(rangeHeader).match(/bytes\s*=\s*\d+\s*-\s*(\d+)/i);
  if (!match) return 0;
  const lastByte = Number(match[1]);
  return Number.isFinite(lastByte) && lastByte >= 0 ? lastByte + 1 : 0;
}

/**
 * SSRF guard for Google Drive resumable upload session URLs returned by `Location`.
 */
export function isAllowedGoogleUploadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'www.googleapis.com' || host === 'content.googleapis.com';
  } catch {
    return false;
  }
}

/**
 * Builds the Google OAuth 2.0 consent URL requesting strictly `drive.file` + offline access.
 */
export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  loginHint?: string;
}): string {
  const url = new URL(GOOGLE_OAUTH_AUTH_URL);
  url.searchParams.set('client_id', params.clientId.trim());
  url.searchParams.set('redirect_uri', params.redirectUri.trim());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_DRIVE_SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'false');
  url.searchParams.set('state', params.state);
  if (params.loginHint && params.loginHint.trim()) {
    url.searchParams.set('login_hint', params.loginHint.trim());
  }
  return url.toString();
}

export interface GoogleTokenResponse {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  scope?: string;
}

export async function exchangeGoogleAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code: params.code,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Google টোকেন বিনিময় ব্যর্থ (${res.status})।`);
  }
  if (!res.ok || typeof json.access_token !== 'string') {
    const errDesc = String(json.error_description || json.error || `HTTP ${res.status}`);
    throw new Error(`Google অনুমোদন ব্যর্থ: ${errDesc}`);
  }
  return {
    accessToken: json.access_token,
    expiresIn: Math.max(60, Number(json.expires_in || 3600)),
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : undefined,
    scope: typeof json.scope === 'string' ? json.scope : undefined,
  };
}

export async function refreshGoogleAccessToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new GoogleAuthError(`Google টোকেন নবায়ন ব্যর্থ (${res.status})।`, 'unauthorized');
  }
  if (!res.ok || typeof json.access_token !== 'string') {
    const errCode = String(json.error || '');
    const errDesc = String(json.error_description || errCode || `HTTP ${res.status}`);
    throw new GoogleAuthError(
      errCode === 'invalid_grant'
        ? 'Google অনুমোদনের মেয়াদ শেষ বা বাতিল হয়েছে। অনুগ্রহ করে Reconnect করুন।'
        : `Google টোকেন নবায়ন ব্যর্থ: ${errDesc}`,
      errCode === 'invalid_grant' ? 'invalid_grant' : 'unauthorized'
    );
  }
  return {
    accessToken: json.access_token,
    expiresIn: Math.max(60, Number(json.expires_in || 3600)),
    scope: typeof json.scope === 'string' ? json.scope : undefined,
  };
}

export interface GoogleDriveQuota {
  limitBytes: number | null;
  usedBytes: number;
  usageInDriveBytes: number;
  trashBytes: number;
  email: string;
  displayName: string;
}

export interface GoogleDriveFileMeta {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  modifiedTime?: string;
  trashed?: boolean;
  md5Checksum?: string;
}

export interface GoogleDriveTestResult {
  ok: boolean;
  latencyMs: number;
  messageBn: string;
  steps: { write: boolean; read: boolean; delete: boolean };
  error?: string;
  needsReconnect?: boolean;
}

export interface GoogleDriveProviderConfig {
  id: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  onTokenRefreshed?: (token: { accessToken: string; accessTokenExpiresAt: number }) => Promise<void>;
}

const TEXT_ENCODER = new TextEncoder();

export function createGoogleDriveProvider(config: GoogleDriveProviderConfig) {
  let cachedAccessToken = config.accessToken || '';
  let cachedExpiresAt = config.accessTokenExpiresAt || 0;

  async function resolveAccessToken(forceRefresh = false): Promise<string> {
    if (!config.refreshToken) {
      throw new GoogleAuthError('Google refresh token সংরক্ষিত নেই। Reconnect করুন।', 'missing_token');
    }
    const now = Date.now();
    if (!forceRefresh && cachedAccessToken && cachedExpiresAt > now + 60_000) {
      return cachedAccessToken;
    }
    const refreshed = await refreshGoogleAccessToken({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      refreshToken: config.refreshToken,
    });
    cachedAccessToken = refreshed.accessToken;
    cachedExpiresAt = now + refreshed.expiresIn * 1000;
    if (config.onTokenRefreshed) {
      await config.onTokenRefreshed({
        accessToken: cachedAccessToken,
        accessTokenExpiresAt: cachedExpiresAt,
      });
    }
    return cachedAccessToken;
  }

  async function driveFetch(url: string, init: RequestInit = {}, allowRetry = true): Promise<Response> {
    const token = await resolveAccessToken(false);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, { ...init, headers });
    if (res.status === 401 && allowRetry) {
      await resolveAccessToken(true);
      return driveFetch(url, init, false);
    }
    if (res.status === 401) {
      throw new GoogleAuthError('Google অনুমোদন ব্যর্থ হয়েছে। অনুগ্রহ করে Reconnect করুন।', 'unauthorized');
    }
    return res;
  }

  return {
    id: config.id,
    provider: 'google_drive' as const,

    async getQuota(): Promise<GoogleDriveQuota> {
      const res = await driveFetch(
        `${GOOGLE_DRIVE_API_BASE}/about?fields=storageQuota(limit,usage,usageInDrive,usageInDriveTrash),user(emailAddress,displayName)`
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Google Drive কোটা তথ্য পাওয়া যায়নি (${res.status}): ${errText.slice(0, 180)}`);
      }
      const data = (await res.json()) as {
        storageQuota?: {
          limit?: string;
          usage?: string;
          usageInDrive?: string;
          usageInDriveTrash?: string;
        };
        user?: { emailAddress?: string; displayName?: string };
      };
      const q = data.storageQuota || {};
      const limitRaw = q.limit != null ? Number(q.limit) : Number.NaN;
      return {
        limitBytes: Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : null,
        usedBytes: Math.max(0, Number(q.usage || 0) || 0),
        usageInDriveBytes: Math.max(0, Number(q.usageInDrive || 0) || 0),
        trashBytes: Math.max(0, Number(q.usageInDriveTrash || 0) || 0),
        email: String(data.user?.emailAddress || ''),
        displayName: String(data.user?.displayName || ''),
      };
    },

    async startResumableUpload(params: {
      name: string;
      mimeType: string;
      totalSize: number;
      parentFolderId?: string;
    }): Promise<{ sessionUrl: string }> {
      const metadata: Record<string, unknown> = {
        name: params.name,
        mimeType: params.mimeType || 'application/octet-stream',
        appProperties: { meghjhanpi: '1' },
      };
      if (params.parentFolderId) {
        metadata.parents = [params.parentFolderId];
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': params.mimeType || 'application/octet-stream',
      };
      if (Number.isFinite(params.totalSize) && params.totalSize >= 0) {
        headers['X-Upload-Content-Length'] = String(Math.floor(params.totalSize));
      }

      const res = await driveFetch(
        `${GOOGLE_DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size,mimeType`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(metadata),
        }
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Google Drive আপলোড শুরু করা যায়নি (${res.status}): ${errText.slice(0, 180)}`);
      }
      const location = res.headers.get('location') || '';
      if (!location || !isAllowedGoogleUploadUrl(location)) {
        throw new Error('Google Drive নিরাপদ আপলোড সেশন লিংক ফেরত দেয়নি।');
      }
      return { sessionUrl: location };
    },

    async uploadResumableChunk(params: {
      sessionUrl: string;
      start: number;
      totalSize: number;
      chunkLength: number;
      body: ReadableStream<Uint8Array> | Uint8Array;
      mimeType?: string;
    }): Promise<
      | { done: false; nextByte: number }
      | { done: true; file: GoogleDriveFileMeta }
    > {
      if (!isAllowedGoogleUploadUrl(params.sessionUrl)) {
        throw new Error('অননুমোদিত Google আপলোড URL প্রত্যাখ্যান করা হয়েছে।');
      }
      const headers = new Headers();
      headers.set('Content-Type', params.mimeType || 'application/octet-stream');
      headers.set('Content-Range', computeGoogleContentRange(params.start, params.chunkLength, params.totalSize));
      if (params.chunkLength >= 0) {
        headers.set('Content-Length', String(Math.floor(params.chunkLength)));
      }

      const res = await fetch(params.sessionUrl, {
        method: 'PUT',
        headers,
        body: params.body as BodyInit,
        // @ts-expect-error duplex required by Node/undici when streaming ReadableStream bodies
        duplex: 'half',
      });

      if (res.status === 308) {
        const nextByte = parseGoogleResumeNextByte(res.headers.get('range'));
        return {
          done: false,
          nextByte: nextByte > params.start ? nextByte : params.start + params.chunkLength,
        };
      }

      if (res.status === 200 || res.status === 201) {
        const data = (await res.json()) as {
          id?: string;
          name?: string;
          size?: string | number;
          mimeType?: string;
        };
        if (!data.id) {
          throw new Error('Google Drive ফাইল আইডি ফেরত দেয়নি।');
        }
        return {
          done: true,
          file: {
            id: data.id,
            name: String(data.name || ''),
            size: Math.max(0, Number(data.size ?? params.totalSize) || 0),
            mimeType: String(data.mimeType || params.mimeType || 'application/octet-stream'),
          },
        };
      }

      const errText = await res.text().catch(() => '');
      if (res.status === 401) {
        throw new GoogleAuthError('Google আপলোড অনুমোদনের মেয়াদ শেষ হয়েছে। Reconnect করুন।', 'unauthorized');
      }
      throw new Error(`Google Drive খণ্ড আপলোড ব্যর্থ (${res.status}): ${errText.slice(0, 180)}`);
    },

    async abortResumableUpload(sessionUrl: string): Promise<void> {
      if (!isAllowedGoogleUploadUrl(sessionUrl)) return;
      await fetch(sessionUrl, { method: 'DELETE' }).catch(() => undefined);
    },

    async read(fileId: string, rangeHeader?: string | null): Promise<Response> {
      const headers = new Headers();
      if (rangeHeader && /^bytes=/i.test(rangeHeader.trim())) {
        headers.set('Range', rangeHeader.trim());
      }
      return driveFetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
        { method: 'GET', headers }
      );
    },

    async head(fileId: string): Promise<{ exists: boolean; file?: GoogleDriveFileMeta }> {
      const res = await driveFetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,size,mimeType,modifiedTime,trashed,md5Checksum`
      );
      if (res.status === 404) return { exists: false };
      if (!res.ok) {
        throw new Error(`Google Drive ফাইল তথ্য পড়া যায়নি (${res.status})।`);
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        exists: true,
        file: {
          id: String(data.id || fileId),
          name: String(data.name || ''),
          size: Math.max(0, Number(data.size || 0) || 0),
          mimeType: String(data.mimeType || 'application/octet-stream'),
          modifiedTime: typeof data.modifiedTime === 'string' ? data.modifiedTime : undefined,
          trashed: Boolean(data.trashed),
          md5Checksum: typeof data.md5Checksum === 'string' ? data.md5Checksum : undefined,
        },
      };
    },

    async delete(fileId: string): Promise<void> {
      const res = await driveFetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
        { method: 'DELETE' }
      );
      if (res.status === 404 || res.status === 204 || res.ok) return;
      const errText = await res.text().catch(() => '');
      throw new Error(`Google Drive ফাইল মুছে ফেলা যায়নি (${res.status}): ${errText.slice(0, 180)}`);
    },

    async list(options: { pageToken?: string; pageSize?: number } = {}): Promise<{
      files: GoogleDriveFileMeta[];
      nextPageToken?: string;
    }> {
      const params = new URLSearchParams({
        q: 'trashed = false',
        fields: 'nextPageToken,files(id,name,size,mimeType,modifiedTime)',
        pageSize: String(Math.max(1, Math.min(100, Math.floor(options.pageSize || 50)))),
      });
      if (options.pageToken) params.set('pageToken', options.pageToken);
      const res = await driveFetch(`${GOOGLE_DRIVE_API_BASE}/files?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Google Drive ফাইল তালিকা পাওয়া যায়নি (${res.status})।`);
      }
      const data = (await res.json()) as {
        files?: Array<Record<string, unknown>>;
        nextPageToken?: string;
      };
      return {
        files: (data.files || []).map((f) => ({
          id: String(f.id || ''),
          name: String(f.name || ''),
          size: Math.max(0, Number(f.size || 0) || 0),
          mimeType: String(f.mimeType || 'application/octet-stream'),
          modifiedTime: typeof f.modifiedTime === 'string' ? f.modifiedTime : undefined,
        })),
        ...(data.nextPageToken ? { nextPageToken: data.nextPageToken } : {}),
      };
    },

    async test(): Promise<GoogleDriveTestResult> {
      const started = Date.now();
      const steps = { write: false, read: false, delete: false };
      const payloadText = `meghjhanpi-gdrive-healthcheck:${Date.now()}`;
      const payloadBytes = TEXT_ENCODER.encode(payloadText);
      let createdFileId: string | null = null;

      try {
        const { sessionUrl } = await this.startResumableUpload({
          name: `.meghjhanpi-healthcheck-${Date.now()}.txt`,
          mimeType: 'text/plain; charset=utf-8',
          totalSize: payloadBytes.byteLength,
        });
        const uploaded = await this.uploadResumableChunk({
          sessionUrl,
          start: 0,
          totalSize: payloadBytes.byteLength,
          chunkLength: payloadBytes.byteLength,
          body: payloadBytes,
          mimeType: 'text/plain; charset=utf-8',
        });
        if (!uploaded.done || !uploaded.file.id) {
          throw new Error('Healthcheck upload did not complete');
        }
        createdFileId = uploaded.file.id;
        steps.write = true;

        const readRes = await this.read(createdFileId);
        if (!readRes.ok) {
          throw new Error(`Read failed (${readRes.status})`);
        }
        const got = await readRes.text();
        if (got !== payloadText) {
          throw new Error('Read verification mismatch');
        }
        steps.read = true;
      } catch (err) {
        if (createdFileId) {
          await this.delete(createdFileId).catch(() => undefined);
        }
        const needsReconnect = isGoogleAuthError(err);
        const errorMsg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          needsReconnect,
          messageBn: needsReconnect
            ? errorMsg
            : !steps.write
              ? 'Google Drive-এ লেখার (Write) পরীক্ষা ব্যর্থ হয়েছে।'
              : 'Google Drive থেকে পড়ার (Read) পরীক্ষা ব্যর্থ হয়েছে।',
          error: errorMsg.slice(0, 260),
        };
      }

      try {
        await this.delete(createdFileId!);
        steps.delete = true;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          needsReconnect: isGoogleAuthError(err),
          messageBn: 'Google Drive থেকে টেস্ট ফাইল মুছতে (Delete) ব্যর্থ হয়েছে।',
          error: errorMsg.slice(0, 260),
        };
      }

      return {
        ok: true,
        latencyMs: Math.max(0, Date.now() - started),
        steps,
        messageBn: 'Google Drive-এ লেখা, পড়া ও মুছে ফেলার বাস্তব পরীক্ষা সফল — অ্যাকাউন্টটি সংযুক্ত।',
      };
    },
  };
}

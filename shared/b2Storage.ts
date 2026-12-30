/**
 * Zero-dependency Backblaze B2 (S3-compatible) client using pure Web Standards
 * (fetch + Web Crypto API AWS SigV4). Works identically in Node.js 22 and
 * Cloudflare Pages Functions / Workers without @aws-sdk/client-s3.
 */

export interface B2Config {
  keyId: string;
  applicationKey: string;
  bucket: string;
  host: string;
  region: string;
}

export interface EnvLike {
  [key: string]: string | undefined;
}

const TEXT_ENCODER = new TextEncoder();

export function parseB2Endpoint(rawEndpoint: string): { host: string; region: string } {
  const cleaned = rawEndpoint
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const host = cleaned.split('/')[0] || '';
  // Typical Backblaze B2 S3 host: s3.us-west-004.backblazeb2.com
  const match = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
  const region = match ? match[1].toLowerCase() : 'us-east-1';
  return { host, region };
}

function cleanEnvValue(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getMissingB2Vars(env: EnvLike): string[] {
  const missing: string[] = [];
  if (!cleanEnvValue(env.B2_KEY_ID)) missing.push('B2_KEY_ID');
  if (!cleanEnvValue(env.B2_APPLICATION_KEY)) missing.push('B2_APPLICATION_KEY');
  if (!cleanEnvValue(env.B2_BUCKET_NAME)) missing.push('B2_BUCKET_NAME');
  if (!cleanEnvValue(env.B2_ENDPOINT)) missing.push('B2_ENDPOINT');
  return missing;
}

export function readB2Config(env: EnvLike): B2Config | null {
  const keyId = cleanEnvValue(env.B2_KEY_ID);
  const applicationKey = cleanEnvValue(env.B2_APPLICATION_KEY);
  const bucket = cleanEnvValue(env.B2_BUCKET_NAME);
  const rawEndpoint = cleanEnvValue(env.B2_ENDPOINT);
  if (!keyId || !applicationKey || !bucket || !rawEndpoint) {
    return null;
  }
  const { host, region } = parseB2Endpoint(rawEndpoint);
  if (!host || !region) return null;
  return { keyId, applicationKey, bucket, host, region };
}

/**
 * RFC 3986 encoding for individual S3 object key segments while preserving '/'.
 */
export function encodeS3Key(key: string): string {
  return key
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    )
    .join('/');
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += arr[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const input = typeof data === 'string' ? TEXT_ENCODER.encode(data) : data;
  const view = input instanceof Uint8Array ? input : new Uint8Array(input);
  const digest = await crypto.subtle.digest('SHA-256', view as BufferSource);
  return toHex(digest);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array | string, data: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? TEXT_ENCODER.encode(key) : key;
  const keyView = rawKey instanceof Uint8Array ? rawKey : new Uint8Array(rawKey);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyView as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, TEXT_ENCODER.encode(data) as BufferSource);
  return new Uint8Array(sig);
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

async function deriveSigningKey(secretKey: string, dateStamp: string, region: string): Promise<Uint8Array> {
  const kDate = await hmacSha256(`AWS4${secretKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, 's3');
  return hmacSha256(kService, 'aws4_request');
}

async function signedB2Fetch(
  cfg: B2Config,
  method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
  key: string,
  options: {
    body?: Uint8Array;
    contentType?: string;
    query?: Record<string, string>;
  } = {}
): Promise<Response> {
  const cleanKey = key.replace(/^\/+/, '');
  const encodedPath = `/${encodeS3Key(cfg.bucket)}/${encodeS3Key(cleanKey)}`;
  const canonicalQuery = encodeCanonicalQuery(options.query || {});
  const url = `https://${cfg.host}${encodedPath}${canonicalQuery ? `?${canonicalQuery}` : ''}`;

  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash =
    (method === 'PUT' || method === 'POST') && options.body
      ? await sha256Hex(options.body)
      : await sha256Hex('');

  const headerPairs: Array<[string, string]> = [
    ['host', cfg.host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ];
  if ((method === 'PUT' || method === 'POST') && options.contentType) {
    headerPairs.push(['content-type', options.contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v.trim()}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');
  const canonicalRequest = [
    method,
    encodedPath,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await deriveSigningKey(cfg.applicationKey, dateStamp, cfg.region);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));
  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers = new Headers();
  headers.set('Authorization', authorization);
  headers.set('x-amz-content-sha256', payloadHash);
  headers.set('x-amz-date', amzDate);
  if ((method === 'PUT' || method === 'POST') && options.contentType) {
    headers.set('Content-Type', options.contentType);
  }

  return fetch(url, {
    method,
    headers,
    body: (method === 'PUT' || method === 'POST') && options.body ? (options.body as BodyInit) : undefined,
  });
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeCanonicalQuery(params: Record<string, string>): string {
  const entries = Object.entries(params);
  if (entries.length === 0) return '';
  entries.sort((a, b) => {
    const ka = encodeRfc3986(a[0]);
    const kb = encodeRfc3986(b[0]);
    if (ka !== kb) return ka.localeCompare(kb);
    return encodeRfc3986(a[1]).localeCompare(encodeRfc3986(b[1]));
  });
  return entries.map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`).join('&');
}

export async function b2PutObject(
  cfg: B2Config,
  key: string,
  body: Uint8Array,
  contentType: string
): Promise<void> {
  const res = await signedB2Fetch(cfg, 'PUT', key, { body, contentType });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Backblaze B2 upload failed (${res.status}): ${detail}`);
  }
}

export async function b2GetObject(cfg: B2Config, key: string): Promise<Response> {
  return signedB2Fetch(cfg, 'GET', key);
}

export async function b2DeleteObject(cfg: B2Config, key: string): Promise<void> {
  const res = await signedB2Fetch(cfg, 'DELETE', key);
  if (!res.ok && res.status !== 404) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Backblaze B2 delete failed (${res.status}): ${detail}`);
  }
}

export async function b2ReadJson<T>(cfg: B2Config, key: string): Promise<T | null> {
  const res = await signedB2Fetch(cfg, 'GET', key);
  if (res.status === 404) return null;
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Backblaze B2 read failed (${res.status}): ${detail}`);
  }
  return (await res.json()) as T;
}

export async function b2WriteJson(cfg: B2Config, key: string, data: unknown): Promise<void> {
  const bytes = TEXT_ENCODER.encode(JSON.stringify(data));
  await b2PutObject(cfg, key, bytes, 'application/json; charset=utf-8');
}

// ============================================================
// Direct-to-B2 Multipart Resumable Uploads (Presigned SigV4)
// ============================================================

export interface B2MultipartPart {
  partNumber: number;
  etag: string;
  size?: number;
}

export const B2_MULTIPART_PART_SIZE = 5 * 1024 * 1024; // 5 MiB (S3/B2 minimum part size except last)
export const B2_MULTIPART_THRESHOLD = 5 * 1024 * 1024; // Use direct multipart for files >= 5 MiB

function extractXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates an AWS SigV4 query-string presigned URL for Backblaze B2 S3-compatible API.
 * The secret applicationKey is NEVER included in the returned URL.
 */
export async function b2PresignUrl(
  cfg: B2Config,
  method: 'GET' | 'PUT' | 'DELETE',
  key: string,
  extraQuery: Record<string, string> = {},
  expiresSeconds = 900,
  now = new Date()
): Promise<string> {
  const safeExpires = Math.max(60, Math.min(3600, Math.floor(expiresSeconds)));
  const cleanKey = key.replace(/^\/+/, '');
  const encodedPath = `/${encodeS3Key(cfg.bucket)}/${encodeS3Key(cleanKey)}`;
  const { amzDate, dateStamp } = formatAmzDate(now);
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const queryParams: Record<string, string> = {
    ...extraQuery,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.keyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(safeExpires),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQuery = encodeCanonicalQuery(queryParams);
  const canonicalRequest = [
    method,
    encodedPath,
    canonicalQuery,
    `host:${cfg.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await deriveSigningKey(cfg.applicationKey, dateStamp, cfg.region);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${cfg.host}${encodedPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function b2CreateMultipartUpload(
  cfg: B2Config,
  key: string,
  contentType: string
): Promise<string> {
  const res = await signedB2Fetch(cfg, 'POST', key, {
    query: { uploads: '' },
    contentType: contentType || 'application/octet-stream',
  });
  const xml = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`Backblaze B2 multipart init failed (${res.status}): ${xml.slice(0, 200)}`);
  }
  const uploadId = extractXmlTag(xml, 'UploadId');
  if (!uploadId) {
    throw new Error('Backblaze B2 did not return an UploadId.');
  }
  return uploadId;
}

export async function b2PresignPartUpload(
  cfg: B2Config,
  key: string,
  uploadId: string,
  partNumber: number,
  expiresSeconds = 900,
  now = new Date()
): Promise<string> {
  const safePart = Math.max(1, Math.min(10000, Math.floor(partNumber)));
  return b2PresignUrl(
    cfg,
    'PUT',
    key,
    { partNumber: String(safePart), uploadId },
    expiresSeconds,
    now
  );
}

export async function b2ListParts(
  cfg: B2Config,
  key: string,
  uploadId: string
): Promise<B2MultipartPart[]> {
  const res = await signedB2Fetch(cfg, 'GET', key, {
    query: { uploadId },
  });
  if (res.status === 404) return [];
  const xml = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`Backblaze B2 list parts failed (${res.status}): ${xml.slice(0, 200)}`);
  }
  const parts: B2MultipartPart[] = [];
  const partBlocks = xml.match(/<Part>[\s\S]*?<\/Part>/gi) || [];
  for (const block of partBlocks) {
    const partNumber = Number(extractXmlTag(block, 'PartNumber'));
    const etag = extractXmlTag(block, 'ETag').replace(/^"|"$/g, '');
    const size = Number(extractXmlTag(block, 'Size') || 0);
    if (Number.isInteger(partNumber) && partNumber >= 1 && etag) {
      parts.push({ partNumber, etag, size });
    }
  }
  return parts.sort((a, b) => a.partNumber - b.partNumber);
}

export async function b2CompleteMultipartUpload(
  cfg: B2Config,
  key: string,
  uploadId: string,
  parts: B2MultipartPart[]
): Promise<void> {
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  const partsXml = sorted
    .map(
      (p) =>
        `<Part><PartNumber>${Math.floor(p.partNumber)}</PartNumber><ETag>"${escapeXml(p.etag.replace(/^"|"$/g, ''))}"</ETag></Part>`
    )
    .join('');
  const bodyXml = `<CompleteMultipartUpload>${partsXml}</CompleteMultipartUpload>`;
  const res = await signedB2Fetch(cfg, 'POST', key, {
    query: { uploadId },
    body: TEXT_ENCODER.encode(bodyXml),
    contentType: 'application/xml',
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 220);
    throw new Error(`Backblaze B2 complete multipart failed (${res.status}): ${detail}`);
  }
}

export async function b2AbortMultipartUpload(
  cfg: B2Config,
  key: string,
  uploadId: string
): Promise<void> {
  const res = await signedB2Fetch(cfg, 'DELETE', key, {
    query: { uploadId },
  });
  if (!res.ok && res.status !== 404) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`Backblaze B2 abort multipart failed (${res.status}): ${detail}`);
  }
}

/**
 * Generates S3-compatible Backblaze B2 bucket CORS rules required for direct
 * browser multipart uploads with presigned URLs.
 */
export function buildB2CorsRules(allowedOrigins: string[]): Array<Record<string, unknown>> {
  const cleanOrigins = Array.from(
    new Set(
      allowedOrigins
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter((o) => /^https?:\/\//.test(o) || o === '*')
    )
  );
  const origins = cleanOrigins.length > 0 ? cleanOrigins : ['https://megh-zhapi.pages.dev', 'http://localhost:3000'];
  return [
    {
      corsRuleName: 'meghjhanpi-direct-multipart-upload',
      allowedOrigins: origins,
      allowedOperations: ['s3_put', 's3_get', 's3_head'],
      allowedHeaders: ['content-type', 'x-amz-*'],
      exposeHeaders: ['ETag', 'x-amz-request-id'],
      maxAgeSeconds: 3600,
    },
  ];
}

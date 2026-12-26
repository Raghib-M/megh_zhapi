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
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  key: string,
  options: {
    body?: Uint8Array;
    contentType?: string;
  } = {}
): Promise<Response> {
  const cleanKey = key.replace(/^\/+/, '');
  const encodedPath = `/${encodeS3Key(cfg.bucket)}/${encodeS3Key(cleanKey)}`;
  const url = `https://${cfg.host}${encodedPath}`;

  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash =
    method === 'PUT' && options.body ? await sha256Hex(options.body) : await sha256Hex('');

  const headerPairs: Array<[string, string]> = [
    ['host', cfg.host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ];
  if (method === 'PUT' && options.contentType) {
    headerPairs.push(['content-type', options.contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v.trim()}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');
  const canonicalRequest = [
    method,
    encodedPath,
    '',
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
  if (method === 'PUT' && options.contentType) {
    headers.set('Content-Type', options.contentType);
  }

  return fetch(url, {
    method,
    headers,
    body: method === 'PUT' && options.body ? (options.body as BodyInit) : undefined,
  });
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

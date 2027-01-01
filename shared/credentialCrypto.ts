/**
 * Pure Web Crypto AES-256-GCM credential encryption & SSRF-safe S3 endpoint validation.
 * Works identically on Cloudflare Pages Functions (Workers runtime) and Node.js 22+.
 * Secrets encrypted with STORAGE_MASTER_KEY are NEVER sent back to the browser.
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();
const ENVELOPE_VERSION = 'v1';
const ENVELOPE_AAD = TEXT_ENCODER.encode('meghjhanpi:storage-credentials:v1');
export const MIN_MASTER_KEY_LENGTH = 16;

export interface EncryptedS3Credentials {
  keyId: string;
  applicationKey: string;
}

export interface EncryptedGoogleOAuthApp {
  clientId: string;
  clientSecret: string;
}

export interface EncryptedGoogleDriveCredentials {
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  email?: string;
  displayName?: string;
  scope?: string;
}

export type MasterKeyStatus = 'ok' | 'missing' | 'too_short';

export function getMasterKeyStatus(rawKey: string | undefined | null): {
  status: MasterKeyStatus;
  configured: boolean;
  messageBn?: string;
} {
  const cleaned = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!cleaned) {
    return {
      status: 'missing',
      configured: false,
      messageBn:
        'Cloudflare-এ STORAGE_MASTER_KEY সিক্রেট এখনো যোগ করা হয়নি। নিচের নির্দেশিকা দেখে যোগ করুন।',
    };
  }
  if (cleaned.length < MIN_MASTER_KEY_LENGTH) {
    return {
      status: 'too_short',
      configured: false,
      messageBn: `STORAGE_MASTER_KEY কমপক্ষে ${MIN_MASTER_KEY_LENGTH} অক্ষরের হতে হবে।`,
    };
  }
  return { status: 'ok', configured: true };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function importMasterKey(rawMasterKey: string): Promise<CryptoKey> {
  const status = getMasterKeyStatus(rawMasterKey);
  if (!status.configured) {
    throw new Error(status.messageBn || 'STORAGE_MASTER_KEY অনুপস্থিত।');
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    TEXT_ENCODER.encode(rawMasterKey.trim()) as BufferSource
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/**
 * Encrypts a JSON-serializable credential object with AES-256-GCM and a fresh 12-byte random IV.
 * Output format: v1.<base64url-iv>.<base64url-ciphertext>
 */
export async function encryptCredentials<T extends object>(
  payload: T,
  rawMasterKey: string
): Promise<string> {
  const key = await importMasterKey(rawMasterKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = TEXT_ENCODER.encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: ENVELOPE_AAD as BufferSource },
    key,
    plaintext as BufferSource
  );
  return `${ENVELOPE_VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`;
}

/**
 * Decrypts a v1.<iv>.<ct> envelope created by encryptCredentials.
 */
export async function decryptCredentials<T = EncryptedS3Credentials>(
  envelope: string,
  rawMasterKey: string
): Promise<T> {
  if (typeof envelope !== 'string') {
    throw new Error('সংরক্ষিত ক্রেডেনশিয়াল ফরম্যাট অবৈধ।');
  }
  const parts = envelope.split('.');
  if (parts.length !== 3 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error('সংরক্ষিত ক্রেডেনশিয়াল ফরম্যাট সমর্থিত নয়।');
  }
  const iv = base64UrlToBytes(parts[1]);
  const ct = base64UrlToBytes(parts[2]);
  if (!iv || iv.byteLength !== 12 || !ct || ct.byteLength < 16) {
    throw new Error('সংরক্ষিত ক্রেডেনশিয়াল অসম্পূর্ণ বা পরিবর্তিত।');
  }
  const key = await importMasterKey(rawMasterKey);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: ENVELOPE_AAD as BufferSource },
      key,
      ct as BufferSource
    );
    return JSON.parse(TEXT_DECODER.decode(plaintext)) as T;
  } catch {
    throw new Error(
      'ক্রেডেনশিয়াল ডিক্রিপ্ট করা যায়নি। STORAGE_MASTER_KEY ঠিক আছে কিনা যাচাই করুন।'
    );
  }
}

export type S3ProviderKind = 'backblaze_b2' | 'cloudflare_r2' | 'mega_s4' | 'custom_s3';

export interface ParsedEndpointResult {
  host: string;
  region: string;
}

const PRIVATE_IPV4_RE =
  /^(?:127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const HOSTNAME_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/**
 * Validates and normalizes an S3-compatible endpoint host while blocking SSRF targets
 * (localhost, private/link-local IPs, IPv6 literals, non-HTTPS URLs, embedded credentials).
 */
export function validateStorageEndpointHost(
  rawEndpoint: string,
  provider: S3ProviderKind,
  explicitRegion?: string
): { ok: true; value: ParsedEndpointResult } | { ok: false; error: string } {
  const trimmed = (rawEndpoint || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'এন্ডপয়েন্ট হোস্ট (Endpoint) লিখুন।' };
  }
  if (/^http:\/\//i.test(trimmed)) {
    return { ok: false, error: 'নিরাপত্তার জন্য শুধুমাত্র HTTPS এন্ডপয়েন্ট ব্যবহার করা যাবে।' };
  }
  if (trimmed.includes('@')) {
    return { ok: false, error: 'এন্ডপয়েন্টে ইউজারনেম বা পাসওয়ার্ড রাখা যাবে না।' };
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return { ok: false, error: 'সঠিক ডোমেইন বা HTTPS এন্ডপয়েন্ট দিন।' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'শুধুমাত্র HTTPS এন্ডপয়েন্ট অনুমোদিত।' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'শুধুমাত্র স্ট্যান্ডার্ড HTTPS (443) পোর্ট অনুমোদিত।' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.includes(':') ||
    host.startsWith('[') ||
    IPV4_LITERAL_RE.test(host) ||
    PRIVATE_IPV4_RE.test(host) ||
    !HOSTNAME_RE.test(host)
  ) {
    return { ok: false, error: 'এটি নিরাপদ পাবলিক HTTPS S3 ডোমেইন নয়।' };
  }

  const cleanExplicitRegion = (explicitRegion || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32);

  let region = cleanExplicitRegion;
  if (!region) {
    if (provider === 'backblaze_b2') {
      const m = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
      region = m ? m[1].toLowerCase() : 'us-east-1';
    } else if (provider === 'cloudflare_r2') {
      region = 'auto';
    } else if (provider === 'mega_s4') {
      const m = host.match(/^s3\.([a-z0-9-]+)\.s4\.mega\.io$/i);
      region = m ? m[1].toLowerCase() : 'g';
    } else {
      const m = host.match(/\.([a-z]{2}-[a-z]+-\d)\./i);
      region = m ? m[1].toLowerCase() : 'us-east-1';
    }
  }

  return { ok: true, value: { host, region } };
}

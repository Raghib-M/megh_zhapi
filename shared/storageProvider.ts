/**
 * Unified storage provider interface and single S3-compatible adapter supporting:
 *   - Backblaze B2 (any number of accounts)
 *   - Cloudflare R2
 *   - MEGA S4
 *   - Custom HTTPS S3-compatible endpoints
 *
 * Uses pure Web Standards (fetch + Web Crypto SigV4) from shared/b2Storage.ts so
 * it runs identically on Cloudflare Pages Functions and Node.js 22+.
 */

import {
  b2AbortMultipartUpload,
  b2CompleteMultipartUpload,
  b2CreateMultipartUpload,
  b2DeleteObject,
  b2GetObject,
  b2HeadObject,
  b2ListObjectsV2,
  b2PutObject,
  b2PutObjectStream,
  b2UploadPartStream,
  type B2Config,
  type B2MultipartPart,
  type S3ListResult,
  type S3ListedObject,
} from './b2Storage';
import type { S3ProviderKind } from './credentialCrypto';

export const PRIMARY_STORAGE_ID = 'acct_primary_b2';

export interface StorageTestResult {
  ok: boolean;
  latencyMs: number;
  messageBn: string;
  steps: {
    write: boolean;
    read: boolean;
    delete: boolean;
  };
  error?: string;
}

export interface StorageUsageResult {
  usedBytes: number;
  objectCount: number;
  truncated: boolean;
}

export interface StorageProvider {
  readonly id: string;
  readonly provider: S3ProviderKind;
  readonly bucket: string;
  readonly endpointHost: string;
  readonly region: string;
  readonly pathPrefix: string;

  /** Performs a real write -> read -> verify -> delete check on a temporary key. */
  test(): Promise<StorageTestResult>;
  /** Lists objects to compute used bytes (capped safely for free-plan subrequest budgets). */
  usage(maxPages?: number): Promise<StorageUsageResult>;
  /** Starts a multipart upload session and returns its uploadId. */
  startUpload(key: string, contentType: string): Promise<{ uploadId: string }>;
  /** Streams a single multipart part using UNSIGNED-PAYLOAD (never buffers in Worker memory). */
  uploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: ReadableStream<Uint8Array> | Uint8Array,
    contentLength?: number
  ): Promise<B2MultipartPart>;
  /** Completes a multipart upload with sorted part ETags. */
  completeUpload(key: string, uploadId: string, parts: B2MultipartPart[]): Promise<void>;
  /** Aborts an incomplete multipart upload cleanly. */
  abortUpload(key: string, uploadId: string): Promise<void>;
  /** Convenience streaming single-PUT for files <= 5 MiB. */
  putObjectStream(
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    contentType: string,
    contentLength?: number
  ): Promise<void>;
  /** Reads an object stream with optional HTTP Range header forwarding. */
  read(key: string, rangeHeader?: string | null): Promise<Response>;
  /** Returns existence and byte size via HEAD. */
  head(key: string): Promise<{ exists: boolean; size: number; contentType?: string; etag?: string }>;
  /** Deletes a single object (404 treated as already deleted). */
  delete(key: string): Promise<void>;
  /** Lists objects under an optional prefix via ListObjectsV2. */
  list(prefix?: string, options?: { continuationToken?: string; maxKeys?: number }): Promise<S3ListResult>;
}

export interface S3ProviderConfig {
  id: string;
  provider: S3ProviderKind;
  keyId: string;
  applicationKey: string;
  bucket: string;
  host: string;
  region: string;
  pathPrefix?: string;
}

function normalizePrefix(prefix?: string): string {
  if (!prefix) return '';
  const cleaned = prefix
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.{2,}/g, '');
  return cleaned ? `${cleaned}/` : '';
}

function applyPrefix(pathPrefix: string, key: string): string {
  const cleanKey = key.replace(/^\/+/, '');
  if (!pathPrefix) return cleanKey;
  if (cleanKey.startsWith(pathPrefix)) return cleanKey;
  return `${pathPrefix}${cleanKey}`;
}

function stripPrefix(pathPrefix: string, fullKey: string): string {
  if (!pathPrefix) return fullKey;
  return fullKey.startsWith(pathPrefix) ? fullKey.slice(pathPrefix.length) : fullKey;
}

function randomTestToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

const TEXT_ENCODER = new TextEncoder();

export function createS3CompatibleProvider(config: S3ProviderConfig): StorageProvider {
  const pathPrefix = normalizePrefix(config.pathPrefix);
  const b2Cfg: B2Config = {
    keyId: config.keyId,
    applicationKey: config.applicationKey,
    bucket: config.bucket,
    host: config.host,
    region: config.region,
  };

  return {
    id: config.id,
    provider: config.provider,
    bucket: config.bucket,
    endpointHost: config.host,
    region: config.region,
    pathPrefix,

    async test(): Promise<StorageTestResult> {
      const started = Date.now();
      const testKey = applyPrefix(
        pathPrefix,
        `_meghjhanpi/healthcheck/${Date.now()}-${randomTestToken()}.txt`
      );
      const expected = `meghjhanpi-healthcheck:${randomTestToken()}`;
      const steps = { write: false, read: false, delete: false };

      try {
        await b2PutObject(b2Cfg, testKey, TEXT_ENCODER.encode(expected), 'text/plain; charset=utf-8');
        steps.write = true;

        const res = await b2GetObject(b2Cfg, testKey);
        if (!res.ok) {
          throw new Error(`Read failed (${res.status})`);
        }
        const got = await res.text();
        if (got !== expected) {
          throw new Error('Read verification mismatch');
        }
        steps.read = true;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        if (steps.write) {
          await b2DeleteObject(b2Cfg, testKey).catch(() => undefined);
        }
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          messageBn: !steps.write
            ? 'লেখার (Write) পরীক্ষা ব্যর্থ হয়েছে। কী, বাকেট নাম বা অনুমতি যাচাই করুন।'
            : 'পড়ার (Read) পরীক্ষা ব্যর্থ হয়েছে। রিড অনুমতি যাচাই করুন।',
          error: errorMsg.slice(0, 260),
        };
      }

      try {
        await b2DeleteObject(b2Cfg, testKey);
        steps.delete = true;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          messageBn: 'মুছে ফেলার (Delete) পরীক্ষা ব্যর্থ হয়েছে। কী-তে deleteFiles অনুমতি দিন।',
          error: errorMsg.slice(0, 260),
        };
      }

      return {
        ok: true,
        latencyMs: Math.max(0, Date.now() - started),
        steps,
        messageBn: 'লিখা, পড়া ও মুছে ফেলার বাস্তব পরীক্ষা সফল — অ্যাকাউন্টটি সংযুক্ত।',
      };
    },

    async usage(maxPages = 5): Promise<StorageUsageResult> {
      const safeMaxPages = Math.max(1, Math.min(20, Math.floor(maxPages)));
      let usedBytes = 0;
      let objectCount = 0;
      let token: string | undefined;
      let truncated = false;

      for (let page = 0; page < safeMaxPages; page++) {
        const res = await b2ListObjectsV2(b2Cfg, {
          prefix: pathPrefix || undefined,
          continuationToken: token,
          maxKeys: 1000,
        });
        for (const obj of res.objects) {
          usedBytes += obj.size;
          objectCount += 1;
        }
        if (res.isTruncated && res.nextContinuationToken) {
          token = res.nextContinuationToken;
          truncated = page === safeMaxPages - 1;
        } else {
          truncated = false;
          break;
        }
      }

      return { usedBytes, objectCount, truncated };
    },

    async startUpload(key: string, contentType: string): Promise<{ uploadId: string }> {
      const uploadId = await b2CreateMultipartUpload(b2Cfg, applyPrefix(pathPrefix, key), contentType);
      return { uploadId };
    },

    async uploadPart(
      key: string,
      uploadId: string,
      partNumber: number,
      body: ReadableStream<Uint8Array> | Uint8Array,
      contentLength?: number
    ): Promise<B2MultipartPart> {
      return b2UploadPartStream(b2Cfg, applyPrefix(pathPrefix, key), uploadId, partNumber, body, contentLength);
    },

    async completeUpload(key: string, uploadId: string, parts: B2MultipartPart[]): Promise<void> {
      await b2CompleteMultipartUpload(b2Cfg, applyPrefix(pathPrefix, key), uploadId, parts);
    },

    async abortUpload(key: string, uploadId: string): Promise<void> {
      await b2AbortMultipartUpload(b2Cfg, applyPrefix(pathPrefix, key), uploadId);
    },

    async putObjectStream(
      key: string,
      body: ReadableStream<Uint8Array> | Uint8Array,
      contentType: string,
      contentLength?: number
    ): Promise<void> {
      await b2PutObjectStream(b2Cfg, applyPrefix(pathPrefix, key), body, contentType, contentLength);
    },

    async read(key: string, rangeHeader?: string | null): Promise<Response> {
      return b2GetObject(b2Cfg, applyPrefix(pathPrefix, key), rangeHeader);
    },

    async head(key: string) {
      return b2HeadObject(b2Cfg, applyPrefix(pathPrefix, key));
    },

    async delete(key: string): Promise<void> {
      await b2DeleteObject(b2Cfg, applyPrefix(pathPrefix, key));
    },

    async list(
      prefix?: string,
      options: { continuationToken?: string; maxKeys?: number } = {}
    ): Promise<S3ListResult> {
      const fullPrefix = prefix ? applyPrefix(pathPrefix, prefix) : pathPrefix || undefined;
      const res = await b2ListObjectsV2(b2Cfg, {
        prefix: fullPrefix,
        continuationToken: options.continuationToken,
        maxKeys: options.maxKeys,
      });
      const objects: S3ListedObject[] = res.objects.map((o) => ({
        ...o,
        key: stripPrefix(pathPrefix, o.key),
      }));
      return { ...res, objects };
    },
  };
}

/**
 * Experimental browser-only wrapper around the unofficial `megajs` library.
 * - Dynamically imports `megajs` only when the user opens/connects MEGA,
 *   keeping the main bundle lightweight.
 * - Credentials stay strictly in JS memory for the current tab ONLY;
 *   they are NEVER sent to Cloudflare Functions, Express, D1, or localStorage.
 */

export interface MegaFileSummary {
  id: string;
  name: string;
  size: number;
  timestamp: number;
  node: unknown;
}

export interface MegaQuotaSummary {
  usedBytes: number;
  totalBytes: number;
}

export interface MegaTestReport {
  ok: boolean;
  latencyMs: number;
  steps: { write: boolean; read: boolean; delete: boolean };
  messageBn: string;
  error?: string;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function mapMegaErrorBn(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('enoent') || lower.includes('invalid') || lower.includes('eargs') || lower.includes('wrong')) {
    return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়, অথবা MEGA অ্যাকাউন্টটি প্রত্যাখ্যান করেছে।';
  }
  if (lower.includes('emfarequired') || lower.includes('2fa') || lower.includes('mfa')) {
    return 'এই MEGA অ্যাকাউন্টে 2FA চালু আছে—৬ সংখ্যার কোড দিয়ে আবার চেষ্টা করুন।';
  }
  if (lower.includes('cors') || lower.includes('failed to fetch') || lower.includes('network')) {
    return 'ব্রাউজার থেকে MEGA API-তে সংযোগ ব্লক হয়েছে (নেটওয়ার্ক/CORS)। নিচের "সেভড লিংক" ব্যবহার করুন।';
  }
  if (lower.includes('eoverquota') || lower.includes('quota')) {
    return 'MEGA অ্যাকাউন্টের ফ্রি স্টোরেজ পূর্ণ হয়ে গেছে।';
  }
  if (lower.includes('etempunavail') || lower.includes('eagain') || lower.includes('rate')) {
    return 'MEGA সাময়িকভাবে অনুরোধ সীমিত করেছে। কিছুক্ষণ পর চেষ্টা করুন।';
  }
  return msg ? `MEGA ত্রুটি: ${msg.slice(0, 160)}` : 'MEGA সংযোগ ব্যর্থ হয়েছে।';
}

export interface MegaLiveClient {
  email: string;
  getQuota(): Promise<MegaQuotaSummary>;
  listFiles(): Promise<MegaFileSummary[]>;
  uploadFile(file: File, onProgress?: (percent: number) => void): Promise<MegaFileSummary>;
  downloadFile(file: MegaFileSummary): Promise<Blob>;
  deleteFile(file: MegaFileSummary): Promise<void>;
  testRoundTrip(): Promise<MegaTestReport>;
  close(): Promise<void>;
}

const TEXT_ENCODER = new TextEncoder();

export async function connectMegaBrowserClient(params: {
  email: string;
  password: string;
  secondFactorCode?: string;
}): Promise<MegaLiveClient> {
  const email = params.email.trim();
  const password = params.password;
  if (!email || !password) {
    throw new Error('MEGA ইমেইল এবং পাসওয়ার্ড দুটিই দিন।');
  }

  const mega = await import('megajs');
  const storage = new mega.Storage({
    email,
    password,
    ...(params.secondFactorCode?.trim() ? { secondFactorCode: params.secondFactorCode.trim() } : {}),
    keepalive: false,
  });

  await storage.ready;

  const mapNode = (n: {
    nodeId?: string;
    name?: string | null;
    size?: number;
    timestamp?: number;
  }): MegaFileSummary => ({
    id: n.nodeId || `${n.name || 'file'}-${n.timestamp || 0}`,
    name: n.name || 'untitled',
    size: Math.max(0, Number(n.size || 0)),
    timestamp: Math.max(0, Number(n.timestamp || 0)),
    node: n,
  });

  return {
    email,

    async getQuota(): Promise<MegaQuotaSummary> {
      const info = await storage.getAccountInfo();
      return {
        usedBytes: Math.max(0, Number(info.spaceUsed || 0)),
        totalBytes: Math.max(0, Number(info.spaceTotal || 0)),
      };
    },

    async listFiles(): Promise<MegaFileSummary[]> {
      await storage.reload(true).catch(() => undefined);
      const children = storage.root?.children || [];
      return children
        .filter((c) => !c.directory && c.name)
        .map(mapNode)
        .sort((a, b) => b.timestamp - a.timestamp);
    },

    async uploadFile(file: File, onProgress?: (percent: number) => void): Promise<MegaFileSummary> {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const uploader = storage.upload(
        { name: file.name, size: buffer.byteLength, allowUploadBuffering: true },
        buffer
      );
      if (onProgress) {
        uploader.on('progress', (p) => {
          const pct = p.bytesTotal > 0 ? Math.min(99, Math.round((p.bytesLoaded / p.bytesTotal) * 100)) : 100;
          onProgress(pct);
        });
      }
      const node = await uploader.complete;
      onProgress?.(100);
      return mapNode(node);
    },

    async downloadFile(file: MegaFileSummary): Promise<Blob> {
      const node = file.node as { downloadBuffer: (opts?: { maxConnections?: number }) => Promise<Uint8Array> };
      const bytes = await node.downloadBuffer({ maxConnections: 1 });
      return new Blob([bytes as BlobPart]);
    },

    async deleteFile(file: MegaFileSummary): Promise<void> {
      const node = file.node as { delete: (permanent?: boolean) => Promise<void> };
      await node.delete(true);
    },

    async testRoundTrip(): Promise<MegaTestReport> {
      const started = Date.now();
      const steps = { write: false, read: false, delete: false };
      const expectedText = `meghjhanpi-mega-test:${Date.now()}`;
      const expectedBytes = TEXT_ENCODER.encode(expectedText);
      let uploadedNode: {
        downloadBuffer: (opts?: { maxConnections?: number }) => Promise<Uint8Array>;
        delete: (permanent?: boolean) => Promise<void>;
      } | null = null;

      try {
        const up = storage.upload(
          {
            name: `.meghjhanpi-test-${Date.now()}.txt`,
            size: expectedBytes.byteLength,
            allowUploadBuffering: true,
          },
          expectedBytes
        );
        const completed = await up.complete;
        uploadedNode = completed;
        steps.write = true;

        const downloaded = await completed.downloadBuffer({ maxConnections: 1 });
        if (!bytesEqual(new Uint8Array(downloaded), expectedBytes)) {
          throw new Error('Downloaded content mismatch');
        }
        steps.read = true;
      } catch (err) {
        if (uploadedNode) {
          await uploadedNode.delete(true).catch(() => undefined);
        }
        const message = mapMegaErrorBn(err);
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          messageBn: message,
          error: err instanceof Error ? err.message : String(err),
        };
      }

      try {
        await uploadedNode.delete(true);
        steps.delete = true;
      } catch (err) {
        return {
          ok: false,
          latencyMs: Math.max(0, Date.now() - started),
          steps,
          messageBn: 'MEGA টেস্ট ফাইল মুছে ফেলা যায়নি।',
          error: err instanceof Error ? err.message : String(err),
        };
      }

      return {
        ok: true,
        latencyMs: Math.max(0, Date.now() - started),
        steps,
        messageBn: 'MEGA-তে লেখা, পড়া ও মুছে ফেলার বাস্তব পরীক্ষা সফল হয়েছে (পরীক্ষামূলক)।',
      };
    },

    async close(): Promise<void> {
      await storage.close().catch(() => undefined);
    },
  };
}

import { extractExifCaptureDate } from './exifReader';

export const THUMB_MAX_EDGE = 400;
export const THUMB_DATA_URL_MAX_LEN = 120_000;
export const THUMB_DATA_URL_RE = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export interface GeneratedMediaMeta {
  thumbDataUrl?: string;
  dominantColor?: string;
  width?: number;
  height?: number;
  capturedAt?: string;
}

export function isValidThumbnailDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= THUMB_DATA_URL_MAX_LEN &&
    THUMB_DATA_URL_RE.test(value)
  );
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Samples a downscaled canvas (16×16) and returns a softly saturated dominant hex color
 * suitable for darkroom Viewer tinting.
 */
export function extractDominantColorFromCanvas(source: CanvasImageSource, sw: number, sh: number): string {
  try {
    const sample = document.createElement('canvas');
    sample.width = 16;
    sample.height = 16;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '#1a243a';
    ctx.drawImage(source, 0, 0, sw, sh, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 120) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      // Slightly favor colorful pixels over pure gray/black/white
      const w = 0.25 + sat * 1.75;
      rSum += r * w;
      gSum += g * w;
      bSum += b * w;
      weightSum += w;
    }
    if (weightSum === 0) return '#1a243a';
    return rgbToHex(rSum / weightSum, gSum / weightSum, bSum / weightSum);
  } catch {
    return '#1a243a';
  }
}

export function extractDominantColorFromImage(img: HTMLImageElement): string {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return '#1a243a';
  return extractDominantColorFromCanvas(img, sw, sh);
}

function encodeCanvasThumbnail(canvas: HTMLCanvasElement): string | undefined {
  try {
    let url = canvas.toDataURL('image/webp', 0.74);
    if (!isValidThumbnailDataUrl(url)) {
      url = canvas.toDataURL('image/jpeg', 0.72);
    }
    if (!isValidThumbnailDataUrl(url)) {
      url = canvas.toDataURL('image/jpeg', 0.52);
    }
    return isValidThumbnailDataUrl(url) ? url : undefined;
  } catch {
    return undefined;
  }
}

function fitDimensions(srcW: number, srcH: number, maxEdge = THUMB_MAX_EDGE): { w: number; h: number } {
  if (srcW <= 0 || srcH <= 0) return { w: 1, h: 1 };
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  return {
    w: Math.max(1, Math.round(srcW * scale)),
    h: Math.max(1, Math.round(srcH * scale)),
  };
}

async function generateImageMeta(blob: Blob): Promise<GeneratedMediaMeta> {
  const meta: GeneratedMediaMeta = {};

  // Read EXIF capture date from JPEG first 128 KB
  const lowerType = (blob.type || '').toLowerCase();
  if (!lowerType || lowerType.includes('jpeg') || lowerType.includes('jpg')) {
    try {
      const buf = await blob.slice(0, 128 * 1024).arrayBuffer();
      const captured = extractExifCaptureDate(buf);
      if (captured) meta.capturedAt = captured.toISOString();
    } catch {
      // non-fatal
    }
  }

  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = objUrl;
    });
    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    if (srcW > 0 && srcH > 0) {
      meta.width = srcW;
      meta.height = srcH;
      const { w, h } = fitDimensions(srcW, srcH);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        meta.thumbDataUrl = encodeCanvasThumbnail(canvas);
        meta.dominantColor = extractDominantColorFromCanvas(canvas, w, h);
      }
    }
  } catch {
    // non-fatal
  } finally {
    URL.revokeObjectURL(objUrl);
  }
  return meta;
}

async function generateVideoMeta(blob: Blob): Promise<GeneratedMediaMeta> {
  const meta: GeneratedMediaMeta = {};
  const objUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('video timeout')), 6000);
      video.onloadeddata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('video error'));
      };
      video.src = objUrl;
    });

    if (Number.isFinite(video.duration) && video.duration > 0.4) {
      const target = Math.min(1.2, Math.max(0.15, video.duration * 0.1));
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = target;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    if (srcW > 0 && srcH > 0) {
      meta.width = srcW;
      meta.height = srcH;
      const { w, h } = fitDimensions(srcW, srcH);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
        meta.thumbDataUrl = encodeCanvasThumbnail(canvas);
        meta.dominantColor = extractDominantColorFromCanvas(canvas, w, h);
      }
    }
  } catch {
    // non-fatal
  } finally {
    video.src = '';
    URL.revokeObjectURL(objUrl);
  }
  return meta;
}

let pdfWorkerConfigured = false;

async function generatePdfMeta(blob: Blob): Promise<GeneratedMediaMeta> {
  const meta: GeneratedMediaMeta = {};
  try {
    const pdfjs = await import('pdfjs-dist');
    if (!pdfWorkerConfigured) {
      try {
        const workerModule = await import('pdfjs-dist/build/pdf.worker.mjs?url');
        pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      } catch {
        // fallback: pdfjs main-thread fake worker
      }
      pdfWorkerConfigured = true;
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data: bytes, disableFontFace: true });
    const doc = await loadingTask.promise;
    const page = await doc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, THUMB_MAX_EDGE / Math.max(vp1.width, vp1.height));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      meta.thumbDataUrl = encodeCanvasThumbnail(canvas);
      meta.dominantColor = extractDominantColorFromCanvas(canvas, canvas.width, canvas.height);
      meta.width = Math.round(vp1.width);
      meta.height = Math.round(vp1.height);
    }
    await loadingTask.destroy().catch(() => {});
  } catch {
    // non-fatal — PDF icon fallback stays clean
  }
  return meta;
}

export async function generateMediaMetadata(
  blob: Blob,
  opts: { category: string; extension: string; mimeType?: string }
): Promise<GeneratedMediaMeta> {
  const ext = (opts.extension || '').toLowerCase();
  const mime = (opts.mimeType || blob.type || '').toLowerCase();
  if (ext === 'svg' || mime.includes('svg') || mime.includes('html')) {
    return {};
  }
  if (opts.category === 'image') {
    return generateImageMeta(blob);
  }
  if (opts.category === 'video') {
    return generateVideoMeta(blob);
  }
  if (ext === 'pdf' || mime === 'application/pdf') {
    return generatePdfMeta(blob);
  }
  return {};
}

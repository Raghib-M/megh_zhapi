import type { FileItem } from '../types/cloud';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface NamedColorToken {
  id: string;
  labelBn: string;
  hex: string;
  rgb: RgbColor;
  keywords: string[];
}

export const SEARCH_COLOR_PALETTE: NamedColorToken[] = [
  { id: 'red', labelBn: 'লাল', hex: '#D64545', rgb: { r: 214, g: 69, b: 69 }, keywords: ['লাল', 'laal', 'lal', 'red', 'crimson', 'সিঁদুর'] },
  { id: 'orange', labelBn: 'কমলা', hex: '#F0803C', rgb: { r: 240, g: 128, b: 60 }, keywords: ['কমলা', 'komola', 'orange', 'shiuli', 'শিউলি'] },
  { id: 'yellow', labelBn: 'হলুদ', hex: '#E0B84D', rgb: { r: 224, g: 184, b: 77 }, keywords: ['হলুদ', 'holud', 'yellow', 'gold', 'সোনালি', 'সোনালী', 'পিতল', 'amber'] },
  { id: 'green', labelBn: 'সবুজ', hex: '#3FA36C', rgb: { r: 63, g: 163, b: 108 }, keywords: ['সবুজ', 'sobuj', 'shobuj', 'green', 'emerald', 'পাতা'] },
  { id: 'teal', labelBn: 'বৃষ্টি নীল', hex: '#5FC9BC', rgb: { r: 95, g: 201, b: 188 }, keywords: ['টিল', 'আকাশি', 'বৃষ্টি', 'teal', 'cyan', 'turquoise', 'aqua'] },
  { id: 'blue', labelBn: 'নীল', hex: '#4F6FE0', rgb: { r: 79, g: 111, b: 224 }, keywords: ['নীল', 'nil', 'neel', 'blue', 'indigo', 'নিল'] },
  { id: 'purple', labelBn: 'বেগুনি', hex: '#8F62C9', rgb: { r: 143, g: 98, b: 201 }, keywords: ['বেগুনি', 'beguni', 'purple', 'violet'] },
  { id: 'pink', labelBn: 'গোলাপি', hex: '#E075A8', rgb: { r: 224, g: 117, b: 168 }, keywords: ['গোলাপি', 'golapi', 'pink', 'rose', 'পদ্ম'] },
  { id: 'white', labelBn: 'সাদা', hex: '#F6F1E7', rgb: { r: 246, g: 241, b: 231 }, keywords: ['সাদা', 'sada', 'shada', 'white', 'কাশফুল'] },
  { id: 'dark', labelBn: 'কালো', hex: '#1B2235', rgb: { r: 27, g: 34, b: 53 }, keywords: ['কালো', 'kalo', 'black', 'dark', 'রাত'] },
];

export const SEARCH_TEXT_INDEX_KEY = 'meghjhanpi:text-index:v1';

export function parseHexRgb(hex: string | undefined | null): RgbColor | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

/**
 * Perceptually weighted Euclidean distance between two RGB colors (0 = identical, ~765 = max).
 */
export function colorDistance(a: RgbColor, b: RgbColor): number {
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  const weightR = 2 + rMean / 256;
  const weightG = 4;
  const weightB = 2 + (255 - rMean) / 256;
  return Math.sqrt(weightR * dr * dr + weightG * dg * dg + weightB * db * db);
}

export function matchNamedColorFromQuery(query: string): NamedColorToken | null {
  const lower = query.toLowerCase();
  for (const token of SEARCH_COLOR_PALETTE) {
    for (const kw of token.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isAscii = /^[a-z0-9]+$/i.test(kw);
      const pattern = isAscii ? new RegExp(`\\b${escaped}\\b`, 'i') : new RegExp(escaped, 'i');
      if (pattern.test(lower)) return token;
    }
  }
  return null;
}

export function isColorCloseToHex(
  fileHex: string | undefined,
  targetHex: string,
  maxDistance = 235
): boolean {
  const a = parseHexRgb(fileHex);
  const b = parseHexRgb(targetHex);
  if (!a || !b) return false;
  return colorDistance(a, b) <= maxDistance;
}

export interface SimilarPhotoMatch {
  file: FileItem;
  score: number; // 0..100 higher is more similar
  reasonBn: string;
}

/**
 * Finds visually similar images based on dominant color distance, aspect ratio, and date proximity.
 */
export function findSimilarPhotos(
  target: FileItem,
  candidates: FileItem[],
  limit = 6
): SimilarPhotoMatch[] {
  const targetRgb = parseHexRgb(target.dominantColor);
  const targetRatio = target.width && target.height ? target.width / target.height : null;
  const targetTime = (target.capturedAt || target.createdAt).getTime();

  const matches: SimilarPhotoMatch[] = [];

  for (const cand of candidates) {
    if (cand.id === target.id || cand.trashed || cand.category !== 'image') continue;

    let colorScore = 0;
    let hasColor = false;
    const candRgb = parseHexRgb(cand.dominantColor);
    if (targetRgb && candRgb) {
      hasColor = true;
      const dist = colorDistance(targetRgb, candRgb);
      colorScore = Math.max(0, 1 - dist / 420);
    }

    let ratioScore = 0.5;
    if (targetRatio && cand.width && cand.height) {
      const candRatio = cand.width / cand.height;
      ratioScore = Math.max(0, 1 - Math.abs(targetRatio - candRatio) / 1.4);
    }

    const candTime = (cand.capturedAt || cand.createdAt).getTime();
    const diffDays = Math.abs(targetTime - candTime) / (24 * 60 * 60 * 1000);
    const timeScore = Math.max(0, 1 - diffDays / 30);

    const score = hasColor
      ? Math.round((colorScore * 0.62 + ratioScore * 0.22 + timeScore * 0.16) * 100)
      : Math.round((ratioScore * 0.55 + timeScore * 0.45) * 100);

    if (score >= 42) {
      const reasons: string[] = [];
      if (hasColor && colorScore >= 0.65) reasons.push('একই রঙের আবহ');
      if (ratioScore >= 0.8) reasons.push('একই অনুপাত');
      if (diffDays <= 7) reasons.push('কাছাকাছি সময়ে তোলা');
      matches.push({
        file: cand,
        score,
        reasonBn: reasons.join(' · ') || 'ছবির গঠনে মিল',
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Local persistent text index for extracted PDF and OCR text snippets (privacy-first, browser-only).
 */
export function loadLocalTextIndex(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SEARCH_TEXT_INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveLocalTextIndexEntry(fileId: string, extractedText: string): void {
  if (typeof window === 'undefined' || !fileId) return;
  const trimmed = extractedText.replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!trimmed) return;
  try {
    const index = loadLocalTextIndex();
    index[fileId] = trimmed;
    window.localStorage.setItem(SEARCH_TEXT_INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Extracts text from up to maxPages of a PDF Blob lazily in the browser using pdfjs-dist.
 */
export async function extractPdfTextSnippet(blob: Blob, maxPages = 4): Promise<string> {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pdfjs = await import('pdfjs-dist');
    const loadingTask = pdfjs.getDocument({ data: bytes, disableFontFace: true });
    const doc = await loadingTask.promise;
    const pagesToRead = Math.min(maxPages, doc.numPages);
    const parts: string[] = [];

    for (let i = 1; i <= pagesToRead; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const line = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      if (line) parts.push(line);
    }

    await loadingTask.destroy();
    return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
  } catch {
    return '';
  }
}

/**
 * Extracts Bangla + English text from an image Blob lazily using tesseract.js.
 * Only loaded on demand so the main bundle stays under the performance budget.
 */
export async function extractImageOcrText(
  blob: Blob,
  lang = 'ben+eng',
  onProgress?: (progress: number) => void
): Promise<string> {
  interface OcrWorker {
    recognize: (input: Blob) => Promise<{ data?: { text?: string } }>;
    terminate: () => Promise<unknown>;
  }
  let worker: OcrWorker | null = null;
  try {
    const tesseract = await import('tesseract.js');
    const created = await tesseract.createWorker(lang, undefined, {
      logger: (msg: { status?: string; progress?: number }) => {
        if (msg?.status === 'recognizing text' && typeof msg.progress === 'number') {
          onProgress?.(Math.round(msg.progress * 100));
        }
      },
    });
    worker = created as unknown as OcrWorker;
    const res = await worker.recognize(blob);
    const raw = typeof res?.data?.text === 'string' ? res.data.text : '';
    return raw.replace(/\s+/g, ' ').trim().slice(0, 8000);
  } catch {
    return '';
  } finally {
    if (worker) {
      await worker.terminate().catch(() => undefined);
    }
  }
}


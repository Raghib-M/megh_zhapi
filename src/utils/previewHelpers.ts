/**
 * Pure utilities for the unique FilePreviewModal reader/image studio
 * and aesthetic FileManager smart lenses & insights.
 */

import type { FileItem } from '../types/cloud';

export type ImageFilterId = 'original' | 'monsoon' | 'paper' | 'mono' | 'vivid';

export interface ImageFilterPreset {
  id: ImageFilterId;
  labelBn: string;
  cssFilter: string;
}

export const IMAGE_FILTER_PRESETS: ImageFilterPreset[] = [
  { id: 'original', labelBn: 'মূল', cssFilter: 'none' },
  {
    id: 'monsoon',
    labelBn: 'বর্ষা',
    cssFilter: 'contrast(1.06) saturate(0.84) hue-rotate(-10deg) brightness(0.96)',
  },
  {
    id: 'paper',
    labelBn: 'কাগজ',
    cssFilter: 'sepia(0.32) contrast(0.98) brightness(1.03) saturate(0.88)',
  },
  {
    id: 'mono',
    labelBn: 'সাদা-কালো',
    cssFilter: 'grayscale(1) contrast(1.16) brightness(0.98)',
  },
  {
    id: 'vivid',
    labelBn: 'উজ্জ্বল',
    cssFilter: 'saturate(1.32) contrast(1.08) brightness(1.02)',
  },
];

export function getImageFilterCss(id: ImageFilterId): string {
  return IMAGE_FILTER_PRESETS.find((p) => p.id === id)?.cssFilter || 'none';
}

export interface TextDocumentStats {
  words: number;
  chars: number;
  lines: number;
  readMinutes: number;
}

export function computeTextStats(raw: string): TextDocumentStats {
  const normalized = raw.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  if (!trimmed) {
    return { words: 0, chars: 0, lines: 0, readMinutes: 0 };
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const chars = Array.from(normalized).length;
  const lines = normalized.split('\n').length;
  const readMinutes = Math.max(1, Math.ceil(words / 180));
  return { words, chars, lines, readMinutes };
}

export type ReaderBlock =
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'code'; text: string }
  | { type: 'hr' }
  | { type: 'p'; text: string };

/**
 * Safe, zero-HTML markdown-lite block parser for the editorial preview reader.
 */
export function parseReadableBlocks(raw: string): ReaderBlock[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReaderBlock[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let listBuf: string[] = [];
  let paraBuf: string[] = [];

  const flushPara = () => {
    if (paraBuf.length > 0) {
      blocks.push({ type: 'p', text: paraBuf.join(' ').trim() });
      paraBuf = [];
    }
  };
  const flushList = () => {
    if (listBuf.length > 0) {
      blocks.push({ type: 'list', items: listBuf });
      listBuf = [];
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushPara();
      flushList();
      if (inCode) {
        blocks.push({ type: 'code', text: codeBuf.join('\n') });
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushPara();
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }

    if (trimmed.startsWith('### ')) {
      flushPara();
      flushList();
      blocks.push({ type: 'h3', text: trimmed.slice(4).trim() });
      continue;
    }
    if (trimmed.startsWith('## ')) {
      flushPara();
      flushList();
      blocks.push({ type: 'h2', text: trimmed.slice(3).trim() });
      continue;
    }
    if (trimmed.startsWith('# ')) {
      flushPara();
      flushList();
      blocks.push({ type: 'h1', text: trimmed.slice(2).trim() });
      continue;
    }
    if (trimmed.startsWith('> ')) {
      flushPara();
      flushList();
      blocks.push({ type: 'quote', text: trimmed.slice(2).trim() });
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      flushPara();
      listBuf.push(trimmed.replace(/^[-*•]\s+/, '').trim());
      continue;
    }

    flushList();
    paraBuf.push(trimmed);
  }

  if (inCode && codeBuf.length > 0) {
    blocks.push({ type: 'code', text: codeBuf.join('\n') });
  }
  flushPara();
  flushList();
  return blocks;
}

export interface TagSummary {
  tag: string;
  count: number;
}

export function extractTopTags(files: FileItem[], limit = 10): TagSummary[] {
  const counts = new Map<string, number>();
  for (const file of files) {
    if (file.trashed) continue;
    for (const rawTag of file.tags || []) {
      const tag = rawTag.trim();
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag, 'bn')))
    .slice(0, limit);
}

export type SmartLensId = 'all' | 'starred' | 'recent7' | 'large' | 'tagged';

export function matchesSmartLens(file: FileItem, lens: SmartLensId, nowMs = Date.now()): boolean {
  if (lens === 'all') return true;
  if (lens === 'starred') return file.starred;
  if (lens === 'recent7') return nowMs - file.createdAt.getTime() <= 7 * 24 * 60 * 60 * 1000;
  if (lens === 'large') return file.size >= 5 * 1024 * 1024;
  if (lens === 'tagged') return (file.tags || []).length > 0;
  return true;
}

export interface VaultInsights {
  starredCount: number;
  taggedCount: number;
  uncategorizedCount: number;
  imageCount: number;
  largestFile: FileItem | null;
}

export function computeVaultInsights(files: FileItem[]): VaultInsights {
  const active = files.filter((f) => !f.trashed);
  let starredCount = 0;
  let taggedCount = 0;
  let uncategorizedCount = 0;
  let imageCount = 0;
  let largestFile: FileItem | null = null;

  for (const file of active) {
    if (file.starred) starredCount += 1;
    if ((file.tags || []).length > 0) taggedCount += 1;
    if (!file.folderId) uncategorizedCount += 1;
    if (file.category === 'image') imageCount += 1;
    if (!largestFile || file.size > largestFile.size) largestFile = file;
  }

  return { starredCount, taggedCount, uncategorizedCount, imageCount, largestFile };
}

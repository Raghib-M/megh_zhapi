import type { FileItem } from '../types/cloud';
import { getBengaliSeason } from './skyTheme';
import { formatNumberBn } from './formatBn';

export interface SmartAlbum {
  id: string;
  titleBn: string;
  subtitleBn: string;
  files: FileItem[];
  totalBytes: number;
  accentHex: string;
}

export interface SuggestedMetadata {
  suggestedTitle: string;
  suggestedTags: string[];
  reasonBn: string;
}

export interface TimeCapsule {
  id: string;
  title: string;
  letter: string;
  fileIds: string[];
  unlockDateIso: string; // YYYY-MM-DD
  createdAtIso: string;
  openedAtIso?: string;
}

export interface PdfBookmark {
  fileId: string;
  pageNumber: number;
  noteBn: string;
  createdAtIso: string;
}

export interface PostcardShare {
  id: string;
  title: string;
  messageBn: string;
  fileName: string;
  accentHex: string;
  createdAtIso: string;
  expiresAtIso: string;
  revoked: boolean;
  shareCode: string;
}

export const TIME_CAPSULES_STORAGE_KEY = 'meghjhanpi:time-capsules:v1';
export const PDF_BOOKMARKS_STORAGE_KEY = 'meghjhanpi:pdf-bookmarks:v1';
export const POSTCARDS_STORAGE_KEY = 'meghjhanpi:postcards:v1';

export function buildSmartAlbums(files: FileItem[], now: Date = new Date()): SmartAlbum[] {
  const active = files.filter((f) => !f.trashed);
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const definitions: Array<{
    id: string;
    titleBn: string;
    subtitleBn: string;
    accentHex: string;
    match: (f: FileItem) => boolean;
  }> = [
    {
      id: 'starred',
      titleBn: 'তারকাচিহ্নিত রত্ন',
      subtitleBn: 'আপনার প্রিয় সব স্মৃতি একসাথে',
      accentHex: '#C9A45C',
      match: (f) => f.starred,
    },
    {
      id: 'barsha',
      titleBn: 'বর্ষার স্মৃতি',
      subtitleBn: 'আষাঢ় ও শ্রাবণে তোলা ছবি ও ভিডিও',
      accentHex: '#5FC9BC',
      match: (f) =>
        (f.category === 'image' || f.category === 'video') &&
        getBengaliSeason(f.capturedAt || f.createdAt).id === 'barsha',
    },
    {
      id: 'recent-photos',
      titleBn: 'সাম্প্রতিক ছবি',
      subtitleBn: 'গত ৩০ দিনের মধ্যে তোলা বা রাখা ছবি',
      accentHex: '#8C9EFF',
      match: (f) =>
        f.category === 'image' && now.getTime() - (f.capturedAt || f.createdAt).getTime() <= thirtyDaysMs,
    },
    {
      id: 'music-room',
      titleBn: 'গানের ও ভয়েসের ঘর',
      subtitleBn: 'অডিও, গান ও রেকর্ড করা ভয়েস মেমো',
      accentHex: '#F0803C',
      match: (f) => f.category === 'audio',
    },
    {
      id: 'reading-room',
      titleBn: 'পড়ার ঘর',
      subtitleBn: 'PDF বই, চিঠি ও গুরুত্বপূর্ণ নথি',
      accentHex: '#E0B84D',
      match: (f) => f.category === 'document',
    },
    {
      id: 'big-videos',
      titleBn: 'বড় ভিডিও সংগ্রহ',
      subtitleBn: '১০ এমবির বড় স্মরণীয় ভিডিও',
      accentHex: '#7FA6FF',
      match: (f) => f.category === 'video' && f.size >= 10 * 1024 * 1024,
    },
  ];

  return definitions
    .map((def) => {
      const matched = active.filter(def.match);
      return {
        id: def.id,
        titleBn: def.titleBn,
        subtitleBn: def.subtitleBn,
        files: matched,
        totalBytes: matched.reduce((sum, item) => sum + item.size, 0),
        accentHex: def.accentHex,
      };
    })
    .filter((album) => album.files.length > 0);
}

/**
 * Generates a calm, human-friendly Bengali title & tag suggestion from file metadata.
 * Pure, deterministic, works offline without requiring an API key.
 */
export function suggestTitleAndTags(file: FileItem): SuggestedMetadata {
  const refDate = file.capturedAt || file.createdAt;
  const season = getBengaliSeason(refDate);
  const rawBase = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const isGenericCameraName = /^(IMG|DSC|DCIM|PXL|VID|Screenshot|WhatsApp|scan)[\s_\-0-9]*$/i.test(rawBase);

  const categoryWordBn: Record<FileItem['category'], string> = {
    image: 'ছবি',
    video: 'ভিডিও',
    audio: 'অডিও স্মৃতি',
    document: 'নথি',
    archive: 'সংগ্রহ',
    other: 'ফাইল',
  };

  const monthNamesBn = [
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
  ];
  const dayBn = formatNumberBn(refDate.getDate());
  const monthBn = monthNamesBn[refDate.getMonth()] || '';

  const suggestedTitle = isGenericCameraName
    ? `${season.nameBn} ${categoryWordBn[file.category]} · ${dayBn} ${monthBn}`
    : `${rawBase}`;

  const tagSet = new Set<string>(file.tags || []);
  tagSet.add(season.nameBn);
  tagSet.add(categoryWordBn[file.category]);
  if (file.size >= 10 * 1024 * 1024) tagSet.add('বড় ফাইল');
  if (file.extension.toLowerCase() === 'pdf') tagSet.add('পড়ার নথি');
  if (file.starred) tagSet.add('প্রিয়');

  return {
    suggestedTitle,
    suggestedTags: Array.from(tagSet).slice(0, 5),
    reasonBn: isGenericCameraName
      ? `ক্যামেরার সাধারণ নাম থেকে ${season.nameBn} ঋতু ও তারিখ অনুযায়ী সুন্দর শিরোনাম প্রস্তাব করা হয়েছে।`
      : `ফাইলের ধরন ও ${season.nameBn} ঋতু দেখে ট্যাগ প্রস্তাব করা হয়েছে।`,
  };
}

export function isCapsuleUnlocked(capsule: TimeCapsule, now: Date = new Date()): boolean {
  const unlockMs = new Date(`${capsule.unlockDateIso}T00:00:00`).getTime();
  if (!Number.isFinite(unlockMs)) return false;
  return now.getTime() >= unlockMs;
}

export function getCapsuleDaysRemaining(capsule: TimeCapsule, now: Date = new Date()): number {
  const unlockMs = new Date(`${capsule.unlockDateIso}T00:00:00`).getTime();
  if (!Number.isFinite(unlockMs)) return 0;
  const diffDays = Math.ceil((unlockMs - now.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

export function togglePdfBookmark(
  bookmarks: PdfBookmark[],
  fileId: string,
  pageNumber: number,
  noteBn = ''
): PdfBookmark[] {
  const safePage = Math.max(1, Math.round(pageNumber));
  const exists = bookmarks.some((b) => b.fileId === fileId && b.pageNumber === safePage);
  if (exists) {
    return bookmarks.filter((b) => !(b.fileId === fileId && b.pageNumber === safePage));
  }
  return [
    ...bookmarks,
    {
      fileId,
      pageNumber: safePage,
      noteBn: noteBn.trim() || `পৃষ্ঠা ${formatNumberBn(safePage)}`,
      createdAtIso: new Date().toISOString(),
    },
  ].sort((a, b) => a.pageNumber - b.pageNumber);
}

export function createPostcardShare(input: {
  title: string;
  messageBn: string;
  fileName: string;
  accentHex?: string;
  expiryDays: 1 | 7 | 30;
  now?: Date;
}): PostcardShare {
  const created = input.now || new Date();
  const expires = new Date(created.getTime() + input.expiryDays * 24 * 60 * 60 * 1000);
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  return {
    id: `pc-${created.getTime()}-${code}`,
    title: input.title.trim() || input.fileName,
    messageBn: input.messageBn.trim() || 'মেঘঝাঁপি থেকে পাঠানো এক টুকরো স্মৃতি।',
    fileName: input.fileName,
    accentHex: input.accentHex || '#5FC9BC',
    createdAtIso: created.toISOString(),
    expiresAtIso: expires.toISOString(),
    revoked: false,
    shareCode: `MJ-${code}`,
  };
}

export function isPostcardActive(card: PostcardShare, now: Date = new Date()): boolean {
  if (card.revoked) return false;
  return new Date(card.expiresAtIso).getTime() > now.getTime();
}

export function revokePostcardById(cards: PostcardShare[], id: string): PostcardShare[] {
  return cards.map((card) => (card.id === id ? { ...card, revoked: true } : card));
}

export interface MemoryFilmFrame {
  file: FileItem;
  captionBn: string;
  seasonBn: string;
  accentHex: string;
}

export function buildMemoryFilmFrames(files: FileItem[], limit = 6): MemoryFilmFrame[] {
  return files
    .filter((f) => !f.trashed && f.category === 'image')
    .sort((a, b) => (b.capturedAt || b.createdAt).getTime() - (a.capturedAt || a.createdAt).getTime())
    .slice(0, limit)
    .map((file) => {
      const season = getBengaliSeason(file.capturedAt || file.createdAt);
      return {
        file,
        captionBn: file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
        seasonBn: season.nameBn,
        accentHex: file.dominantColor || '#5FC9BC',
      };
    });
}

export function exportPostcardToPng(card: PostcardShare): void {
  if (typeof document === 'undefined') return;
  const w = 1200;
  const h = 760;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep Midnight Jamdani paper background
  ctx.fillStyle = '#0B1026';
  ctx.fillRect(0, 0, w, h);

  // Brass inner frame
  ctx.strokeStyle = '#C9A45C';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, w - 84, h - 84);

  // Kantha running stitch inner border
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(201, 164, 92, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 64, w - 128, h - 128);
  ctx.restore();

  // Left color memory plate
  ctx.fillStyle = card.accentHex || '#5FC9BC';
  ctx.fillRect(108, 130, 420, 500);
  ctx.fillStyle = 'rgba(11, 16, 38, 0.25)';
  ctx.fillRect(108, 520, 420, 110);
  ctx.fillStyle = '#F6F1E7';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(card.fileName.slice(0, 26), 132, 582);

  // Right postcard letter area
  ctx.fillStyle = '#C9A45C';
  ctx.font = '500 20px sans-serif';
  ctx.fillText('মেঘঝাঁপি · পোস্টকার্ড', 590, 175);

  ctx.fillStyle = '#F6F1E7';
  ctx.font = '700 44px sans-serif';
  ctx.fillText(card.title.slice(0, 22), 590, 250);

  ctx.fillStyle = 'rgba(246, 241, 231, 0.85)';
  ctx.font = '400 26px sans-serif';
  ctx.fillText(card.messageBn.slice(0, 38), 590, 340);
  if (card.messageBn.length > 38) {
    ctx.fillText(card.messageBn.slice(38, 76), 590, 382);
  }

  // Stamp box
  ctx.strokeStyle = '#F0803C';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(w - 230, 110, 120, 130);
  ctx.fillStyle = '#F0803C';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('ডাকটিকিট', w - 210, 180);

  ctx.fillStyle = '#C9A45C';
  ctx.font = '500 20px monospace';
  ctx.fillText(`কোড: ${card.shareCode}`, 590, 595);

  const link = document.createElement('a');
  link.download = `meghjhanpi-postcard-${card.shareCode}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

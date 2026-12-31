import type { FileCategory, FileItem } from '../types/cloud';
import { CATEGORY_LABELS_BN, formatBytesBn, formatNumberBn } from './formatBn';
import { toBengaliDigits } from './phoneHelpers';
import { getBengaliSeason } from './skyTheme';

export type CulturalDayId =
  | 'ekushey'
  | 'pohela_boishakh'
  | 'barsha'
  | 'sharat'
  | 'poush'
  | 'ordinary';

export interface CulturalDayLook {
  id: CulturalDayId;
  titleBn: string;
  whisperBn: string;
  accentHex: string;
  respectfulQuiet: boolean;
}

export function getCulturalDayLook(date: Date = new Date()): CulturalDayLook {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (month === 2 && day === 21) {
    return {
      id: 'ekushey',
      titleBn: 'একুশে ফেব্রুয়ারি',
      whisperBn: 'ভাষা শহিদদের প্রতি গভীর শ্রদ্ধা — নীরব দিন',
      accentHex: '#D64545',
      respectfulQuiet: true,
    };
  }
  if (month === 4 && day === 14) {
    return {
      id: 'pohela_boishakh',
      titleBn: 'পহেলা বৈশাখ',
      whisperBn: 'শুভ নববর্ষ — আলপনা ও শিউলি আলোর নতুন বছর',
      accentHex: '#F0803C',
      respectfulQuiet: false,
    };
  }
  if ((month === 6 && day >= 15) || month === 7 || (month === 8 && day <= 15)) {
    return {
      id: 'barsha',
      titleBn: 'বর্ষার ঋতু',
      whisperBn: 'মেঘের ছায়া ও জলের গন্ধে ভরা আকাশ',
      accentHex: '#5FC9BC',
      respectfulQuiet: false,
    };
  }
  if ((month === 8 && day >= 16) || month === 9 || (month === 10 && day <= 15)) {
    return {
      id: 'sharat',
      titleBn: 'শরৎ ও কাশফুল',
      whisperBn: 'নীল আকাশে সাদা মেঘ আর নদীর পাড়ে কাশফুল',
      accentHex: '#F6F1E7',
      respectfulQuiet: false,
    };
  }
  if ((month === 12 && day >= 15) || (month === 1 && day <= 14)) {
    return {
      id: 'poush',
      titleBn: 'পৌষের ভোর',
      whisperBn: 'কুয়াশা ভেজা শান্ত আকাশ ও উষ্ণ শিউলি আলো',
      accentHex: '#C9A45C',
      respectfulQuiet: false,
    };
  }
  return {
    id: 'ordinary',
    titleBn: 'মেঘঝাঁপি আকাশ',
    whisperBn: 'নিরিবিলি ব্যক্তিগত সংগ্রহশালা',
    accentHex: '#C9A45C',
    respectfulQuiet: false,
  };
}

export function formatDurationBn(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${toBengaliDigits(mm)}:${toBengaliDigits(ss)}`;
}

export interface YearInReviewCard {
  index: number;
  eyebrowBn: string;
  headlineBn: string;
  valueBn: string;
  captionBn: string;
  accentHex: string;
}

const MONTH_NAMES_BN = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

function parseDateSafe(val: Date | string | undefined): Date | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function buildYearInReviewCards(
  files: FileItem[],
  year: number = new Date().getFullYear(),
  now: Date = new Date()
): YearInReviewCard[] {
  const active = files.filter((f) => !f.trashed);
  const yearFiles = active.filter((f) => {
    const d = parseDateSafe(f.capturedAt || f.createdAt);
    return d ? d.getFullYear() === year : false;
  });
  const scope = yearFiles.length > 0 ? yearFiles : active;
  const yearBn = toBengaliDigits(year);

  const totalBytes = scope.reduce((sum, f) => sum + Math.max(0, f.size || 0), 0);

  // Busiest month & season
  const monthCounts = new Array<number>(12).fill(0);
  const seasonCounts = new Map<string, number>();
  const categoryCounts = new Map<FileCategory, number>();
  const activeDays = new Set<string>();
  let largestFile: FileItem | null = null;
  let starredCount = 0;
  let anniversaryCount = 0;
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;

  for (const file of scope) {
    const d = parseDateSafe(file.capturedAt || file.createdAt);
    if (d) {
      monthCounts[d.getMonth()] += 1;
      const season = getBengaliSeason(d);
      seasonCounts.set(season.nameBn, (seasonCounts.get(season.nameBn) || 0) + 1);
      activeDays.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
      if (now.getTime() - d.getTime() >= oneYearMs) {
        anniversaryCount += 1;
      }
    }
    categoryCounts.set(file.category, (categoryCounts.get(file.category) || 0) + 1);
    if (!largestFile || (file.size || 0) > (largestFile.size || 0)) largestFile = file;
    if (file.starred) starredCount += 1;
  }

  let bestMonthIdx = 0;
  for (let i = 1; i < 12; i++) {
    if (monthCounts[i] > monthCounts[bestMonthIdx]) bestMonthIdx = i;
  }
  const busiestMonthBn = scope.length > 0 ? MONTH_NAMES_BN[bestMonthIdx] : 'এখনো শুরু হয়নি';

  let busiestSeasonBn = 'বর্ষা';
  let busiestSeasonCount = 0;
  for (const [name, count] of seasonCounts.entries()) {
    if (count > busiestSeasonCount) {
      busiestSeasonBn = name;
      busiestSeasonCount = count;
    }
  }

  let topCategory: FileCategory = 'image';
  let topCatCount = 0;
  for (const [cat, count] of categoryCounts.entries()) {
    if (count > topCatCount) {
      topCategory = cat;
      topCatCount = count;
    }
  }

  return [
    {
      index: 1,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'মোট সঞ্চিত স্মৃতি',
      valueBn: `${formatNumberBn(scope.length)} টি`,
      captionBn:
        yearFiles.length > 0
          ? `${yearBn} সালে আপনার ঝাঁপিতে জমা হওয়া মোট স্মৃতির সংখ্যা।`
          : 'সব মিলিয়ে আপনার ঝাঁপিতে এখন যে স্মৃতিগুলো জ্বলজ্বল করছে।',
      accentHex: '#5FC9BC',
    },
    {
      index: 2,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'সংগ্রহের গভীরতা',
      valueBn: formatBytesBn(totalBytes),
      captionBn: 'আপনার ব্যক্তিগত জলঘরে জমে থাকা সব ছবির, লেখার ও সুরের ওজন।',
      accentHex: '#8C9EFF',
    },
    {
      index: 3,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'সবচেয়ে ব্যস্ত মাস',
      valueBn: busiestMonthBn,
      captionBn:
        scope.length > 0
          ? `এই মাসে ${formatNumberBn(monthCounts[bestMonthIdx])} টি স্মৃতি ঝাঁপিতে জায়গা করে নিয়েছে।`
          : 'নতুন ফাইল জমা দিলেই এই পাতাটি ভরে উঠবে।',
      accentHex: '#C9A45C',
    },
    {
      index: 4,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'প্রিয় ঋতু',
      valueBn: scope.length > 0 ? busiestSeasonBn : 'অপেক্ষমাণ',
      captionBn:
        busiestSeasonCount > 0
          ? `${busiestSeasonBn} ঋতুতে সবচেয়ে বেশি ${formatNumberBn(busiestSeasonCount)} টি ফোঁড় বোনা হয়েছে।`
          : 'ছয় ঋতুর কোনটি আপনার প্রিয় তা এখানে ফুটে উঠবে।',
      accentHex: '#5FC9BC',
    },
    {
      index: 5,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'সবচেয়ে বেশি যা রেখেছেন',
      valueBn: scope.length > 0 ? CATEGORY_LABELS_BN[topCategory] : 'নেই',
      captionBn:
        topCatCount > 0
          ? `মোট ${formatNumberBn(topCatCount)} টি ${CATEGORY_LABELS_BN[topCategory]} সংরক্ষিত আছে।`
          : 'প্রথম ছবি বা নথি রাখলেই হিসাব শুরু হবে।',
      accentHex: '#F0803C',
    },
    {
      index: 6,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'সবচেয়ে বড় স্মৃতি',
      valueBn: largestFile ? formatBytesBn(largestFile.size) : '০ বাইট',
      captionBn: largestFile
        ? `“${largestFile.name}” — আপনার সংগ্রহের সবচেয়ে ভারী রত্ন।`
        : 'এখনো কোনো ফাইল যোগ করা হয়নি।',
      accentHex: '#C9A45C',
    },
    {
      index: 7,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'তারা-চিহ্নিত প্রিয়',
      valueBn: `${formatNumberBn(starredCount)} টি`,
      captionBn: 'যে স্মৃতিগুলো আপনি আলাদা করে যত্নে চিহ্নিত করে রেখেছেন।',
      accentHex: '#F0803C',
    },
    {
      index: 8,
      eyebrowBn: `আমার আকাশ · ${yearBn}`,
      headlineBn: 'সময়ের নৌকা ও দিন',
      valueBn: `${formatNumberBn(activeDays.size)} দিন`,
      captionBn:
        anniversaryCount > 0
          ? `এর মধ্যে ${formatNumberBn(anniversaryCount)} টি স্মৃতি এক বছর পেরিয়েছে।`
          : 'বছরজুড়ে যেদিনগুলোতে আপনি আকাশে স্মৃতি জমা দিয়েছেন।',
      accentHex: '#8C9EFF',
    },
  ];
}

export function exportStoryCardToPng(card: YearInReviewCard, totalCards = 8): void {
  if (typeof document === 'undefined') return;
  const w = 1080;
  const h = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Midnight Jamdani backdrop
  ctx.fillStyle = '#0B1026';
  ctx.fillRect(0, 0, w, h);

  // Brass outer frame + kantha running-stitch inner border
  ctx.strokeStyle = '#C9A45C';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, w - 96, h - 96);

  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(201,164,92,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, w - 144, h - 144);
  ctx.restore();

  // Subtle accent arc (jamdani motif)
  ctx.save();
  ctx.strokeStyle = card.accentHex;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.44, 240, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.44, 180, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Copy
  ctx.fillStyle = '#C9A45C';
  ctx.font = '500 32px "Hind Siliguri", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(card.eyebrowBn, w / 2, 190);

  ctx.fillStyle = '#F6F1E7';
  ctx.font = '600 54px "Hind Siliguri", sans-serif';
  ctx.fillText(card.headlineBn, w / 2, 430);

  ctx.fillStyle = card.accentHex;
  ctx.font = '700 120px "Hind Siliguri", sans-serif';
  ctx.fillText(card.valueBn, w / 2, 620);

  ctx.fillStyle = 'rgba(246,241,231,0.82)';
  ctx.font = '400 36px "Hind Siliguri", sans-serif';
  const words = card.captionBn.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > w - 240 && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => {
    ctx.fillText(l, w / 2, 780 + i * 54);
  });

  // Footer
  ctx.fillStyle = 'rgba(201,164,92,0.85)';
  ctx.font = '400 28px "Hind Siliguri", sans-serif';
  ctx.fillText(
    `মেঘঝাঁপি · কার্ড ${toBengaliDigits(card.index)} / ${toBengaliDigits(totalCards)}`,
    w / 2,
    h - 118
  );

  const link = document.createElement('a');
  link.download = `amar-akash-card-${card.index}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

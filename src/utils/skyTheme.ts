import type { FileItem, StorageStats } from '../types/cloud';
import { toBengaliDigits } from './phoneHelpers';

export type SkyPhaseId = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'night';

export interface SkyPhase {
  id: SkyPhaseId;
  labelBn: string;
  greetingBn: string;
  subtitleBn: string;
  darkHorizonGradient: string;
  lightHorizonGradient: string;
}

export function getSkyPhase(hour: number): SkyPhase {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 7) {
    return {
      id: 'dawn',
      labelBn: 'ভোরের আকাশ',
      greetingBn: 'সুপ্রভাত',
      subtitleBn: 'ভোরের নরম আলোয় আপনার আকাশ জেগে উঠেছে।',
      darkHorizonGradient:
        'linear-gradient(180deg, rgba(235,199,124,0.16) 0%, rgba(140,158,255,0.10) 48%, rgba(10,15,28,0) 100%)',
      lightHorizonGradient:
        'linear-gradient(180deg, rgba(235,199,124,0.28) 0%, rgba(140,158,255,0.10) 55%, rgba(244,241,232,0) 100%)',
    };
  }
  if (h >= 7 && h < 12) {
    return {
      id: 'morning',
      labelBn: 'সকালের আকাশ',
      greetingBn: 'শুভ সকাল',
      subtitleBn: 'আজকের সকাল শান্ত — সবকিছু হাতের নাগালেই।',
      darkHorizonGradient:
        'linear-gradient(180deg, rgba(98,214,197,0.14) 0%, rgba(140,158,255,0.09) 52%, rgba(10,15,28,0) 100%)',
      lightHorizonGradient:
        'linear-gradient(180deg, rgba(98,214,197,0.18) 0%, rgba(140,158,255,0.10) 56%, rgba(244,241,232,0) 100%)',
    };
  }
  if (h >= 12 && h < 16) {
    return {
      id: 'midday',
      labelBn: 'দুপুরের আকাশ',
      greetingBn: 'শুভ দুপুর',
      subtitleBn: 'নিরিবিলি দুপুর — আপনার স্মৃতিগুলো সুরক্ষিত আছে।',
      darkHorizonGradient:
        'linear-gradient(180deg, rgba(140,158,255,0.16) 0%, rgba(98,214,197,0.07) 54%, rgba(10,15,28,0) 100%)',
      lightHorizonGradient:
        'linear-gradient(180deg, rgba(140,158,255,0.16) 0%, rgba(98,214,197,0.06) 56%, rgba(244,241,232,0) 100%)',
    };
  }
  if (h >= 16 && h < 18) {
    return {
      id: 'afternoon',
      labelBn: 'বিকেলের আকাশ',
      greetingBn: 'শুভ বিকেল',
      subtitleBn: 'বিকেলের সোনা-রোদ আর আপনার জমা স্মৃতি।',
      darkHorizonGradient:
        'linear-gradient(180deg, rgba(235,199,124,0.18) 0%, rgba(140,158,255,0.08) 54%, rgba(10,15,28,0) 100%)',
      lightHorizonGradient:
        'linear-gradient(180deg, rgba(235,199,124,0.26) 0%, rgba(235,199,124,0.08) 58%, rgba(244,241,232,0) 100%)',
    };
  }
  if (h >= 18 && h < 20) {
    return {
      id: 'dusk',
      labelBn: 'সন্ধ্যার আকাশ',
      greetingBn: 'শুভ সন্ধ্যা',
      subtitleBn: 'সন্ধ্যার নীলিমায় আপনার নিজের আকাশ।',
      darkHorizonGradient:
        'linear-gradient(180deg, rgba(140,158,255,0.20) 0%, rgba(235,199,124,0.09) 48%, rgba(10,15,28,0) 100%)',
      lightHorizonGradient:
        'linear-gradient(180deg, rgba(140,158,255,0.22) 0%, rgba(235,199,124,0.12) 55%, rgba(244,241,232,0) 100%)',
    };
  }
  return {
    id: 'night',
    labelBn: 'রাতের আকাশ',
    greetingBn: 'শুভ রাত্রি',
    subtitleBn: 'শান্ত রাত — আপনার সব ফাইল ও স্মৃতি নিরাপদে আছে।',
    darkHorizonGradient:
      'linear-gradient(180deg, rgba(140,158,255,0.16) 0%, rgba(18,26,43,0.12) 52%, rgba(10,15,28,0) 100%)',
    lightHorizonGradient:
      'linear-gradient(180deg, rgba(140,158,255,0.14) 0%, rgba(98,214,197,0.05) 56%, rgba(244,241,232,0) 100%)',
  };
}

export type BengaliSeasonId = 'grishma' | 'barsha' | 'sharat' | 'hemanta' | 'sheet' | 'basanta';

export interface BengaliSeasonMeta {
  id: BengaliSeasonId;
  nameBn: string;
  monthsBn: string;
  tintHex: string;
  moodBn: string;
}

export const BENGALI_SEASONS: readonly BengaliSeasonMeta[] = [
  { id: 'grishma', nameBn: 'গ্রীষ্ম', monthsBn: 'বৈশাখ – জ্যৈষ্ঠ', tintHex: '#EBC77C', moodBn: 'সোনালি রোদ ও দুপুর' },
  { id: 'barsha', nameBn: 'বর্ষা', monthsBn: 'আষাঢ় – শ্রাবণ', tintHex: '#62D6C5', moodBn: 'মেঘলা আকাশ ও বৃষ্টি' },
  { id: 'sharat', nameBn: 'শরৎ', monthsBn: 'ভাদ্র – আশ্বিন', tintHex: '#8C9EFF', moodBn: 'নীল আকাশ ও কাশফুল' },
  { id: 'hemanta', nameBn: 'হেমন্ত', monthsBn: 'কার্তিক – অগ্রহায়ণ', tintHex: '#D9AE6B', moodBn: 'নবান্ন ও মৃদু কুয়াশা' },
  { id: 'sheet', nameBn: 'শীত', monthsBn: 'পৌষ – মাঘ', tintHex: '#93A9D9', moodBn: 'শীতল ভোর ও নরম রোদ' },
  { id: 'basanta', nameBn: 'বসন্ত', monthsBn: 'ফাল্গুন – চৈত্র', tintHex: '#86D4A8', moodBn: 'পলাশ ও দখিনা হাওয়া' },
] as const;

/**
 * Maps Gregorian date approximately into the traditional Bengali six seasons (ষড়ঋতু).
 */
export function getBengaliSeason(date: Date): BengaliSeasonMeta {
  const m = date.getMonth(); // 0 = Jan ... 11 = Dec
  const d = date.getDate();
  if ((m === 3 && d >= 14) || m === 4 || (m === 5 && d < 15)) return BENGALI_SEASONS[0]; // গ্রীষ্ম
  if ((m === 5 && d >= 15) || m === 6 || (m === 7 && d < 16)) return BENGALI_SEASONS[1]; // বর্ষা
  if ((m === 7 && d >= 16) || m === 8 || (m === 9 && d < 16)) return BENGALI_SEASONS[2]; // শরৎ
  if ((m === 9 && d >= 16) || m === 10 || (m === 11 && d < 15)) return BENGALI_SEASONS[3]; // হেমন্ত
  if ((m === 11 && d >= 15) || m === 0 || (m === 1 && d < 13)) return BENGALI_SEASONS[4]; // শীত
  return BENGALI_SEASONS[5]; // বসন্ত
}

export interface OnThisDayMemory {
  file: FileItem;
  kind: 'anniversary' | 'earliest' | 'starred';
  labelBn: string;
}

export function pickOnThisDayMemory(files: FileItem[], now = new Date()): OnThisDayMemory | null {
  const active = files.filter((f) => !f.trashed);
  if (active.length === 0) return null;

  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();

  const getEffectiveDate = (f: FileItem) => f.capturedAt || f.createdAt;

  const anniversary = active.find((f) => {
    const dt = getEffectiveDate(f);
    return dt.getMonth() === month && dt.getDate() === day && dt.getFullYear() < year;
  });
  if (anniversary) {
    const yearsAgo = Math.max(1, year - getEffectiveDate(anniversary).getFullYear());
    return {
      file: anniversary,
      kind: 'anniversary',
      labelBn: `এই দিনে · ${toBengaliDigits(yearsAgo)} বছর আগে`,
    };
  }

  const starredImg = active.find((f) => f.starred && f.category === 'image');
  if (starredImg) {
    return { file: starredImg, kind: 'starred', labelBn: 'প্রিয় স্মৃতি' };
  }

  const starred = active.find((f) => f.starred);
  if (starred) {
    return { file: starred, kind: 'starred', labelBn: 'প্রিয় ফাইল' };
  }

  const images = active
    .filter((f) => f.category === 'image')
    .sort((a, b) => getEffectiveDate(a).getTime() - getEffectiveDate(b).getTime());
  if (images.length > 0) {
    return { file: images[0], kind: 'earliest', labelBn: 'পুরোনো একটি ছবি' };
  }

  const earliest = [...active].sort((a, b) => getEffectiveDate(a).getTime() - getEffectiveDate(b).getTime())[0];
  return earliest ? { file: earliest, kind: 'earliest', labelBn: 'আপনার ঝাঁপি থেকে' } : null;
}

export interface JhanpiWaterLayers {
  totalRatio: number; // 0..1 visual fill inside vessel
  imageRatio: number; // teal #62D6C5
  mediaRatio: number; // periwinkle #8C9EFF (video + audio)
  otherRatio: number; // amber #EBC77C (document + archive + other)
  imageBytes: number;
  mediaBytes: number;
  otherBytes: number;
}

export function getJhanpiFillLevels(stats: StorageStats): JhanpiWaterLayers {
  const imageBytes = stats.byCategory.image?.bytes || 0;
  const mediaBytes = (stats.byCategory.video?.bytes || 0) + (stats.byCategory.audio?.bytes || 0);
  const otherBytes =
    (stats.byCategory.document?.bytes || 0) +
    (stats.byCategory.archive?.bytes || 0) +
    (stats.byCategory.other?.bytes || 0);

  const used = Math.max(0, imageBytes + mediaBytes + otherBytes);
  const quota = Math.max(1, stats.quotaBytes);
  const rawRatio = Math.min(1, used / quota);
  // Subtle minimum visible waterline when vault has any data so layers remain legible
  const totalRatio = used === 0 ? 0 : Math.max(0.12, rawRatio);

  return {
    totalRatio,
    imageRatio: used > 0 ? imageBytes / used : 0,
    mediaRatio: used > 0 ? mediaBytes / used : 0,
    otherRatio: used > 0 ? otherBytes / used : 0,
    imageBytes,
    mediaBytes,
    otherBytes,
  };
}

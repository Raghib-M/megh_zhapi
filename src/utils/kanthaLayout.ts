import type { FileCategory } from '../types/cloud';

export type KanthaMotifKind = 'phul' | 'kolka' | 'dheu' | 'mach' | 'dhan';

export interface KanthaMotifMeta {
  kind: KanthaMotifKind;
  labelBn: string;
  categoryBn: string;
  meaningBn: string;
  threadPrimary: string;
  threadSecondary: string;
  threadPrimaryDay: string;
  threadSecondaryDay: string;
}

export interface KanthaSampleFile {
  id: string;
  name: string;
  category: FileCategory;
  folderName: string;
  sizeBytes: number;
  dateIso: string; // YYYY-MM-DD
  capturedLabelBn: string;
  noteBn: string;
  starred?: boolean;
  /** Subtle deterministic accent hue for procedural preview plate */
  plateTone: 'teal' | 'indigo' | 'shiuli' | 'brass' | 'slate';
}

export interface KanthaStitchNode {
  file: KanthaSampleFile;
  motif: KanthaMotifKind;
  densityTier: 1 | 2 | 3;
  densityLabelBn: string;
  rowIndex: number;
  colIndex: number;
}

export interface KanthaMonthRow {
  monthKey: string; // YYYY-MM
  labelBn: string;
  seasonBn: string;
  totalBytes: number;
  nodes: KanthaStitchNode[];
}

export type SkyMomentId = 'dawn' | 'noon' | 'dusk' | 'midnight';

export interface SkyMood {
  id: SkyMomentId;
  labelBn: string;
  greetingBn: string;
  subtitleBn: string;
  hourLabelBn: string;
  skyGradientNight: string;
  waterGradientNight: string;
  horizonGlowNight: string;
  skyGradientDay: string;
  waterGradientDay: string;
  horizonGlowDay: string;
  starOpacity: number;
  reflectionOpacity: number;
  fireflyStrength: number;
}

export const MIDNIGHT_JAMDANI = {
  nightSky: '#0B1026',
  deepWater: '#10233A',
  shiuliWhite: '#F6F1E7',
  shiuliStem: '#F0803C',
  brass: '#C9A45C',
  rain: '#5FC9BC',
  cloud: '#8C9EFF',
} as const;

export const KANTHA_MOTIFS: Record<KanthaMotifKind, KanthaMotifMeta> = {
  phul: {
    kind: 'phul',
    labelBn: 'ফুল',
    categoryBn: 'ছবি',
    meaningBn: 'আট পাপড়ির ফুল প্রতিটি ছবি ও দৃশ্যস্মৃতিকে ধরে রাখে',
    threadPrimary: '#5FC9BC',
    threadSecondary: '#F6F1E7',
    threadPrimaryDay: '#187569',
    threadSecondaryDay: '#141B2D',
  },
  kolka: {
    kind: 'kolka',
    labelBn: 'কলকা',
    categoryBn: 'নথি',
    meaningBn: 'ঐতিহ্যবাহী কলকা নকশা চিঠি, বই ও দরকারি কাগজের চিহ্ন',
    threadPrimary: '#C9A45C',
    threadSecondary: '#F6F1E7',
    threadPrimaryDay: '#8D6720',
    threadSecondaryDay: '#1C2438',
  },
  dheu: {
    kind: 'dheu',
    labelBn: 'ঢেউ',
    categoryBn: 'অডিও',
    meaningBn: 'নদীর ঢেউ গান, কণ্ঠনোট ও বৃষ্টির রেকর্ডিংয়ের ছন্দ',
    threadPrimary: '#8C9EFF',
    threadSecondary: '#5FC9BC',
    threadPrimaryDay: '#3B4FBB',
    threadSecondaryDay: '#187569',
  },
  mach: {
    kind: 'mach',
    labelBn: 'মাছ',
    categoryBn: 'ভিডিও',
    meaningBn: 'লোকজ মাছের ফোঁড় চলমান মুহূর্ত ও ছোট চলচ্চিত্রের প্রতীক',
    threadPrimary: '#F0803C',
    threadSecondary: '#C9A45C',
    threadPrimaryDay: '#BA4D12',
    threadSecondaryDay: '#8D6720',
  },
  dhan: {
    kind: 'dhan',
    labelBn: 'ধানের শীষ',
    categoryBn: 'অন্যান্য',
    meaningBn: 'ধানের শীষ সংগ্রহশালা, ফন্ট ও অন্যান্য সংরক্ষিত সম্পদ',
    threadPrimary: '#C9A45C',
    threadSecondary: '#5FC9BC',
    threadPrimaryDay: '#8D6720',
    threadSecondaryDay: '#187569',
  },
};

export const KANTHA_MOTIF_ORDER: KanthaMotifKind[] = ['phul', 'kolka', 'dheu', 'mach', 'dhan'];

const BN_MONTHS = [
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

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function getMotifForCategory(category: FileCategory): KanthaMotifKind {
  switch (category) {
    case 'image':
      return 'phul';
    case 'document':
      return 'kolka';
    case 'audio':
      return 'dheu';
    case 'video':
      return 'mach';
    case 'archive':
    case 'other':
    default:
      return 'dhan';
  }
}

export function getStitchDensityTier(sizeBytes: number): 1 | 2 | 3 {
  const safeBytes = Math.max(0, sizeBytes);
  // Small (< 2 MB): fine single-thread outline
  if (safeBytes < 2 * 1024 * 1024) return 1;
  // Medium (2 MB – 20 MB): layered ribs + inner stitches
  if (safeBytes < 20 * 1024 * 1024) return 2;
  // Large (>= 20 MB): rich concentric embroidery + French knots
  return 3;
}

export function getDensityLabelBn(tier: 1 | 2 | 3): string {
  if (tier === 1) return 'সূক্ষ্ম ফোঁড়';
  if (tier === 2) return 'মাঝারি ফোঁড়';
  return 'ঘন বুনন';
}

export function getBengaliSeasonForMonth(monthIndexZeroBased: number): string {
  // Approximate Bengali seasons mapped to Gregorian months for calm display
  if (monthIndexZeroBased === 3 || monthIndexZeroBased === 4) return 'গ্রীষ্ম';
  if (monthIndexZeroBased === 5 || monthIndexZeroBased === 6) return 'বর্ষা';
  if (monthIndexZeroBased === 7 || monthIndexZeroBased === 8) return 'শরৎ';
  if (monthIndexZeroBased === 9 || monthIndexZeroBased === 10) return 'হেমন্ত';
  if (monthIndexZeroBased === 11 || monthIndexZeroBased === 0) return 'শীত';
  return 'বসন্ত';
}

export function formatMonthKeyBn(monthKey: string): string {
  const parts = monthKey.split('-');
  const year = Number(parts[0]);
  const monthNum = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
    return monthKey;
  }
  return `${BN_MONTHS[monthNum - 1]} ${toBanglaDigits(year)}`;
}

export function groupFilesByMonthRows(files: KanthaSampleFile[]): KanthaMonthRow[] {
  const map = new Map<string, KanthaSampleFile[]>();
  for (const file of files) {
    const monthKey = file.dateIso.slice(0, 7);
    const existing = map.get(monthKey);
    if (existing) existing.push(file);
    else map.set(monthKey, [file]);
  }

  const sortedKeys = Array.from(map.keys()).sort((a, b) => b.localeCompare(a));

  return sortedKeys.map((monthKey, rowIndex) => {
    const items = [...(map.get(monthKey) ?? [])].sort((a, b) => b.dateIso.localeCompare(a.dateIso));
    const monthIdx = Math.max(0, Math.min(11, Number(monthKey.split('-')[1]) - 1));
    let totalBytes = 0;
    const nodes: KanthaStitchNode[] = items.map((file, colIndex) => {
      totalBytes += Math.max(0, file.sizeBytes);
      const densityTier = getStitchDensityTier(file.sizeBytes);
      return {
        file,
        motif: getMotifForCategory(file.category),
        densityTier,
        densityLabelBn: getDensityLabelBn(densityTier),
        rowIndex,
        colIndex,
      };
    });
    return {
      monthKey,
      labelBn: formatMonthKeyBn(monthKey),
      seasonBn: getBengaliSeasonForMonth(monthIdx),
      totalBytes,
      nodes,
    };
  });
}

export function getSkyMoodForHour(hour: number): SkyMood {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 10) {
    return {
      id: 'dawn',
      labelBn: 'ভোরের আলো',
      greetingBn: 'শুভ সকাল',
      subtitleBn: 'কুয়াশা-ধোয়া ভোরে জলের ওপর ঝাঁপিটি শান্ত হয়ে আছে।',
      hourLabelBn: `${toBanglaDigits(h === 0 ? 12 : h)}:০০`,
      skyGradientNight:
        'linear-gradient(180deg, #0B1026 0%, #152447 46%, #2C3D63 78%, rgba(240,128,60,0.28) 100%)',
      waterGradientNight:
        'linear-gradient(180deg, rgba(240,128,60,0.20) 0%, #10233A 34%, #091326 100%)',
      horizonGlowNight: 'rgba(240, 128, 60, 0.34)',
      skyGradientDay:
        'linear-gradient(180deg, #E8E5DC 0%, #F2ECE0 52%, #F6DFC7 100%)',
      waterGradientDay:
        'linear-gradient(180deg, #E9D9C8 0%, #D9E2E8 42%, #C6D5DF 100%)',
      horizonGlowDay: 'rgba(240, 128, 60, 0.24)',
      starOpacity: 0.38,
      reflectionOpacity: 0.72,
      fireflyStrength: 0.55,
    };
  }
  if (h >= 10 && h < 16) {
    return {
      id: 'noon',
      labelBn: 'দুপুরের আকাশ',
      greetingBn: 'শুভ দুপুর',
      subtitleBn: 'মেঘের ছায়া শান্ত জলে ভাসছে — আপনার প্রতিটি স্মৃতি নিরাপদে।',
      hourLabelBn: `${toBanglaDigits(h > 12 ? h - 12 : h)}:০০`,
      skyGradientNight:
        'linear-gradient(180deg, #0B1026 0%, #10233A 54%, #1A3F59 100%)',
      waterGradientNight:
        'linear-gradient(180deg, #16364D 0%, #10233A 46%, #0B1026 100%)',
      horizonGlowNight: 'rgba(95, 201, 188, 0.26)',
      skyGradientDay:
        'linear-gradient(180deg, #EFEBE1 0%, #F6F1E7 56%, #E2ECEB 100%)',
      waterGradientDay:
        'linear-gradient(180deg, #D9E6E5 0%, #C7D7DC 46%, #B4C8D2 100%)',
      horizonGlowDay: 'rgba(95, 201, 188, 0.20)',
      starOpacity: 0.22,
      reflectionOpacity: 0.64,
      fireflyStrength: 0.42,
    };
  }
  if (h >= 16 && h < 20) {
    return {
      id: 'dusk',
      labelBn: 'সন্ধ্যার গোধূলি',
      greetingBn: 'শুভ সন্ধ্যা',
      subtitleBn: 'শিউলি বোঁটার মৃদু আভা নেমেছে জলে; আজকের জোনাকিরা একে একে জ্বলছে।',
      hourLabelBn: `${toBanglaDigits(h - 12)}:০০`,
      skyGradientNight:
        'linear-gradient(180deg, #0B1026 0%, #161C3B 50%, #3A2C46 82%, rgba(240,128,60,0.34) 100%)',
      waterGradientNight:
        'linear-gradient(180deg, rgba(240,128,60,0.22) 0%, #10233A 38%, #0B1026 100%)',
      horizonGlowNight: 'rgba(240, 128, 60, 0.40)',
      skyGradientDay:
        'linear-gradient(180deg, #EAE3DA 0%, #F0E4D8 52%, #E8C9B5 100%)',
      waterGradientDay:
        'linear-gradient(180deg, #DEC9BA 0%, #C9D0D9 46%, #B4C0CE 100%)',
      horizonGlowDay: 'rgba(240, 128, 60, 0.28)',
      starOpacity: 0.62,
      reflectionOpacity: 0.80,
      fireflyStrength: 0.88,
    };
  }
  return {
    id: 'midnight',
    labelBn: 'নীল রাত',
    greetingBn: 'শুভ রাত্রি',
    subtitleBn: 'নীল রাতের স্থির জলে আপনার ঝাঁপি ও আজকের ফাইলগুলো জোনাকি হয়ে ভাসছে।',
    hourLabelBn: `${toBanglaDigits(h === 0 ? 12 : h > 12 ? h - 12 : h)}:০০`,
    skyGradientNight:
      'linear-gradient(180deg, #0B1026 0%, #0D1631 55%, #10233A 100%)',
    waterGradientNight:
      'linear-gradient(180deg, #10233A 0%, #0D192E 42%, #080C1D 100%)',
    horizonGlowNight: 'rgba(140, 158, 255, 0.24)',
    skyGradientDay:
      'linear-gradient(180deg, #ECE9E0 0%, #F6F1E7 60%, #E5E7EE 100%)',
    waterGradientDay:
      'linear-gradient(180deg, #D8DCE7 0%, #C8D0DF 45%, #B8C2D4 100%)',
    horizonGlowDay: 'rgba(140, 158, 255, 0.16)',
    starOpacity: 0.92,
    reflectionOpacity: 0.86,
    fireflyStrength: 1,
  };
}

export interface FireflyPlacement {
  file: KanthaSampleFile;
  /** Percentage X around the jhanpi container (12..88) */
  xPct: number;
  /** Percentage Y inside the sky container (18..68) */
  yPct: number;
  /** Delay in seconds for gentle ভাসা drift */
  delaySec: number;
  /** Accent color token */
  color: string;
  sizePx: number;
}

export function buildSampleTodayFireflies(): FireflyPlacement[] {
  const todayFiles: Array<{
    file: KanthaSampleFile;
    xPct: number;
    yPct: number;
    delaySec: number;
    color: string;
    sizePx: number;
  }> = [
    {
      file: {
        id: 'ff-1',
        name: 'শিউলি-ভোরের-উঠান.jpg',
        category: 'image',
        folderName: 'শীতের সকাল',
        sizeBytes: 4_820_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, সকাল ০৬:৪২',
        noteBn: 'ভোরের শিশিরে ভেজা শিউলি ফুল ও বারান্দার আলো।',
        starred: true,
        plateTone: 'shiuli',
      },
      xPct: 24,
      yPct: 48,
      delaySec: 0,
      color: '#F0803C',
      sizePx: 12,
    },
    {
      file: {
        id: 'ff-2',
        name: 'নকশি-খসড়া-পত্র.pdf',
        category: 'document',
        folderName: 'ব্যক্তিগত নথি',
        sizeBytes: 1_240_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, সকাল ০৯:১৫',
        noteBn: '২০২৭ সালের পরিবারের পরিকল্পনার সংক্ষিপ্ত নোট।',
        plateTone: 'brass',
      },
      xPct: 74,
      yPct: 42,
      delaySec: 1.4,
      color: '#C9A45C',
      sizePx: 11,
    },
    {
      file: {
        id: 'ff-3',
        name: 'বুড়িগঙ্গা-বৃষ্টি-রেকর্ড.m4a',
        category: 'audio',
        folderName: 'শব্দের খাতা',
        sizeBytes: 9_640_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, দুপুর ১২:০৮',
        noteBn: 'টিনের চালে হালকা বৃষ্টির সাথে দূরের বাঁশি।',
        plateTone: 'indigo',
      },
      xPct: 18,
      yPct: 28,
      delaySec: 2.3,
      color: '#8C9EFF',
      sizePx: 10,
    },
    {
      file: {
        id: 'ff-4',
        name: 'ধানমন্ডি-লেক-বিকেল.mp4',
        category: 'video',
        folderName: 'স্মৃতির রিল',
        sizeBytes: 42_500_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, বিকেল ০৪:৫৫',
        noteBn: 'জলের ওপর সন্ধ্যার আলোর প্রতিফলনের ছোট ভিডিও।',
        starred: true,
        plateTone: 'teal',
      },
      xPct: 81,
      yPct: 58,
      delaySec: 0.8,
      color: '#5FC9BC',
      sizePx: 13,
    },
    {
      file: {
        id: 'ff-5',
        name: 'মাটির-চায়ের-কাপ.jpg',
        category: 'image',
        folderName: 'প্রতিদিন',
        sizeBytes: 3_150_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, বিকেল ০৫:২০',
        noteBn: 'পৌষের কুয়াশায় মাটির ভাঁড়ে গরম চা।',
        plateTone: 'brass',
      },
      xPct: 33,
      yPct: 24,
      delaySec: 3.1,
      color: '#5FC9BC',
      sizePx: 9,
    },
    {
      file: {
        id: 'ff-6',
        name: 'বইমেলার-তালিকা.zip',
        category: 'archive',
        folderName: 'সংগ্রহ',
        sizeBytes: 24_800_000,
        dateIso: '2026-12-30',
        capturedLabelBn: 'আজ, সন্ধ্যা ০৬:১০',
        noteBn: 'আগামী একুশে বইমেলার প্রিয় লেখকদের সংকলন।',
        plateTone: 'slate',
      },
      xPct: 67,
      yPct: 26,
      delaySec: 1.9,
      color: '#F6F1E7',
      sizePx: 10,
    },
  ];
  return todayFiles;
}

/**
 * Deterministic curated sample library across 6 months (July–December 2026)
 * so the নকশি কাঁথা prototype looks rich, authentic, and balanced on first render.
 */
export function buildSampleKanthaFiles(): KanthaSampleFile[] {
  return [
    // ডিসেম্বর ২০২৬ (শীত)
    { id: 'k-01', name: 'পৌষের-কুয়াশায়-পদ্মা.jpg', category: 'image', folderName: 'শীতের ভ্রমণ', sizeBytes: 28_400_000, dateIso: '2026-12-28', capturedLabelBn: '২৮ ডিসেম্বর, ২০২৬', noteBn: 'নদীর বুকে নৌকা আর সোনালি ভোর।', starred: true, plateTone: 'shiuli' },
    { id: 'k-02', name: 'নকশি-কাঁথার-ইতিহাস.pdf', category: 'document', folderName: 'পড়ার ঘর', sizeBytes: 6_200_000, dateIso: '2026-12-24', capturedLabelBn: '২৪ ডিসেম্বর, ২০২৬', noteBn: 'যশোর ও ময়মনসিংহের ফোঁড়ের ধরণ নিয়ে সংকলন।', plateTone: 'brass' },
    { id: 'k-03', name: 'ভাটিয়ালি-সন্ধ্যা.mp3', category: 'audio', folderName: 'গানের ঝাঁপি', sizeBytes: 11_800_000, dateIso: '2026-12-20', capturedLabelBn: '২০ ডিসেম্বর, ২০২৬', noteBn: 'শান্ত নদীর তীরে একতারার সুর।', plateTone: 'indigo' },
    { id: 'k-04', name: 'শীতের-পিঠা-বানানো.mp4', category: 'video', folderName: 'পরিবার', sizeBytes: 64_000_000, dateIso: '2026-12-17', capturedLabelBn: '১৭ ডিসেম্বর, ২০২৬', noteBn: 'নানির হাতে ভাপা ও পাটিসাপটা পিঠা।', starred: true, plateTone: 'shiuli' },
    { id: 'k-05', name: 'বারান্দায়-শিউলি-ঝরা.jpg', category: 'image', folderName: 'শীতের সকাল', sizeBytes: 3_400_000, dateIso: '2026-12-12', capturedLabelBn: '১২ ডিসেম্বর, ২০২৬', noteBn: 'সাদা পাপড়িতে কমলা বোঁটার নকশা।', plateTone: 'teal' },
    { id: 'k-06', name: 'পুরনো-চিঠির-আর্কাইভ.zip', category: 'archive', folderName: 'স্মৃতিসিন্দুক', sizeBytes: 22_400_000, dateIso: '2026-12-08', capturedLabelBn: '০৮ ডিসেম্বর, ২০২৬', noteBn: 'স্ক্যান করা ডাকটিকেট ও পারিবারিক চিঠিপত্র।', plateTone: 'brass' },
    { id: 'k-07', name: 'রবীন্দ্রসংগীত-খসড়া.m4a', category: 'audio', folderName: 'গানের ঝাঁপি', sizeBytes: 1_850_000, dateIso: '2026-12-05', capturedLabelBn: '০৫ ডিসেম্বর, ২০২৬', noteBn: 'হালকা গুনগুন করে গাওয়া রাতের রেকর্ড।', plateTone: 'indigo' },
    { id: 'k-08', name: 'ডিসেম্বর-হিসাব-খাতা.pdf', category: 'document', folderName: 'ব্যক্তিগত নথি', sizeBytes: 980_000, dateIso: '2026-12-02', capturedLabelBn: '০২ ডিসেম্বর, ২০২৬', noteBn: 'মাসিক খরচ ও সঞ্চয়ের পরিষ্কার তালিকা।', plateTone: 'slate' },

    // নভেম্বর ২০২৬ (হেমন্ত)
    { id: 'k-09', name: 'হেমন্তের-ধানক্ষেত.jpg', category: 'image', folderName: 'গ্রামবাংলা', sizeBytes: 16_200_000, dateIso: '2026-11-26', capturedLabelBn: '২৬ নভেম্বর, ২০২৬', noteBn: 'পাকা ধানের ওপর বিকেলের রোদ।', starred: true, plateTone: 'brass' },
    { id: 'k-10', name: 'নবান্ন-উৎসবের-ভিডিও.mp4', category: 'video', folderName: 'উৎসব', sizeBytes: 48_700_000, dateIso: '2026-11-21', capturedLabelBn: '২১ নভেম্বর, ২০২৬', noteBn: 'উঠানে ঢোলের শব্দ আর নতুন চালের গন্ধ।', plateTone: 'shiuli' },
    { id: 'k-11', name: 'কবিতার-খাতা-পাতা-১২.jpg', category: 'image', folderName: 'লেখালিখি', sizeBytes: 1_650_000, dateIso: '2026-11-18', capturedLabelBn: '১৮ নভেম্বর, ২০২৬', noteBn: 'নীল কালিতে লেখা সন্ধ্যাবেলার ছড়া।', plateTone: 'indigo' },
    { id: 'k-12', name: 'নকশা-জ্যামিতি-নোট.pdf', category: 'document', folderName: 'কাজের খাতা', sizeBytes: 8_400_000, dateIso: '2026-11-14', capturedLabelBn: '১৪ নভেম্বর, ২০২৬', noteBn: 'জামদানি ও আলপনার সমরূপ রেখাচিত্র।', plateTone: 'brass' },
    { id: 'k-13', name: 'জোনাকির-রাত-আবৃত্তি.mp3', category: 'audio', folderName: 'শব্দের খাতা', sizeBytes: 14_200_000, dateIso: '2026-11-10', capturedLabelBn: '১০ নভেম্বর, ২০২৬', noteBn: 'ঝিঁঝিঁর ডাকের সাথে কবিতা পাঠ।', plateTone: 'teal' },
    { id: 'k-14', name: 'বাংলা-ফন্ট-সংগ্রহ.zip', category: 'archive', folderName: 'সংগ্রহ', sizeBytes: 31_500_000, dateIso: '2026-11-06', capturedLabelBn: '০৬ নভেম্বর, ২০২৬', noteBn: 'লিপিঘর ও প্রিয় ইউনিকোড টাইপফেস ব্যাকআপ।', plateTone: 'slate' },
    { id: 'k-15', name: 'শান্ত-পুকুর-ছায়া.jpg', category: 'image', folderName: 'গ্রামবাংলা', sizeBytes: 2_900_000, dateIso: '2026-11-03', capturedLabelBn: '০৩ নভেম্বর, ২০২৬', noteBn: 'পদ্মপাতায় জমে থাকা প্রথম শিশির।', plateTone: 'teal' },

    // অক্টোবর ২০২৬ (শরৎ)
    { id: 'k-16', name: 'কাশফুলের-নদীর-ধার.jpg', category: 'image', folderName: 'শরৎ', sizeBytes: 24_100_000, dateIso: '2026-10-25', capturedLabelBn: '২৫ অক্টোবর, ২০২৬', noteBn: 'সাদা কাশফুল আর নীল আকাশের দিগন্ত।', starred: true, plateTone: 'teal' },
    { id: 'k-17', name: 'দুর্গাপূজার-ঢাক-সন্ধ্যা.mp4', category: 'video', folderName: 'উৎসব', sizeBytes: 36_400_000, dateIso: '2026-10-19', capturedLabelBn: '১৯ অক্টোবর, ২০২৬', noteBn: 'প্রদীপের আলো ও ঢাকের তাল।', plateTone: 'shiuli' },
    { id: 'k-18', name: 'শরতের-রৌদ্রছায়া.mp3', category: 'audio', folderName: 'গানের ঝাঁপি', sizeBytes: 7_300_000, dateIso: '2026-10-14', capturedLabelBn: '১৪ অক্টোবর, ২০২৬', noteBn: 'দুপুরের নির্জন রাস্তায় বাঁশির সুর।', plateTone: 'indigo' },
    { id: 'k-19', name: 'আলপনা-রঙের-হিসাব.pdf', category: 'document', folderName: 'কাজের খাতা', sizeBytes: 1_120_000, dateIso: '2026-10-10', capturedLabelBn: '১০ অক্টোবর, ২০২৬', noteBn: 'খড়িমাটি ও প্রাকৃতিক রঙের অনুপাত।', plateTone: 'brass' },
    { id: 'k-20', name: 'শিউলি-মালা-ভোর.jpg', category: 'image', folderName: 'শরৎ', sizeBytes: 4_100_000, dateIso: '2026-10-05', capturedLabelBn: '০৫ অক্টোবর, ২০২৬', noteBn: 'বেতের ডালায় সদ্য তোলা শিউলি ফুল।', plateTone: 'shiuli' },
    { id: 'k-21', name: 'পুরোনো-ছবি-বাক্স.zip', category: 'archive', folderName: 'স্মৃতিসিন্দুক', sizeBytes: 19_000_000, dateIso: '2026-10-02', capturedLabelBn: '০২ অক্টোবর, ২০২৬', noteBn: '২০১৮–২০২০ সালের স্ক্যান করা ফটোগ্রাফ।', plateTone: 'slate' },

    // সেপ্টেম্বর ২০২৬ (শরৎ)
    { id: 'k-22', name: 'সাদা-মেঘের-ভেলা.jpg', category: 'image', folderName: 'আকাশচিত্র', sizeBytes: 12_800_000, dateIso: '2026-09-27', capturedLabelBn: '২৭ সেপ্টেম্বর, ২০২৬', noteBn: 'ছাদের ওপর থেকে তোলা শরতের বিকেল।', plateTone: 'indigo' },
    { id: 'k-23', name: 'নদীর-ঘাটে-সাঁঝবাতি.mp4', category: 'video', folderName: 'স্মৃতির রিল', sizeBytes: 18_600_000, dateIso: '2026-09-21', capturedLabelBn: '২১ সেপ্টেম্বর, ২০২৬', noteBn: 'গোধূলিতে নৌকার লন্ঠন জ্বলে ওঠার মুহূর্ত।', plateTone: 'shiuli' },
    { id: 'k-24', name: 'ভ্রমণ-দিনলিপি-২০২৬.pdf', category: 'document', folderName: 'পড়ার ঘর', sizeBytes: 3_800_000, dateIso: '2026-09-16', capturedLabelBn: '১৬ সেপ্টেম্বর, ২০২৬', noteBn: 'শ্রীমঙ্গল ও সিলেটের ট্রেইন ভ্রমণের খাতা।', plateTone: 'brass' },
    { id: 'k-25', name: 'চা-বাগানের-বৃষ্টি.m4a', category: 'audio', folderName: 'শব্দের খাতা', sizeBytes: 6_450_000, dateIso: '2026-09-12', capturedLabelBn: '১২ সেপ্টেম্বর, ২০২৬', noteBn: 'পাতায় ঝরে পড়া দুপুরের বৃষ্টির রেকর্ড।', plateTone: 'teal' },
    { id: 'k-26', name: 'পাখিদের-নীড়-ভোর.jpg', category: 'image', folderName: 'আকাশচিত্র', sizeBytes: 1_900_000, dateIso: '2026-09-04', capturedLabelBn: '০৪ সেপ্টেম্বর, ২০২৬', noteBn: 'আমগাছের ডালে দোয়েলের সকাল।', plateTone: 'teal' },

    // আগস্ট ২০২৬ (বর্ষা)
    { id: 'k-27', name: 'শ্রাবণের-কদম-ফুল.jpg', category: 'image', folderName: 'বর্ষা', sizeBytes: 26_700_000, dateIso: '2026-08-29', capturedLabelBn: '২৯ আগস্ট, ২০২৬', noteBn: 'বৃষ্টিভেজা পাতার ফাঁকে গোল কদম।', starred: true, plateTone: 'brass' },
    { id: 'k-28', name: 'মেঘের-গর্জন-ছাদ.mp3', category: 'audio', folderName: 'শব্দের খাতা', sizeBytes: 21_400_000, dateIso: '2026-08-23', capturedLabelBn: '২৩ আগস্ট, ২০২৬', noteBn: 'গভীর রাতে ঝমঝম বৃষ্টির দীর্ঘ রেকর্ড।', plateTone: 'indigo' },
    { id: 'k-29', name: 'কাগজের-নৌকা-গলি.mp4', category: 'video', folderName: 'বর্ষা', sizeBytes: 52_300_000, dateIso: '2026-08-18', capturedLabelBn: '১৮ আগস্ট, ২০২৬', noteBn: 'জমা জলে ভেসে যাওয়া ছোট কাগজের নৌকা।', plateTone: 'teal' },
    { id: 'k-30', name: 'বর্ষার-উপন্যাস-নোট.pdf', category: 'document', folderName: 'পড়ার ঘর', sizeBytes: 1_450_000, dateIso: '2026-08-14', capturedLabelBn: '১৪ আগস্ট, ২০২৬', noteBn: 'বইয়ের প্রিয় লাইন ও পৃষ্ঠা নির্দেশিকা।', plateTone: 'brass' },
    { id: 'k-31', name: 'টিনের-চালে-বৃষ্টি.jpg', category: 'image', folderName: 'বর্ষা', sizeBytes: 5_600_000, dateIso: '2026-08-09', capturedLabelBn: '০৯ আগস্ট, ২০২৬', noteBn: 'জানালার গ্রিলে আটকে থাকা বৃষ্টির ফোঁটা।', plateTone: 'indigo' },
    { id: 'k-32', name: 'ডিজাইন-ব্যাকআপ-আগস্ট.zip', category: 'archive', folderName: 'কাজের খাতা', sizeBytes: 15_200_000, dateIso: '2026-08-03', capturedLabelBn: '০৩ আগস্ট, ২০২৬', noteBn: 'জামদানি গ্রিড ও কাঁথা প্যাটার্ন স্কেচ।', plateTone: 'slate' },

    // জুলাই ২০২৬ (বর্ষা)
    { id: 'k-33', name: 'আষাঢ়ের-প্রথম-বর্ষণ.mp4', category: 'video', folderName: 'বর্ষা', sizeBytes: 39_100_000, dateIso: '2026-07-28', capturedLabelBn: '২৮ জুলাই, ২০২৬', noteBn: 'কালো মেঘ জমে ওঠার টাইমল্যাপস।', starred: true, plateTone: 'indigo' },
    { id: 'k-34', name: 'পদ্মপুকুরের-সকাল.jpg', category: 'image', folderName: 'গ্রামবাংলা', sizeBytes: 9_800_000, dateIso: '2026-07-22', capturedLabelBn: '২২ জুলাই, ২০২৬', noteBn: 'ভেজা পদ্মপাতায় রুপালি জলের বিন্দু।', plateTone: 'teal' },
    { id: 'k-35', name: 'রাতের-বর্ষা-পিয়ানো.m4a', category: 'audio', folderName: 'গানের ঝাঁপি', sizeBytes: 12_300_000, dateIso: '2026-07-17', capturedLabelBn: '১৭ জুলাই, ২০২৬', noteBn: 'হালকা বৃষ্টির সাথে নরম সুর।', plateTone: 'indigo' },
    { id: 'k-36', name: 'বাড়ি-ডিজাইন-স্কেচ.pdf', category: 'document', folderName: 'কাজের খাতা', sizeBytes: 24_600_000, dateIso: '2026-07-12', capturedLabelBn: '১২ জুলাই, ২০২৬', noteBn: 'খোলা উঠান ও জলের চৌবাচ্চার নকশা।', plateTone: 'brass' },
    { id: 'k-37', name: 'জলঘর-ধারণা-নোট.pdf', category: 'document', folderName: 'লেখালিখি', sizeBytes: 760_000, dateIso: '2026-07-07', capturedLabelBn: '০৭ জুলাই, ২০২৬', noteBn: 'মেঘঝাঁপির আটটি স্থানের প্রথম রূপরেখা।', plateTone: 'shiuli' },
    { id: 'k-38', name: 'জুলাই-স্মৃতি-সংগ্রহ.zip', category: 'archive', folderName: 'সংগ্রহ', sizeBytes: 1_900_000, dateIso: '2026-07-02', capturedLabelBn: '০২ জুলাই, ২০২৬', noteBn: 'ছোট নোট ও প্রথম স্কেচের সংকলন।', plateTone: 'slate' },
  ];
}

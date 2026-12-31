import type { BengaliSeasonId } from './skyTheme.ts';
import { getTrashRemainingDays, TRASH_RETENTION_DAYS } from './trashHelpers.ts';

export type ShiuliWiltStage = 'fresh' | 'fading' | 'wilted';

export interface ShiuliWiltState {
  remainingDays: number;
  freshness: number; // 1 = freshly fallen, 0 = about to blow away
  stage: ShiuliWiltStage;
  stageLabelBn: string;
  petalOpacity: number;
  petalColor: string;
  stemColor: string;
  tiltDeg: number;
}

export interface ShiuliBlossomPlacement extends ShiuliWiltState {
  id: string;
  name: string;
  kind: 'file' | 'folder';
  xPct: number; // 10..90 across the tree ground
  yPct: number; // 62..90 in the lower ground band
  scale: number;
  delaySec: number;
}

function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Computes how fresh or wilted a fallen শিউলি blossom is across the 30-day trash window.
 */
export function computeShiuliWiltState(
  trashedAt: Date | string | null | undefined,
  now: Date = new Date(),
  retentionDays: number = TRASH_RETENTION_DAYS
): ShiuliWiltState {
  const remainingDays = getTrashRemainingDays(trashedAt, now, retentionDays);
  const freshness = Math.max(0, Math.min(1, remainingDays / Math.max(1, retentionDays)));

  if (freshness >= 0.65) {
    return {
      remainingDays,
      freshness: Number(freshness.toFixed(3)),
      stage: 'fresh',
      stageLabelBn: 'সদ্য ঝরা',
      petalOpacity: 0.96,
      petalColor: '#F6F1E7',
      stemColor: '#F0803C',
      tiltDeg: 0,
    };
  }
  if (freshness >= 0.28) {
    return {
      remainingDays,
      freshness: Number(freshness.toFixed(3)),
      stage: 'fading',
      stageLabelBn: 'ম্লান হচ্ছে',
      petalOpacity: 0.74,
      petalColor: '#E2D8C7',
      stemColor: '#C97B48',
      tiltDeg: 14,
    };
  }
  return {
    remainingDays,
    freshness: Number(freshness.toFixed(3)),
    stage: 'wilted',
    stageLabelBn: 'শুকিয়ে এসেছে',
    petalOpacity: 0.48,
    petalColor: '#B8AE9E',
    stemColor: '#8B6244',
    tiltDeg: 28,
  };
}

/**
 * Places trashed files/folders deterministically as fallen শিউলি blossoms under the tree.
 */
export function layoutShiuliBlossoms(
  items: Array<{ id: string; name: string; kind: 'file' | 'folder'; trashedAt?: Date | string | null }>,
  now: Date = new Date(),
  maxVisible = 28
): ShiuliBlossomPlacement[] {
  return items.slice(0, maxVisible).map((item, idx) => {
    const seed = hashString(item.id);
    const wilt = computeShiuliWiltState(item.trashedAt, now);
    // Spread softly left-to-right across the grass under the canopy without crowding the trunk center
    const normX = ((seed % 1000) / 1000) * 76 + 12;
    const normY = (((seed >>> 10) % 1000) / 1000) * 24 + 66;
    const scale = item.kind === 'folder' ? 1.18 : 0.88 + ((seed >>> 20) % 24) / 100;
    const tiltSign = (seed & 1) === 0 ? 1 : -1;
    return {
      id: item.id,
      name: item.name,
      kind: item.kind,
      ...wilt,
      tiltDeg: (wilt.tiltDeg + ((seed >>> 4) % 18)) * tiltSign,
      xPct: Number(normX.toFixed(2)),
      yPct: Number(normY.toFixed(2)),
      scale: Number(scale.toFixed(2)),
      delaySec: Number(((idx % 6) * 0.45).toFixed(2)),
    };
  });
}

export interface RiverBankTheme {
  weatherLabelBn: string;
  bankColorNight: string;
  bankColorDay: string;
  skyTopNight: string;
  skyBottomNight: string;
  waterColorNight: string;
  lanternGlow: string;
  weatherKind: 'rain' | 'kash' | 'mist' | 'petals' | 'heat' | 'clear';
}

export function getRiverBankTheme(seasonId: BengaliSeasonId | 'all'): RiverBankTheme {
  switch (seasonId) {
    case 'grishma':
      return {
        weatherLabelBn: 'গ্রীষ্মের তপ্ত আলো ও শান্ত দুপুর',
        bankColorNight: '#2B241E',
        bankColorDay: '#CBB89D',
        skyTopNight: '#121933',
        skyBottomNight: '#3A2E33',
        waterColorNight: '#132B3D',
        lanternGlow: '#F0803C',
        weatherKind: 'heat',
      };
    case 'barsha':
      return {
        weatherLabelBn: 'বর্ষার রিমঝিম বৃষ্টি ও ভরা নদী',
        bankColorNight: '#10242A',
        bankColorDay: '#8EA69B',
        skyTopNight: '#0B1026',
        skyBottomNight: '#153447',
        waterColorNight: '#102B3F',
        lanternGlow: '#5FC9BC',
        weatherKind: 'rain',
      };
    case 'sharat':
      return {
        weatherLabelBn: 'শরতের নীল আকাশ ও দুলে ওঠা কাশফুল',
        bankColorNight: '#1B253A',
        bankColorDay: '#CFC9BE',
        skyTopNight: '#0F1B3B',
        skyBottomNight: '#2A4369',
        waterColorNight: '#163552',
        lanternGlow: '#F6F1E7',
        weatherKind: 'kash',
      };
    case 'hemanta':
      return {
        weatherLabelBn: 'হেমন্তের পাকা ধান ও সোনালি কুয়াশা',
        bankColorNight: '#2A251C',
        bankColorDay: '#CEBF96',
        skyTopNight: '#0F152D',
        skyBottomNight: '#342B2D',
        waterColorNight: '#132A3C',
        lanternGlow: '#C9A45C',
        weatherKind: 'mist',
      };
    case 'sheet':
      return {
        weatherLabelBn: 'পৌষের ভোরের কুয়াশা ও স্থির জল',
        bankColorNight: '#1A2434',
        bankColorDay: '#C2C9D4',
        skyTopNight: '#0B1026',
        skyBottomNight: '#1D2C44',
        waterColorNight: '#0F2238',
        lanternGlow: '#8C9EFF',
        weatherKind: 'mist',
      };
    case 'basanta':
      return {
        weatherLabelBn: 'বসন্তের দক্ষিণ হাওয়া ও ঝরে পড়া ফুল',
        bankColorNight: '#272030',
        bankColorDay: '#D6C2C4',
        skyTopNight: '#111734',
        skyBottomNight: '#312642',
        waterColorNight: '#142942',
        lanternGlow: '#F0803C',
        weatherKind: 'petals',
      };
    case 'all':
    default:
      return {
        weatherLabelBn: 'ষড়ঋতুর প্রবহমান স্মৃতির নদী',
        bankColorNight: '#152538',
        bankColorDay: '#BFC9CE',
        skyTopNight: '#0B1026',
        skyBottomNight: '#162F4A',
        waterColorNight: '#10233A',
        lanternGlow: '#C9A45C',
        weatherKind: 'clear',
      };
  }
}

export function extractMemoryYears(dates: Date[]): number[] {
  const set = new Set<number>();
  for (const dt of dates) {
    const y = dt.getFullYear();
    if (Number.isFinite(y) && y >= 1970 && y <= 2100) set.add(y);
  }
  return Array.from(set).sort((a, b) => b - a);
}

/**
 * Marks memories that have drifted past at least one full year (tiny paper-boat emblem).
 */
export function isOneYearAnniversary(date: Date, now: Date = new Date()): boolean {
  const ageDays = (now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays >= 365;
}

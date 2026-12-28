import type { FileItem } from '../types/cloud';

export type SkySeason = 'monsoon' | 'autumn' | 'amber' | 'dawn';

export interface SkySeasonPreset {
  id: SkySeason;
  label: string;
  subtitle: string;
  swatch: string;
}

export const SKY_SEASON_PRESETS: SkySeasonPreset[] = [
  {
    id: 'monsoon',
    label: 'বর্ষা',
    subtitle: 'নীল-সজল মেঘলা আকাশ',
    swatch: '#4FD1B8',
  },
  {
    id: 'autumn',
    label: 'শরৎ',
    subtitle: 'স্বচ্ছ নীলাকাশ ও কাশফুল',
    swatch: '#7FA5F8',
  },
  {
    id: 'amber',
    label: 'হেমন্ত',
    subtitle: 'সোনালি রোদ ও শান্ত সন্ধ্যা',
    swatch: '#E6C17A',
  },
  {
    id: 'dawn',
    label: 'ভোরের কুয়াশা',
    subtitle: 'কোমল পদ্ম ও স্নিগ্ধ বাতাস',
    swatch: '#E58A9E',
  },
];

export type GardenStage = 'seed' | 'sprout' | 'sapling' | 'evergreen';

export interface GardenStageMeta {
  stage: GardenStage;
  label: string;
  score: number;
  note: string;
}

/**
 * Computes a gentle Digital Garden maturity stage for a file from its real metadata.
 * Rewards curation (folder, tags, description, star) rather than raw size.
 */
export function computeGardenStage(file: FileItem): GardenStageMeta {
  let score = 0;
  if (file.folderId) score += 1;
  if (file.tags && file.tags.length > 0) score += 1;
  if (file.description && file.description.trim().length > 0) score += 1;
  if (file.starred) score += 2;
  if (file.size > 0 && file.updatedAt.getTime() > file.createdAt.getTime() + 60_000) {
    score += 1;
  }

  if (score >= 4) {
    return {
      stage: 'evergreen',
      label: 'মহীরুহ',
      score,
      note: 'সুসজ্জিত ও চিরসবুজ স্মৃতি',
    };
  }
  if (score >= 2) {
    return {
      stage: 'sapling',
      label: 'চারা',
      score,
      note: 'ট্যাগ বা খোপে বেড়ে উঠছে',
    };
  }
  if (score === 1) {
    return {
      stage: 'sprout',
      label: 'অঙ্কুর',
      score,
      note: 'প্রাথমিকভাবে সাজানো হয়েছে',
    };
  }
  return {
    stage: 'seed',
    label: 'বীজ',
    score,
    note: 'ট্যাগ বা বিবরণ যোগ করে বড় করুন',
  };
}

export interface GardenSummary {
  seed: number;
  sprout: number;
  sapling: number;
  evergreen: number;
  totalActive: number;
}

export function summarizeGarden(files: FileItem[]): GardenSummary {
  const summary: GardenSummary = {
    seed: 0,
    sprout: 0,
    sapling: 0,
    evergreen: 0,
    totalActive: 0,
  };
  for (const file of files) {
    if (file.trashed) continue;
    summary.totalActive += 1;
    const { stage } = computeGardenStage(file);
    summary[stage] += 1;
  }
  return summary;
}

/**
 * Picks a random non-trashed file for serendipitous "Random Walk" exploration.
 * Optionally avoids repeating the immediately preceding file when >1 file exists.
 */
export function pickRandomWalkFile(
  files: FileItem[],
  excludeId?: string,
  rng: () => number = Math.random
): FileItem | null {
  const active = files.filter((f) => !f.trashed);
  if (active.length === 0) return null;
  if (active.length === 1) return active[0];
  const pool = excludeId ? active.filter((f) => f.id !== excludeId) : active;
  const list = pool.length > 0 ? pool : active;
  const rawIdx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * list.length);
  return list[rawIdx] || list[0];
}

export function formatTimerClockBn(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  const padded = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const digits = '০১২৩৪৫৬৭৮৯';
  return padded.replace(/\d/g, (d) => digits[Number(d)]);
}

/**
 * Computes the current phase of a calm 4-7-8 breathing cadence from elapsed seconds.
 */
export function getBreathPhase(elapsedSeconds: number): {
  label: string;
  phase: 'inhale' | 'hold' | 'exhale';
  progress: number;
  remaining: number;
} {
  const cycle = 19; // 4s inhale + 7s hold + 8s exhale
  const t = ((elapsedSeconds % cycle) + cycle) % cycle;
  if (t < 4) {
    return {
      label: 'ধীরে শ্বাস নিন',
      phase: 'inhale',
      progress: t / 4,
      remaining: Math.ceil(4 - t),
    };
  }
  if (t < 11) {
    return {
      label: 'শান্তভাবে ধরে রাখুন',
      phase: 'hold',
      progress: (t - 4) / 7,
      remaining: Math.ceil(11 - t),
    };
  }
  return {
    label: 'ধীরে ছেড়ে দিন',
    phase: 'exhale',
    progress: (t - 11) / 8,
    remaining: Math.ceil(19 - t),
  };
}

export function readStoredSkySeason(): SkySeason {
  try {
    const raw = localStorage.getItem('meghjhanpi_sky_season');
    if (raw && SKY_SEASON_PRESETS.some((p) => p.id === raw)) {
      return raw as SkySeason;
    }
  } catch {
    // ignore storage errors
  }
  return 'monsoon';
}

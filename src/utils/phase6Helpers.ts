import type { FileCategory, FileItem, StorageStats, UploadTask } from '../types/cloud';
import { BENGALI_SEASONS, getBengaliSeason, type BengaliSeasonId, type BengaliSeasonMeta } from './skyTheme';
import { CATEGORY_LABELS_BN } from './formatBn';
import { findDuplicateGroups, type DuplicateGroup } from './storageHubHelpers';
import { toBengaliDigits } from './phoneHelpers';

export type RiverZoomLevel = 'year' | 'month' | 'day';

export interface SeasonRiverBucket {
  id: string;
  labelBn: string;
  subLabelBn: string;
  season: BengaliSeasonMeta;
  sortKey: number;
  totalBytes: number;
  items: FileItem[];
}

export interface SeasonCountSummary {
  season: BengaliSeasonMeta;
  count: number;
  bytes: number;
}

const BN_MONTH_NAMES = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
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

export function getFileMemoryDate(file: FileItem): Date {
  return file.capturedAt || file.createdAt;
}

export function summarizeSeasonCounts(files: FileItem[]): SeasonCountSummary[] {
  const active = files.filter((f) => !f.trashed);
  const map = new Map<BengaliSeasonId, { count: number; bytes: number }>();
  for (const s of BENGALI_SEASONS) map.set(s.id, { count: 0, bytes: 0 });
  for (const f of active) {
    const season = getBengaliSeason(getFileMemoryDate(f));
    const entry = map.get(season.id);
    if (entry) {
      entry.count += 1;
      entry.bytes += f.size;
    }
  }
  return BENGALI_SEASONS.map((season) => ({
    season,
    count: map.get(season.id)?.count || 0,
    bytes: map.get(season.id)?.bytes || 0,
  }));
}

export function buildSeasonRiverBuckets(
  files: FileItem[],
  zoom: RiverZoomLevel,
  seasonFilter: BengaliSeasonId | 'all' = 'all'
): SeasonRiverBucket[] {
  const active = files.filter((f) => {
    if (f.trashed) return false;
    if (seasonFilter === 'all') return true;
    return getBengaliSeason(getFileMemoryDate(f)).id === seasonFilter;
  });

  const buckets = new Map<string, SeasonRiverBucket>();

  for (const file of active) {
    const dt = getFileMemoryDate(file);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const d = dt.getDate();
    const season = getBengaliSeason(dt);

    let id: string;
    let labelBn: string;
    let subLabelBn: string;
    let sortKey: number;

    if (zoom === 'year') {
      id = `y-${y}-${season.id}`;
      labelBn = `${season.nameBn} · ${toBengaliDigits(y)}`;
      subLabelBn = season.monthsBn;
      sortKey = new Date(y, m, 1).getTime();
    } else if (zoom === 'month') {
      id = `m-${y}-${String(m + 1).padStart(2, '0')}`;
      labelBn = `${BN_MONTH_NAMES[m]} ${toBengaliDigits(y)}`;
      subLabelBn = `${season.nameBn} · ${season.moodBn}`;
      sortKey = new Date(y, m, 1).getTime();
    } else {
      id = `d-${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      labelBn = `${toBengaliDigits(d)} ${BN_MONTH_NAMES[m]} ${toBengaliDigits(y)}`;
      subLabelBn = `${season.nameBn} · ${season.moodBn}`;
      sortKey = new Date(y, m, d).getTime();
    }

    const existing = buckets.get(id);
    if (existing) {
      existing.items.push(file);
      existing.totalBytes += file.size;
      if (sortKey > existing.sortKey) existing.sortKey = sortKey;
    } else {
      buckets.set(id, {
        id,
        labelBn,
        subLabelBn,
        season,
        sortKey,
        totalBytes: file.size,
        items: [file],
      });
    }
  }

  return [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      items: [...bucket.items].sort(
        (a, b) => getFileMemoryDate(b).getTime() - getFileMemoryDate(a).getTime()
      ),
    }))
    .sort((a, b) => b.sortKey - a.sortKey);
}

/**
 * Brightens recent files into stronger star opacity/luminance (0.42..1.0).
 */
export function computeStarBrightness(date: Date, now: Date = new Date()): number {
  const ageDays = Math.max(0, (now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  // Exponential falloff with floor so old memories remain softly visible stars
  const value = 0.42 + 0.58 * Math.exp(-ageDays / 45);
  return Math.max(0.42, Math.min(1, Number(value.toFixed(3))));
}

/**
 * Logarithmic star size scaling for 2D constellation sky map.
 */
export function computeStarRadius(sizeBytes: number): number {
  const kb = Math.max(1, sizeBytes / 1024);
  return Number(Math.min(15, Math.max(5.5, 5.5 + Math.log10(kb) * 2.1)).toFixed(2));
}

export interface CameraTransform2D {
  x: number;
  y: number;
  scale: number;
}

/**
 * Calculates SVG pan + scale so a target coordinate (targetX, targetY) flies to
 * the exact center of the viewBox (viewW x viewH).
 */
export function computeFlyToTransform2D(
  targetX: number,
  targetY: number,
  viewW = 1000,
  viewH = 620,
  zoom = 1.65
): CameraTransform2D {
  const clampedZoom = Math.max(0.65, Math.min(2.4, zoom));
  return {
    x: Number((viewW / 2 - targetX * clampedZoom).toFixed(2)),
    y: Number((viewH / 2 - targetY * clampedZoom).toFixed(2)),
    scale: Number(clampedZoom.toFixed(2)),
  };
}

export function findConstellationMatches<T extends { id: string; label: string; type: 'root' | 'folder' | 'file' }>(
  nodes: T[],
  query: string
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return nodes
    .filter((n) => n.type !== 'root' && n.label.toLowerCase().includes(q))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.label.localeCompare(b.label, 'bn');
    });
}

export interface FillingJhanpiLayer {
  category: FileCategory;
  labelBn: string;
  color: string;
  bytes: number;
  count: number;
  shareOfUsedPct: number;
  heightRatio: number; // share of the filled waterline (sums to 1 when non-empty)
  largestFiles: FileItem[];
  duplicateGroups: DuplicateGroup[];
  wastedBytes: number;
}

export const JHANPI_LAYER_ORDER: readonly FileCategory[] = [
  'image',
  'video',
  'audio',
  'document',
  'archive',
  'other',
] as const;

export const JHANPI_LAYER_COLORS: Record<FileCategory, string> = {
  image: '#62D6C5', // teal
  video: '#8C9EFF', // periwinkle
  audio: '#A78BFA', // soft violet
  document: '#EBC77C', // amber
  archive: '#D9AE6B', // warm gold
  other: '#8FA3C4', // slate mist
};

export interface FillingJhanpiData {
  totalFillRatio: number; // 0..1 visual water height inside vessel
  usedBytes: number;
  quotaBytes: number;
  usagePercent: number;
  layers: FillingJhanpiLayer[];
}

export function buildFillingJhanpiLayers(
  files: FileItem[],
  stats: StorageStats
): FillingJhanpiData {
  const active = files.filter((f) => !f.trashed);
  const allDuplicates = findDuplicateGroups(active);

  const rawLayers = JHANPI_LAYER_ORDER.map((category) => {
    const catFiles = active
      .filter((f) => f.category === category)
      .sort((a, b) => b.size - a.size);
    const bytesFromFiles = catFiles.reduce((s, f) => s + f.size, 0);
    const bytes = bytesFromFiles > 0 ? bytesFromFiles : stats.byCategory[category]?.bytes || 0;
    const count = catFiles.length > 0 ? catFiles.length : stats.byCategory[category]?.count || 0;
    const dupGroups = allDuplicates.filter((g) => g.files[0]?.category === category);
    const wastedBytes = dupGroups.reduce((s, g) => s + g.wastedBytes, 0);
    return {
      category,
      labelBn: CATEGORY_LABELS_BN[category],
      color: JHANPI_LAYER_COLORS[category],
      bytes,
      count,
      largestFiles: catFiles.slice(0, 6),
      duplicateGroups: dupGroups,
      wastedBytes,
    };
  }).filter((l) => l.bytes > 0 || l.count > 0);

  const totalLayerBytes = rawLayers.reduce((s, l) => s + l.bytes, 0);
  const usedBytes = Math.max(stats.usedBytes, totalLayerBytes);
  const quotaBytes = Math.max(1, stats.quotaBytes);
  const rawFill = Math.min(1, usedBytes / quotaBytes);
  // Keep a readable waterline (minimum 22% height) when any data exists so layers stay tappable
  const totalFillRatio = usedBytes <= 0 ? 0 : Math.max(0.22, rawFill);

  const layers: FillingJhanpiLayer[] = rawLayers.map((l) => {
    const ratio = totalLayerBytes > 0 ? l.bytes / totalLayerBytes : 1 / Math.max(1, rawLayers.length);
    return {
      ...l,
      shareOfUsedPct: totalLayerBytes > 0 ? Number(((l.bytes / totalLayerBytes) * 100).toFixed(1)) : 0,
      heightRatio: Number(ratio.toFixed(4)),
    };
  });

  return {
    totalFillRatio: Number(totalFillRatio.toFixed(4)),
    usedBytes,
    quotaBytes,
    usagePercent: stats.usagePercent,
    layers,
  };
}

export interface UploadShowerState {
  activeTasks: UploadTask[];
  activeCount: number;
  completedInBatch: number;
  totalInBatch: number;
  overallProgress: number; // 0..100
  isShowerMode: boolean; // true when >= 6 files are uploading together
  visibleDropTasks: UploadTask[];
}

export function computeUploadShowerState(tasks: UploadTask[], showerThreshold = 6): UploadShowerState {
  const activeTasks = tasks.filter((t) => t.status === 'uploading' || t.status === 'queued');
  const completedInBatch = tasks.filter((t) => t.status === 'completed').length;
  const totalInBatch = activeTasks.length + completedInBatch;

  const relevant = tasks.filter(
    (t) => t.status === 'uploading' || t.status === 'queued' || t.status === 'completed'
  );
  const totalBytes = relevant.reduce((sum, t) => sum + Math.max(0, t.totalBytes), 0);
  const transferredBytes = relevant.reduce(
    (sum, t) =>
      sum + (t.status === 'completed' ? Math.max(0, t.totalBytes) : Math.max(0, t.bytesTransferred)),
    0
  );

  let overallProgress = 0;
  if (totalBytes > 0) {
    overallProgress = Math.round(Math.min(100, (transferredBytes / totalBytes) * 100));
  } else if (totalInBatch > 0) {
    overallProgress = Math.round((completedInBatch / totalInBatch) * 100);
  }

  const isShowerMode = activeTasks.length >= showerThreshold || totalInBatch >= showerThreshold;
  const visibleDropTasks = activeTasks.slice(0, isShowerMode ? 12 : 6);

  return {
    activeTasks,
    activeCount: activeTasks.length,
    completedInBatch,
    totalInBatch,
    overallProgress,
    isShowerMode,
    visibleDropTasks,
  };
}

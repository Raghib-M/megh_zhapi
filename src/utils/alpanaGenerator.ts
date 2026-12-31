import type { FileCategory } from '../types/cloud';

export interface AlpanaFileInput {
  category: FileCategory;
  size: number;
  createdAt: Date | string;
  capturedAt?: Date | string | null;
}

export interface AlpanaTypeShare {
  category: FileCategory;
  labelBn: string;
  count: number;
  percent: number;
  colorNight: string;
  colorDay: string;
}

export interface AlpanaSpec {
  seed: number;
  petalCount: 6 | 8 | 10 | 12;
  innerRingCount: 1 | 2 | 3;
  dotCount: number;
  rotationDeg: number;
  sizeTier: 1 | 2 | 3;
  sizeLabelBn: string;
  ageBucket: 'new' | 'active' | 'archive';
  ageLabelBn: string;
  dominantCategory: FileCategory | 'empty';
  primaryColorNight: string;
  secondaryColorNight: string;
  primaryColorDay: string;
  secondaryColorDay: string;
  typeShares: AlpanaTypeShare[];
  totalFiles: number;
  totalBytes: number;
  isEmpty: boolean;
}

const CAT_ORDER: FileCategory[] = ['image', 'document', 'audio', 'video', 'archive', 'other'];

const CAT_META: Record<
  FileCategory,
  { labelBn: string; night: string; day: string; petals: 6 | 8 | 10 | 12 }
> = {
  image: { labelBn: 'ছবি', night: '#5FC9BC', day: '#187569', petals: 8 },
  document: { labelBn: 'নথি', night: '#C9A45C', day: '#8D6720', petals: 6 },
  audio: { labelBn: 'অডিও', night: '#8C9EFF', day: '#3B4FBB', petals: 10 },
  video: { labelBn: 'ভিডিও', night: '#F0803C', day: '#BA4D12', petals: 12 },
  archive: { labelBn: 'আর্কাইভ', night: '#C9A45C', day: '#6E521C', petals: 6 },
  other: { labelBn: 'অন্যান্য', night: '#F6F1E7', day: '#3B4254', petals: 8 },
};

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function bnNum(n: number): string {
  return String(Math.round(n)).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/** Deterministic FNV-1a 32-bit hash for reproducible আলপনা geometry. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function toTimestamp(value: Date | string | null | undefined): number {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Generates a unique, deterministic Bengali আলপনা emblem specification
 * from a folder's ID, file type mix, total byte size, and age.
 * Identical folder contents always produce the exact same pattern.
 */
export function generateFolderAlpana(
  folderId: string,
  filesInFolder: AlpanaFileInput[],
  referenceNowMs: number = Date.now()
): AlpanaSpec {
  const count = filesInFolder.length;
  if (count === 0) {
    const emptySeed = fnv1a(`empty:${folderId}`);
    return {
      seed: emptySeed,
      petalCount: 6,
      innerRingCount: 1,
      dotCount: 12,
      rotationDeg: emptySeed % 30,
      sizeTier: 1,
      sizeLabelBn: 'খালি খোপ',
      ageBucket: 'new',
      ageLabelBn: 'নতুন',
      dominantCategory: 'empty',
      primaryColorNight: '#C9A45C',
      secondaryColorNight: '#F6F1E7',
      primaryColorDay: '#8D6720',
      secondaryColorDay: '#141B2D',
      typeShares: [],
      totalFiles: 0,
      totalBytes: 0,
      isEmpty: true,
    };
  }

  const counts: Record<FileCategory, number> = {
    image: 0,
    document: 0,
    audio: 0,
    video: 0,
    archive: 0,
    other: 0,
  };

  let totalBytes = 0;
  let oldestMs = Number.POSITIVE_INFINITY;

  for (const file of filesInFolder) {
    counts[file.category] = (counts[file.category] || 0) + 1;
    totalBytes += Math.max(0, file.size || 0);
    const ts = toTimestamp(file.capturedAt || file.createdAt);
    if (ts > 0 && ts < oldestMs) oldestMs = ts;
  }

  const sizeTier: 1 | 2 | 3 =
    totalBytes < 10 * 1024 * 1024 ? 1 : totalBytes < 100 * 1024 * 1024 ? 2 : 3;
  const sizeLabelBn = sizeTier === 1 ? 'হালকা' : sizeTier === 2 ? 'মাঝারি' : 'সমৃদ্ধ';

  const ageDays = Number.isFinite(oldestMs)
    ? Math.max(0, (referenceNowMs - oldestMs) / (1000 * 60 * 60 * 24))
    : 0;
  const ageBucket: 'new' | 'active' | 'archive' =
    ageDays < 45 ? 'new' : ageDays < 240 ? 'active' : 'archive';
  const ageLabelBn =
    ageBucket === 'new' ? 'নতুন' : ageBucket === 'active' ? 'চলমান' : 'পুরোনো';

  // Deterministic sorted share breakdown
  const presentCats = CAT_ORDER.filter((cat) => counts[cat] > 0).sort(
    (a, b) => counts[b] - counts[a] || CAT_ORDER.indexOf(a) - CAT_ORDER.indexOf(b)
  );
  const dominantCategory = presentCats[0] ?? 'other';
  const secondaryCategory = presentCats[1] ?? dominantCategory;

  let pctAllocated = 0;
  const typeShares: AlpanaTypeShare[] = presentCats.map((cat, idx) => {
    const isLast = idx === presentCats.length - 1;
    const rawPct = Math.round((counts[cat] / count) * 100);
    const percent = isLast ? Math.max(1, 100 - pctAllocated) : rawPct;
    pctAllocated += percent;
    return {
      category: cat,
      labelBn: CAT_META[cat].labelBn,
      count: counts[cat],
      percent,
      colorNight: CAT_META[cat].night,
      colorDay: CAT_META[cat].day,
    };
  });

  // Hash canonical summary so input order never changes the আলপনা
  const mixSignature = CAT_ORDER.map((c) => `${c}:${counts[c]}`).join(',');
  const seed = fnv1a(`${folderId}|${mixSignature}|tier:${sizeTier}|age:${ageBucket}`);

  const petalCount = CAT_META[dominantCategory].petals;
  const dotCount = Math.min(24, 12 + sizeTier * 2 + (presentCats.length - 1) * 2 + (ageBucket === 'archive' ? 4 : ageBucket === 'active' ? 2 : 0));
  const rotationDeg = (seed % 360) * 0.25; // subtle unique orientation (0..90 deg)

  return {
    seed,
    petalCount,
    innerRingCount: sizeTier,
    dotCount,
    rotationDeg: Math.round(rotationDeg * 10) / 10,
    sizeTier,
    sizeLabelBn,
    ageBucket,
    ageLabelBn,
    dominantCategory,
    primaryColorNight: CAT_META[dominantCategory].night,
    secondaryColorNight:
      secondaryCategory === dominantCategory ? '#F6F1E7' : CAT_META[secondaryCategory].night,
    primaryColorDay: CAT_META[dominantCategory].day,
    secondaryColorDay:
      secondaryCategory === dominantCategory ? '#141B2D' : CAT_META[secondaryCategory].day,
    typeShares,
    totalFiles: count,
    totalBytes,
    isEmpty: false,
  };
}

export function describeAlpanaBn(spec: AlpanaSpec): string {
  if (spec.isEmpty) return 'খালি খোপের শান্ত আলপনা';
  const top = spec.typeShares
    .slice(0, 2)
    .map((s) => `${s.labelBn} ${bnNum(s.percent)}%`)
    .join(', ');
  return `${bnNum(spec.petalCount)} পাপড়ির ${spec.ageLabelBn} আলপনা · ${spec.sizeLabelBn} সংগ্রহ (${top})`;
}

import type {
  EnvPoolStatus,
  FileCategory,
  FileItem,
  Folder,
  PoolRoutingRule,
  StoragePool,
  StoragePoolProvider,
  StorageStats,
} from '../types/cloud';

export interface ProviderMeta {
  id: StoragePoolProvider;
  label: string;
  shortLabel: string;
  freeQuotaGb: number;
  cardFree: boolean;
  s3Compatible: boolean;
  color: string;
  envPrefixHint?: string;
  description: string;
  setupSteps: string[];
}

export const STORAGE_PROVIDERS: ProviderMeta[] = [
  {
    id: 'backblaze_b2',
    label: 'Backblaze B2 (একাধিক অ্যাকাউন্ট)',
    shortLabel: 'Backblaze B2',
    freeQuotaGb: 10,
    cardFree: true,
    s3Compatible: true,
    color: '#7FA5F8',
    envPrefixHint: 'B2_POOL_2',
    description: 'কোনো ডুয়াল-কারেন্সি কার্ড লাগে না। আলাদা ইমেইলে একাধিক অ্যাকাউন্ট খুলে প্রতিটিতে ১০ জিবি ফ্রি যোগ করুন।',
    setupSteps: [
      'নতুন ইমেইলে backblaze.com-এ ফ্রি B2 অ্যাকাউন্ট খুলুন।',
      'একটি Private Bucket এবং Application Key (Read & Write) তৈরি করুন।',
      'Cloudflare Pages → Settings → Environment variables-এ নিচের নামগুলো যোগ করে Retry deployment দিন।',
    ],
  },
  {
    id: 'google_drive',
    label: 'Google Drive',
    shortLabel: 'Google Drive',
    freeQuotaGb: 15,
    cardFree: true,
    s3Compatible: false,
    color: '#4FD1B8',
    description: 'প্রতিটি গুগল অ্যাকাউন্টে ১৫ জিবি ফ্রি। বড় ভিডিও, ব্যাকআপ ও শেয়ারড ফোল্ডার লিংক এখানে সাজিয়ে রাখুন।',
    setupSteps: [
      'Google Drive-এ আলাদা ফোল্ডার (যেমন: Meghjhanpi-Backup) তৈরি করুন।',
      'ফোল্ডার লিংকটি কপি করে নিচের ঘরে পেস্ট করে পুল হিসেবে সংরক্ষণ করুন।',
      'যেকোনো সময় এক ক্লিকে সরাসরি ওই ড্রাইভ ফোল্ডারে যেতে পারবেন।',
    ],
  },
  {
    id: 'mega',
    label: 'MEGA Cloud',
    shortLabel: 'MEGA',
    freeQuotaGb: 20,
    cardFree: true,
    s3Compatible: false,
    color: '#E58A9E',
    description: 'কার্ড ছাড়াই ২০ জিবি ফ্রি এনক্রিপ্টেড ক্লাউড স্টোরেজ — ব্যক্তিগত ছবি ও ডকুমেন্ট ব্যাকআপের জন্য দারুণ।',
    setupSteps: [
      'mega.nz-এ ফ্রি অ্যাকাউন্ট খুলে একটি ডেডিকেটেড ফোল্ডার তৈরি করুন।',
      'ফোল্ডার বা অ্যাকাউন্ট লিংক এখানে সংরক্ষণ করে পুলের কোটা ও ধরন সেট করুন।',
    ],
  },
  {
    id: 'cloudflare_r2',
    label: 'Cloudflare R2',
    shortLabel: 'Cloudflare R2',
    freeQuotaGb: 10,
    cardFree: false,
    s3Compatible: true,
    color: '#E6C17A',
    envPrefixHint: 'R2',
    description: 'মাসে ১০ জিবি ফ্রি ও শূন্য ডাউনলোড খরচ (Zero Egress), তবে অ্যাক্টিভেট করতে ডুয়াল-কারেন্সি কার্ড লাগে।',
    setupSteps: [
      'Cloudflare Dashboard → R2-এ বাকেট ও API Token তৈরি করুন।',
      'Cloudflare Pages → Settings-এ R2_KEY_ID, R2_APPLICATION_KEY, R2_BUCKET_NAME, R2_ENDPOINT যোগ করুন।',
    ],
  },
  {
    id: 'proton_drive',
    label: 'Proton Drive (শুধু লিংক)',
    shortLabel: 'Proton Drive',
    freeQuotaGb: 5,
    cardFree: true,
    s3Compatible: false,
    color: '#A78BFA',
    description: 'কোনো পাবলিক ওয়েব API না থাকায় এটি শুধুমাত্র সেভড লিংক হিসেবে থাকে। কার্ড ছাড়াই ৫ জিবি এনক্রিপ্টেড ফোল্ডার লিংক এখানে সাজিয়ে রাখুন।',
    setupSteps: [
      'drive.proton.me-এ ফ্রি অ্যাকাউন্ট খুলে ফোল্ডার সাজিয়ে নিন।',
      'এখানে শুধু লিংক ও কোটা সংরক্ষণ করুন (সরাসরি API সংযোগ নেই)।',
    ],
  },
  {
    id: 'mediafire',
    label: 'MediaFire',
    shortLabel: 'MediaFire',
    freeQuotaGb: 10,
    cardFree: true,
    s3Compatible: false,
    color: '#38BDF8',
    description: 'কার্ড ছাড়াই ১০ জিবি ফ্রি ও দ্রুত সরাসরি ডাউনলোড লিংক শেয়ার করার সুবিধা।',
    setupSteps: [
      'mediafire.com-এ ফ্রি অ্যাকাউন্ট খুলে আপনার ফোল্ডার তৈরি করুন।',
      'দ্রুত অ্যাক্সেসের জন্য ফোল্ডার লিংকটি এই পুলে যুক্ত করুন।',
    ],
  },
  {
    id: 'github_releases',
    label: 'GitHub Releases',
    shortLabel: 'GitHub',
    freeQuotaGb: 2,
    cardFree: true,
    s3Compatible: false,
    color: '#94A4BE',
    description: 'কার্ড ছাড়াই আর্কাইভ, সফটওয়্যার বা বড় ZIP ফাইল (প্রতিটি ২ জিবি পর্যন্ত) রিলেজ অ্যাসেট হিসেবে রাখা যায়।',
    setupSteps: [
      'একটি GitHub রিপোজিটরি খুলে Releases সেকশনে ফাইল আপলোড করুন।',
      'রিপো বা রিলেজ পেজের লিংক এখানে সেভ করে রাখুন।',
    ],
  },
  {
    id: 'custom_s3',
    label: 'Custom S3 / MinIO / Wasabi',
    shortLabel: 'Custom S3',
    freeQuotaGb: 10,
    cardFree: true,
    s3Compatible: true,
    color: '#34D399',
    envPrefixHint: 'S3_POOL_2',
    description: 'নিজস্ব MinIO, Oracle Cloud, Wasabi বা যেকোনো S3-কম্প্যাটিবল স্টোরেজ সার্ভার যুক্ত করুন।',
    setupSteps: [
      'আপনার S3 বাকেট, এন্ডপয়েন্ট এবং অ্যাক্সেস কী প্রস্তুত রাখুন।',
      'সার্ভার-সাইড ভ্যারিয়েবলে (কখনোই ব্রাউজারে নয়) কী-গুলো যোগ করুন।',
    ],
  },
  {
    id: 'webdav',
    label: 'WebDAV / Nextcloud',
    shortLabel: 'WebDAV',
    freeQuotaGb: 5,
    cardFree: true,
    s3Compatible: false,
    color: '#F472B6',
    description: 'Koofr, Nextcloud বা নিজস্ব হোম সার্ভারের WebDAV স্টোরেজ এখানে যুক্ত ও ট্র্যাক করুন।',
    setupSteps: [
      'আপনার Nextcloud/Koofr ফোল্ডারের নিরাপদ HTTPS লিংক কপি করুন।',
      'নীচে পুল হিসেবে যুক্ত করে রাউটিং নিয়ম নির্ধারণ করুন।',
    ],
  },
];

export const ROUTING_RULE_LABELS: Record<PoolRoutingRule, string> = {
  all: 'সব ধরনের ফাইল',
  image: 'ছবি ও গ্যালারি',
  video: 'ভিডিও ও বড় মিডিয়া',
  document: 'ডকুমেন্ট ও PDF',
  audio: 'অডিও ও রেকর্ডিং',
  archive: 'আর্কাইভ ও ZIP',
  backup: 'ব্যাকআপ ও কপি',
};

export function getProviderMeta(provider: StoragePoolProvider): ProviderMeta {
  return STORAGE_PROVIDERS.find((p) => p.id === provider) || STORAGE_PROVIDERS[0];
}

export function isSafeExternalUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildEnvSnippet(envPrefix: string, provider: StoragePoolProvider): string {
  const safePrefix = (envPrefix || (provider === 'cloudflare_r2' ? 'R2' : 'B2_POOL_2'))
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .slice(0, 24);
  const endpointExample =
    provider === 'cloudflare_r2'
      ? 'https://<ACCOUNT_ID>.r2.cloudflarestorage.com'
      : 's3.us-west-004.backblazeb2.com';
  return [
    `${safePrefix}_KEY_ID=<your-key-id>`,
    `${safePrefix}_APPLICATION_KEY=<your-secret-key>`,
    `${safePrefix}_BUCKET_NAME=<your-bucket-name>`,
    `${safePrefix}_ENDPOINT=${endpointExample}`,
  ].join('\n');
}

export interface CapacitySummary {
  primaryQuotaBytes: number;
  extraConfiguredBytes: number;
  plannedExternalBytes: number;
  totalCombinedBytes: number;
  activePoolCount: number;
  totalPoolCount: number;
}

export function computeCombinedCapacity(
  primaryQuotaBytes: number,
  pools: StoragePool[],
  envPools: EnvPoolStatus[]
): CapacitySummary {
  const envConfiguredPrefixes = new Set(envPools.filter((e) => e.configured).map((e) => e.prefix.toUpperCase()));
  let extraConfiguredBytes = 0;
  let plannedExternalBytes = 0;
  let activePoolCount = 1; // Primary pool

  for (const pool of pools) {
    if (!pool.enabled) continue;
    const isEnvReady = pool.envPrefix && envConfiguredPrefixes.has(pool.envPrefix.toUpperCase());
    if (isEnvReady) {
      extraConfiguredBytes += pool.quotaBytes;
      activePoolCount += 1;
    } else {
      plannedExternalBytes += pool.quotaBytes;
    }
  }

  return {
    primaryQuotaBytes,
    extraConfiguredBytes,
    plannedExternalBytes,
    totalCombinedBytes: primaryQuotaBytes + extraConfiguredBytes + plannedExternalBytes,
    activePoolCount,
    totalPoolCount: pools.filter((p) => p.enabled).length + 1,
  };
}

export interface SizeBucket {
  label: string;
  count: number;
  bytes: number;
  color: string;
}

export function computeSizeBuckets(files: FileItem[]): SizeBucket[] {
  const active = files.filter((f) => !f.trashed);
  const buckets: SizeBucket[] = [
    { label: '< ১০০ KB', count: 0, bytes: 0, color: '#4FD1B8' },
    { label: '১০০ KB–১ MB', count: 0, bytes: 0, color: '#7FA5F8' },
    { label: '১–১০ MB', count: 0, bytes: 0, color: '#E6C17A' },
    { label: '১০–৫০ MB', count: 0, bytes: 0, color: '#B998F7' },
    { label: '৫০ MB+', count: 0, bytes: 0, color: '#E58A9E' },
  ];
  for (const f of active) {
    if (f.size < 100 * 1024) {
      buckets[0].count++;
      buckets[0].bytes += f.size;
    } else if (f.size < 1024 * 1024) {
      buckets[1].count++;
      buckets[1].bytes += f.size;
    } else if (f.size < 10 * 1024 * 1024) {
      buckets[2].count++;
      buckets[2].bytes += f.size;
    } else if (f.size < 50 * 1024 * 1024) {
      buckets[3].count++;
      buckets[3].bytes += f.size;
    } else {
      buckets[4].count++;
      buckets[4].bytes += f.size;
    }
  }
  return buckets;
}

export interface TimelinePoint {
  dateKey: string;
  label: string;
  count: number;
  bytes: number;
  kb: number;
}

export function computeUploadTimeline(files: FileItem[], days = 14, now = new Date()): TimelinePoint[] {
  const active = files.filter((f) => !f.trashed);
  const map = new Map<string, { count: number; bytes: number }>();
  const points: TimelinePoint[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short' });
    map.set(key, { count: 0, bytes: 0 });
    points.push({ dateKey: key, label, count: 0, bytes: 0, kb: 0 });
  }

  for (const f of active) {
    const key = f.createdAt.toISOString().slice(0, 10);
    const entry = map.get(key);
    if (entry) {
      entry.count += 1;
      entry.bytes += f.size;
    }
  }

  return points.map((p) => {
    const entry = map.get(p.dateKey) || { count: 0, bytes: 0 };
    return {
      ...p,
      count: entry.count,
      bytes: entry.bytes,
      kb: Number((entry.bytes / 1024).toFixed(1)),
    };
  });
}

export interface DuplicateGroup {
  key: string;
  label: string;
  files: FileItem[];
  wastedBytes: number;
}

export function findDuplicateGroups(files: FileItem[]): DuplicateGroup[] {
  const active = files.filter((f) => !f.trashed);
  const byKey = new Map<string, FileItem[]>();

  for (const f of active) {
    const key = f.checksum ? `sha:${f.checksum}:${f.size}` : `name:${f.name.trim().toLowerCase()}:${f.size}`;
    const arr = byKey.get(key) || [];
    arr.push(f);
    byKey.set(key, arr);
  }

  const groups: DuplicateGroup[] = [];
  for (const [key, list] of byKey.entries()) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      groups.push({
        key,
        label: sorted[0].name,
        files: sorted,
        wastedBytes: sorted.slice(1).reduce((sum, f) => sum + f.size, 0),
      });
    }
  }
  return groups.sort((a, b) => b.wastedBytes - a.wastedBytes);
}

export function findEmptyFolders(folders: Folder[], files: FileItem[]): Folder[] {
  const activeFolders = folders.filter((fo) => !fo.trashed);
  const activeFiles = files.filter((fi) => !fi.trashed);
  const usedFolderIds = new Set<string>();
  for (const fi of activeFiles) {
    if (fi.folderId) usedFolderIds.add(fi.folderId);
  }
  for (const fo of activeFolders) {
    if (fo.parentId) usedFolderIds.add(fo.parentId);
  }
  return activeFolders.filter((fo) => !usedFolderIds.has(fo.id));
}

export interface VaultHealthReport {
  score: number;
  gradeBn: string;
  tips: string[];
  folderedRatio: number;
  taggedRatio: number;
  duplicateCount: number;
  emptyFolderCount: number;
}

export function computeVaultHealthScore(
  files: FileItem[],
  folders: Folder[],
  stats: StorageStats
): VaultHealthReport {
  const active = files.filter((f) => !f.trashed);
  const duplicates = findDuplicateGroups(files);
  const duplicateCount = duplicates.reduce((sum, g) => sum + (g.files.length - 1), 0);
  const emptyFolders = findEmptyFolders(folders, files);

  if (active.length === 0) {
    return {
      score: 100,
      gradeBn: 'শুরুর জন্য প্রস্তুত',
      tips: ['প্রথম ফাইল যোগ করে এবং খোপ সাজিয়ে আপনার মেঘঝাঁপি শুরু করুন।'],
      folderedRatio: 1,
      taggedRatio: 1,
      duplicateCount: 0,
      emptyFolderCount: emptyFolders.length,
    };
  }

  const folderedRatio = active.filter((f) => Boolean(f.folderId)).length / active.length;
  const taggedRatio = active.filter((f) => f.tags.length > 0).length / active.length;
  const headroomPenalty = stats.usagePercent > 90 ? 25 : stats.usagePercent > 75 ? 12 : 0;
  const dupPenalty = Math.min(20, duplicateCount * 5);
  const emptyPenalty = Math.min(10, emptyFolders.length * 2);

  const rawScore =
    45 +
    folderedRatio * 25 +
    taggedRatio * 30 -
    headroomPenalty -
    dupPenalty -
    emptyPenalty;

  const score = Math.max(15, Math.min(100, Math.round(rawScore)));
  const tips: string[] = [];

  if (stats.usagePercent > 80) {
    tips.push('স্টোরেজ ৮০%-এর বেশি পূর্ণ — স্টোরেজ পুলে নতুন Backblaze বা Google Drive যুক্ত করুন।');
  }
  if (duplicateCount > 0) {
    tips.push(`${duplicateCount}টি ডুপ্লিকেট ফাইল পাওয়া গেছে — মুছে জায়গা ফাঁকা করতে পারেন।`);
  }
  if (taggedRatio < 0.6) {
    tips.push('ট্যাগহীন ফাইলগুলোতে ট্যাগ যোগ করলে স্মার্ট খোঁজ আরও দ্রুত হবে।');
  }
  if (folderedRatio < 0.5 && folders.filter((fo) => !fo.trashed).length > 0) {
    tips.push('খোপছাড়া ফাইলগুলো নির্দিষ্ট খোপে সরিয়ে রাখলে গোছানো থাকবে।');
  }
  if (emptyFolders.length > 0) {
    tips.push(`${emptyFolders.length}টি খালি খোপ রয়েছে — প্রয়োজন না হলে পরিষ্কার করুন।`);
  }
  if (tips.length === 0) {
    tips.push('দারুণ! আপনার ব্যক্তিগত ভল্ট একদম গোছানো ও নিরাপদ অবস্থায় আছে।');
  }

  const gradeBn =
    score >= 88 ? 'চমৎকার' : score >= 70 ? 'ভালো' : score >= 50 ? 'মাঝারি' : 'যত্ন প্রয়োজন';

  return {
    score,
    gradeBn,
    tips,
    folderedRatio,
    taggedRatio,
    duplicateCount,
    emptyFolderCount: emptyFolders.length,
  };
}

export interface ExtensionStat {
  extension: string;
  count: number;
  bytes: number;
  category: FileCategory;
}

export function computeExtensionBreakdown(files: FileItem[], limit = 6): ExtensionStat[] {
  const active = files.filter((f) => !f.trashed);
  const map = new Map<string, ExtensionStat>();
  for (const f of active) {
    const ext = (f.extension || 'other').toUpperCase();
    const cur = map.get(ext) || { extension: ext, count: 0, bytes: 0, category: f.category };
    cur.count += 1;
    cur.bytes += f.size;
    map.set(ext, cur);
  }
  return [...map.values()].sort((a, b) => b.bytes - a.bytes || b.count - a.count).slice(0, limit);
}

export function computeFreeComboGb(counts: {
  b2Accounts: number;
  googleDriveAccounts: number;
  megaAccounts: number;
  r2Accounts: number;
  protonAccounts: number;
  mediafireAccounts: number;
}): number {
  return (
    Math.max(0, counts.b2Accounts) * 10 +
    Math.max(0, counts.googleDriveAccounts) * 15 +
    Math.max(0, counts.megaAccounts) * 20 +
    Math.max(0, counts.r2Accounts) * 10 +
    Math.max(0, counts.protonAccounts) * 5 +
    Math.max(0, counts.mediafireAccounts) * 10
  );
}

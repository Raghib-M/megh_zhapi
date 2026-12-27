import type {
  ActivityLog,
  FileCategory,
  FileItem,
  Folder,
  QuickNote,
  StoragePool,
  StorageStats,
} from '../types/cloud';

export interface HeatmapDay {
  dateKey: string;
  labelBn: string;
  monthBn: string;
  uploadCount: number;
  activityCount: number;
  totalCount: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapSummary {
  days: HeatmapDay[];
  totalEvents: number;
  activeDays: number;
  longestStreak: number;
  currentStreak: number;
}

export interface TreemapRect {
  id: string;
  label: string;
  category: FileCategory;
  bytes: number;
  count: number;
  sharePct: number;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  topFiles: Array<{ id: string; name: string; size: number; file?: FileItem }>;
}

export interface RadarPoint {
  category: FileCategory;
  label: string;
  countScore: number;
  sizeScore: number;
  count: number;
  bytes: number;
}

const BN_CAT_LABELS: Record<FileCategory, string> = {
  image: 'ছবি',
  video: 'ভিডিও',
  document: 'ডকুমেন্ট',
  audio: 'অডিও',
  archive: 'আর্কাইভ',
  other: 'অন্যান্য',
};

const CAT_COLORS: Record<FileCategory, string> = {
  image: '#62D6C5',
  video: '#91A8FF',
  document: '#EBC77C',
  audio: '#C084FC',
  archive: '#F59E0B',
  other: '#94A4BE',
};

const CATEGORIES: FileCategory[] = ['image', 'video', 'document', 'audio', 'archive', 'other'];

export function buildActivityHeatmap(
  files: FileItem[],
  activities: ActivityLog[],
  totalDays = 91,
  now = new Date()
): HeatmapSummary {
  const safeDays = Math.max(7, Math.min(182, Math.floor(totalDays)));
  const buckets = new Map<string, { uploads: number; acts: number }>();
  const keys: string[] = [];

  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, { uploads: 0, acts: 0 });
    keys.push(key);
  }

  for (const f of files) {
    if (f.trashed) continue;
    const key = f.createdAt.toISOString().slice(0, 10);
    const hit = buckets.get(key);
    if (hit) hit.uploads += 1;
  }

  for (const a of activities) {
    const key = a.createdAt.toISOString().slice(0, 10);
    const hit = buckets.get(key);
    if (hit) hit.acts += 1;
  }

  const maxTotal = Math.max(
    1,
    ...keys.map((k) => {
      const b = buckets.get(k)!;
      return b.uploads + b.acts;
    })
  );

  let totalEvents = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  const days: HeatmapDay[] = keys.map((key) => {
    const [y, m, d] = key.split('-').map(Number);
    const dateObj = new Date(Date.UTC(y, m - 1, d));
    const b = buckets.get(key)!;
    const total = b.uploads + b.acts;
    totalEvents += total;
    if (total > 0) {
      activeDays += 1;
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
    } else {
      runningStreak = 0;
    }

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (total > 0) {
      const ratio = total / maxTotal;
      if (ratio >= 0.78) level = 4;
      else if (ratio >= 0.52) level = 3;
      else if (ratio >= 0.28) level = 2;
      else level = 1;
    }

    return {
      dateKey: key,
      labelBn: dateObj.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
      monthBn: dateObj.toLocaleDateString('bn-BD', { month: 'short', timeZone: 'UTC' }),
      uploadCount: b.uploads,
      activityCount: b.acts,
      totalCount: total,
      level,
    };
  });

  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].totalCount > 0) {
      currentStreak += 1;
    } else if (i === days.length - 1) {
      continue;
    } else {
      break;
    }
  }

  return { days, totalEvents, activeDays, longestStreak, currentStreak };
}

export function buildTreemapLayout(files: FileItem[]): TreemapRect[] {
  const active = files.filter((f) => !f.trashed && f.size > 0);
  if (active.length === 0) return [];

  const grouped = new Map<FileCategory, { bytes: number; files: FileItem[] }>();
  let totalBytes = 0;

  for (const f of active) {
    const cur = grouped.get(f.category) || { bytes: 0, files: [] };
    cur.bytes += f.size;
    cur.files.push(f);
    grouped.set(f.category, cur);
    totalBytes += f.size;
  }

  const items = [...grouped.entries()]
    .map(([category, data]) => ({
      category,
      bytes: data.bytes,
      files: [...data.files].sort((a, b) => b.size - a.size),
    }))
    .sort((a, b) => b.bytes - a.bytes);

  const rects: TreemapRect[] = [];

  function subdivide(slice: typeof items, x: number, y: number, w: number, h: number) {
    if (slice.length === 0) return;
    if (slice.length === 1) {
      const item = slice[0];
      rects.push({
        id: item.category,
        label: BN_CAT_LABELS[item.category],
        category: item.category,
        bytes: item.bytes,
        count: item.files.length,
        sharePct: totalBytes > 0 ? (item.bytes / totalBytes) * 100 : 0,
        color: CAT_COLORS[item.category],
        x,
        y,
        w,
        h,
        topFiles: item.files.slice(0, 3).map((fi) => ({
          id: fi.id,
          name: fi.name,
          size: fi.size,
          file: fi,
        })),
      });
      return;
    }

    const sum = slice.reduce((acc, it) => acc + it.bytes, 0);
    let running = 0;
    let splitIdx = 1;
    for (let i = 0; i < slice.length - 1; i++) {
      running += slice[i].bytes;
      splitIdx = i + 1;
      if (running >= sum * 0.45) break;
    }

    const first = slice.slice(0, splitIdx);
    const second = slice.slice(splitIdx);
    const firstSum = first.reduce((acc, it) => acc + it.bytes, 0);
    const ratio = sum > 0 ? firstSum / sum : 0.5;

    if (w >= h) {
      const w1 = w * ratio;
      subdivide(first, x, y, w1, h);
      subdivide(second, x + w1, y, w - w1, h);
    } else {
      const h1 = h * ratio;
      subdivide(first, x, y, w, h1);
      subdivide(second, x, y + h1, w, h - h1);
    }
  }

  subdivide(items, 0, 0, 100, 100);
  return rects;
}

export function buildCategoryRadarData(stats: StorageStats): RadarPoint[] {
  const maxBytes = Math.max(1, ...CATEGORIES.map((c) => stats.byCategory[c].bytes));
  const maxCount = Math.max(1, ...CATEGORIES.map((c) => stats.byCategory[c].count));

  return CATEGORIES.map((cat) => {
    const entry = stats.byCategory[cat];
    return {
      category: cat,
      label: BN_CAT_LABELS[cat],
      sizeScore: entry.bytes > 0 ? Math.max(12, Math.round((entry.bytes / maxBytes) * 100)) : 0,
      countScore: entry.count > 0 ? Math.max(12, Math.round((entry.count / maxCount) * 100)) : 0,
      count: entry.count,
      bytes: entry.bytes,
    };
  });
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvInventory(files: FileItem[], folders: Folder[]): string {
  const folderMap = new Map(folders.map((fo) => [fo.id, fo.name]));
  const header = ['Name', 'Category', 'Extension', 'SizeBytes', 'Folder', 'Starred', 'Tags', 'CreatedAt', 'Trashed'];
  const rows = files.map((f) =>
    [
      f.name,
      f.category,
      f.extension,
      f.size,
      f.folderId ? folderMap.get(f.folderId) || f.folderId : 'Root',
      f.starred ? 'Yes' : 'No',
      f.tags.join('; '),
      f.createdAt.toISOString(),
      f.trashed ? 'Yes' : 'No',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}`;
}

export function buildJsonBackupPayload(params: {
  files: FileItem[];
  folders: Folder[];
  notes: QuickNote[];
  storagePools?: StoragePool[];
  stats: StorageStats;
  exportedAt?: Date;
}) {
  const exportedAt = (params.exportedAt || new Date()).toISOString();
  return {
    app: 'মেঘঝাঁপি',
    version: 2,
    exportedAt,
    note: 'Metadata-only backup. No private keys, passwords, PIN hashes, or secret URLs are included.',
    summary: {
      totalFiles: params.stats.totalFiles,
      totalFolders: params.stats.totalFolders,
      trashedFiles: params.stats.trashedFiles,
      usedBytes: params.stats.usedBytes,
      quotaBytes: params.stats.quotaBytes,
    },
    folders: params.folders.map((fo) => ({
      id: fo.id,
      name: fo.name,
      color: fo.color,
      icon: fo.icon,
      parentId: fo.parentId,
      starred: fo.starred,
      trashed: fo.trashed,
      createdAt: fo.createdAt.toISOString(),
    })),
    files: params.files.map((fi) => ({
      id: fi.id,
      name: fi.name,
      category: fi.category,
      extension: fi.extension,
      mimeType: fi.mimeType,
      size: fi.size,
      folderId: fi.folderId,
      starred: fi.starred,
      trashed: fi.trashed,
      tags: fi.tags,
      createdAt: fi.createdAt.toISOString(),
    })),
    notes: params.notes.map((n) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      color: n.color,
      pinned: n.pinned,
      updatedAt: n.updatedAt.toISOString(),
    })),
    storagePools: (params.storagePools || []).map((p) => ({
      id: p.id,
      name: p.name,
      provider: p.provider,
      quotaBytes: p.quotaBytes,
      envPrefix: p.envPrefix,
      routingRule: p.routingRule,
      enabled: p.enabled,
    })),
  };
}

export function triggerBrowserDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildDemoPreviewData(now = new Date()): {
  files: FileItem[];
  folders: Folder[];
  activities: ActivityLog[];
  stats: StorageStats;
} {
  const MB = 1024 * 1024;
  const dayMs = 24 * 60 * 60 * 1000;
  const mkDate = (daysAgo: number) => new Date(now.getTime() - daysAgo * dayMs);

  const folders: Folder[] = [
    { id: 'demo-f1', ownerId: 'demo', name: 'স্মৃতির ছবি', color: 'teal', icon: 'image', parentId: '', starred: true, trashed: false, createdAt: mkDate(65), updatedAt: mkDate(1) },
    { id: 'demo-f2', ownerId: 'demo', name: 'জরুরি কাগজপত্র', color: 'amber', icon: 'briefcase', parentId: '', starred: false, trashed: false, createdAt: mkDate(52), updatedAt: mkDate(3) },
    { id: 'demo-f3', ownerId: 'demo', name: 'ভিডিও সংরক্ষণাগার', color: 'indigo', icon: 'film', parentId: '', starred: false, trashed: false, createdAt: mkDate(38), updatedAt: mkDate(5) },
    { id: 'demo-f4', ownerId: 'demo', name: 'পুরোনো ব্যাকআপ', color: 'slate', icon: 'archive', parentId: '', starred: false, trashed: false, createdAt: mkDate(20), updatedAt: mkDate(20) },
  ];

  const specs: Array<{
    id: string;
    name: string;
    ext: string;
    cat: FileCategory;
    sizeMb: number;
    folderId: string;
    daysAgo: number;
    tags: string[];
    starred?: boolean;
  }> = [
    { id: 'd1', name: 'কক্সবাজার-সন্ধ্যার-ঢেউ.jpg', ext: 'jpg', cat: 'image', sizeMb: 6.4, folderId: 'demo-f1', daysAgo: 0, tags: ['ভ্রমণ', 'সমুদ্র'], starred: true },
    { id: 'd2', name: 'বর্ষার-সকাল-ড্রোন-শট.mp4', ext: 'mp4', cat: 'video', sizeMb: 185, folderId: 'demo-f3', daysAgo: 1, tags: ['ভিডিও', 'প্রকৃতি'], starred: true },
    { id: 'd3', name: 'ভিসা-আবেদন-২০২৬.pdf', ext: 'pdf', cat: 'document', sizeMb: 3.8, folderId: 'demo-f2', daysAgo: 2, tags: ['জরুরি', 'অফিস'] },
    { id: 'd4', name: 'রবীন্দ্রসঙ্গীত-অ্যাকোস্টিক.mp3', ext: 'mp3', cat: 'audio', sizeMb: 12.6, folderId: '', daysAgo: 3, tags: ['গান'] },
    { id: 'd5', name: 'প্রজেক্ট-ফাইনাল-সোর্স.zip', ext: 'zip', cat: 'archive', sizeMb: 92, folderId: 'demo-f3', daysAgo: 5, tags: ['কোড', 'ব্যাকআপ'] },
    { id: 'd6', name: 'সিলেট-চা-বাগান.png', ext: 'png', cat: 'image', sizeMb: 11.2, folderId: 'demo-f1', daysAgo: 6, tags: ['ভ্রমণ'] },
    { id: 'd7', name: 'পারিবারিক-ঈদ-রিল.mp4', ext: 'mp4', cat: 'video', sizeMb: 142, folderId: 'demo-f3', daysAgo: 8, tags: ['পরিবার'] },
    { id: 'd8', name: 'পাসপোর্ট-স্ক্যান.pdf', ext: 'pdf', cat: 'document', sizeMb: 1.9, folderId: 'demo-f2', daysAgo: 9, tags: ['জরুরি'] },
    { id: 'd9', name: 'পাসপোর্ট-স্ক্যান.pdf', ext: 'pdf', cat: 'document', sizeMb: 1.9, folderId: '', daysAgo: 12, tags: [] },
    { id: 'd10', name: 'মেঘের-কবিতা-পাণ্ডুলিপি.md', ext: 'md', cat: 'document', sizeMb: 0.2, folderId: 'demo-f2', daysAgo: 13, tags: ['সাহিত্য'] },
    { id: 'd11', name: 'পডকাস্ট-পর্ব-০৪.m4a', ext: 'm4a', cat: 'audio', sizeMb: 34.5, folderId: '', daysAgo: 18, tags: [] },
    { id: 'd12', name: 'পুরোনো-ছবি-অ্যালবাম.rar', ext: 'rar', cat: 'archive', sizeMb: 118, folderId: '', daysAgo: 25, tags: ['আর্কাইভ'] },
    { id: 'd13', name: 'ফন্ট-কলেকশন-লিপিঘর.zip', ext: 'zip', cat: 'archive', sizeMb: 28.4, folderId: '', daysAgo: 31, tags: ['ডিজাইন'] },
    { id: 'd14', name: 'সাজেক-ভ্যালি-সকাল.jpg', ext: 'jpg', cat: 'image', sizeMb: 8.7, folderId: 'demo-f1', daysAgo: 42, tags: ['ভ্রমণ'] },
    { id: 'd15', name: 'হিসাব-খাতা-২০২৬.xlsx', ext: 'xlsx', cat: 'other', sizeMb: 4.1, folderId: 'demo-f2', daysAgo: 56, tags: ['হিসাব'] },
  ];

  const files: FileItem[] = specs.map((s) => ({
    id: s.id,
    ownerId: 'demo',
    name: s.name,
    originalName: s.name,
    storagePath: `demo/${s.id}`,
    mimeType: 'application/octet-stream',
    extension: s.ext,
    category: s.cat,
    size: Math.round(s.sizeMb * MB),
    folderId: s.folderId,
    starred: Boolean(s.starred),
    trashed: false,
    tags: s.tags,
    createdAt: mkDate(s.daysAgo),
    updatedAt: mkDate(s.daysAgo),
  }));

  const activities: ActivityLog[] = [];
  const demoDays = [0, 1, 2, 3, 5, 6, 7, 8, 9, 12, 13, 14, 18, 21, 22, 23, 25, 29, 31, 35, 36, 42, 48, 49, 50, 56, 61, 67, 74, 80, 81];
  demoDays.forEach((d, idx) => {
    const repeats = (idx % 4) + 1;
    for (let r = 0; r < repeats; r++) {
      activities.push({
        id: `da-${idx}-${r}`,
        ownerId: 'demo',
        action: r === 0 ? 'upload' : 'star',
        targetName: files[idx % files.length].name,
        targetType: 'file',
        createdAt: mkDate(d),
      });
    }
  });

  const byCategory: Record<FileCategory, { count: number; bytes: number }> = {
    image: { count: 0, bytes: 0 },
    video: { count: 0, bytes: 0 },
    document: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    archive: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
  };
  let usedBytes = 0;
  for (const f of files) {
    byCategory[f.category].count += 1;
    byCategory[f.category].bytes += f.size;
    usedBytes += f.size;
  }
  const quotaBytes = 10 * 1024 * 1024 * 1024;
  return {
    files,
    folders,
    activities,
    stats: {
      totalFiles: files.length,
      totalFolders: folders.length,
      trashedFiles: 0,
      usedBytes,
      quotaBytes,
      availableBytes: quotaBytes - usedBytes,
      usagePercent: (usedBytes / quotaBytes) * 100,
      byCategory,
    },
  };
}

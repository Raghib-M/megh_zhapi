import type { FileCategory, FileItem, Folder, EnvPoolStatus, StoragePool, UploadTask } from '../types/cloud';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface GalaxyNode3D {
  id: string;
  label: string;
  kind: 'root' | 'folder' | 'file';
  position: Vec3Tuple;
  radius: number;
  color: string;
  category?: FileCategory;
  sizeBytes?: number;
  parentId?: string;
  orbitRadius?: number;
  orbitSpeed?: number;
  orbitPhase?: number;
  rawFolder?: Folder;
  rawFile?: FileItem;
}

export interface GalaxyEdge3D {
  fromId: string;
  toId: string;
  color: string;
  kind: 'folder-link' | 'file-link';
}

export interface GalaxyLayout3D {
  nodes: GalaxyNode3D[];
  edges: GalaxyEdge3D[];
  folderCount: number;
  fileCount: number;
}

const CATEGORY_HEX: Record<FileCategory, string> = {
  image: '#4FD1B8',
  video: '#E58A9E',
  document: '#7FA5F8',
  audio: '#B998F7',
  archive: '#E6C17A',
  other: '#8C99B2',
};

const FOLDER_HEX: Record<string, string> = {
  indigo: '#7FA5F8',
  teal: '#4FD1B8',
  amber: '#E6C17A',
  rose: '#E58A9E',
  slate: '#8C99B2',
  emerald: '#4FD1B8',
  violet: '#B998F7',
};

function hashIndex(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Pure deterministic 3D orbital galaxy layout for folders and files.
 * Folders orbit the central "আমার ঝাঁপি" core on tilted Keplerian planes;
 * files orbit their parent folder scaled logarithmically by real byte size.
 */
export function buildGalaxyLayout3D(
  files: FileItem[],
  folders: Folder[],
  filter: 'all' | 'folders' | 'starred' = 'all'
): GalaxyLayout3D {
  const activeFolders = folders
    .filter((f) => !f.trashed)
    .filter((f) => (filter === 'starred' ? f.starred : true));
  const activeFiles =
    filter === 'folders'
      ? []
      : files
          .filter((f) => !f.trashed)
          .filter((f) => (filter === 'starred' ? f.starred : true));

  const nodes: GalaxyNode3D[] = [
    {
      id: 'root',
      label: 'আমার ঝাঁপি',
      kind: 'root',
      position: { x: 0, y: 0, z: 0 },
      radius: 1.55,
      color: '#7FA5F8',
      orbitRadius: 0,
      orbitSpeed: 0,
      orbitPhase: 0,
    },
  ];
  const edges: GalaxyEdge3D[] = [];
  const nodeMap = new Map<string, GalaxyNode3D>([['root', nodes[0]]]);

  // Sort root folders first so sub-folders resolve parent coordinates
  const orderedFolders = [...activeFolders].sort((a, b) => {
    const ap = a.parentId ? 1 : 0;
    const bp = b.parentId ? 1 : 0;
    return ap - bp;
  });

  orderedFolders.forEach((folder, idx) => {
    const total = Math.max(1, orderedFolders.length);
    const phase = (idx / total) * Math.PI * 2 + 0.25;
    const isSub = Boolean(folder.parentId && nodeMap.has(folder.parentId));
    const orbitR = isSub ? 3.8 + (idx % 2) * 1.1 : 6.4 + (idx % 3) * 2.15;
    const tilt = ((idx % 5) - 2) * 0.26;
    const parentNode = isSub ? nodeMap.get(folder.parentId!)! : nodes[0];

    const position: Vec3Tuple = {
      x: parentNode.position.x + Math.cos(phase) * orbitR,
      y: parentNode.position.y + Math.sin(phase) * orbitR * Math.sin(tilt) + ((idx % 3) - 1) * 0.7,
      z: parentNode.position.z + Math.sin(phase) * orbitR * Math.cos(tilt),
    };
    const color = FOLDER_HEX[folder.color] || '#4FD1B8';
    const node: GalaxyNode3D = {
      id: folder.id,
      label: folder.name,
      kind: 'folder',
      position,
      radius: isSub ? 0.62 : 0.82,
      color,
      parentId: parentNode.id,
      orbitRadius: orbitR,
      orbitSpeed: 0.08 / Math.sqrt(Math.max(1, orbitR * 0.3)),
      orbitPhase: phase,
      rawFolder: folder,
    };
    nodes.push(node);
    nodeMap.set(folder.id, node);
    edges.push({ fromId: parentNode.id, toId: folder.id, color, kind: 'folder-link' });
  });

  // Group files by parent folder (or root) and distribute in 3D Fibonacci-like shells
  const grouped = new Map<string, FileItem[]>();
  for (const file of activeFiles) {
    const key = file.folderId && nodeMap.has(file.folderId) ? file.folderId : 'root';
    const list = grouped.get(key) || [];
    list.push(file);
    grouped.set(key, list);
  }

  grouped.forEach((groupFiles, parentKey) => {
    const anchor = nodeMap.get(parentKey) || nodes[0];
    const capped = groupFiles.slice(0, 48);
    capped.forEach((file, idx) => {
      const h = hashIndex(file.id);
      const count = Math.max(1, capped.length);
      const goldenAngle = 2.399963229728653;
      const theta = idx * goldenAngle + (h % 100) * 0.01;
      const phi = Math.acos(1 - (2 * (idx + 0.5)) / count);
      const shellR =
        anchor.kind === 'root'
          ? 3.4 + (idx % 4) * 1.15
          : 1.9 + (idx % 3) * 0.72;
      const flattenY = 0.62;
      const position: Vec3Tuple = {
        x: anchor.position.x + Math.sin(phi) * Math.cos(theta) * shellR,
        y: anchor.position.y + Math.cos(phi) * shellR * flattenY,
        z: anchor.position.z + Math.sin(phi) * Math.sin(theta) * shellR,
      };
      const sizeLog = Math.log10(Math.max(1, file.size / 1024));
      const radius = Math.min(0.56, Math.max(0.24, 0.24 + sizeLog * 0.085));
      const color = CATEGORY_HEX[file.category] || '#8C99B2';
      nodes.push({
        id: file.id,
        label: file.name,
        kind: 'file',
        position,
        radius,
        color,
        category: file.category,
        sizeBytes: file.size,
        parentId: anchor.id,
        orbitRadius: shellR,
        orbitSpeed: 0.16 + (idx % 4) * 0.03,
        orbitPhase: theta,
        rawFile: file,
      });
      edges.push({ fromId: anchor.id, toId: file.id, color, kind: 'file-link' });
    });
  });

  return {
    nodes,
    edges,
    folderCount: activeFolders.length,
    fileCount: activeFiles.length,
  };
}

export interface TopologyNode3D {
  id: string;
  label: string;
  subtitle: string;
  quotaBytes: number;
  status: 'live' | 'ready' | 'planned' | 'disabled' | 'slot';
  color: string;
  position: Vec3Tuple;
  radius: number;
  pool?: StoragePool;
  envSlot?: EnvPoolStatus;
}

export function buildTopologyNodes3D(
  primaryQuotaBytes: number,
  primaryUsedBytes: number,
  primaryBucketName: string | undefined,
  pools: StoragePool[],
  envPools: EnvPoolStatus[],
  getColor: (provider: StoragePool['provider'] | EnvPoolStatus['provider']) => string
): TopologyNode3D[] {
  const envReady = new Set(envPools.filter((e) => e.configured).map((e) => e.prefix.toUpperCase()));
  const raw: Array<Omit<TopologyNode3D, 'position' | 'radius'>> = [
    {
      id: 'primary-b2',
      label: 'Backblaze B2 (মূল)',
      subtitle: primaryBucketName || `ব্যবহৃত ${Math.round(primaryUsedBytes / (1024 * 1024))} MB`,
      quotaBytes: primaryQuotaBytes,
      status: 'live',
      color: '#7FA5F8',
    },
  ];

  for (const pool of pools.slice(0, 8)) {
    const isReady = Boolean(pool.envPrefix && envReady.has(pool.envPrefix.toUpperCase()));
    raw.push({
      id: `pool-${pool.id}`,
      label: pool.name,
      subtitle: pool.routingRule,
      quotaBytes: pool.quotaBytes,
      status: !pool.enabled ? 'disabled' : isReady ? 'ready' : 'planned',
      color: getColor(pool.provider),
      pool,
    });
  }

  if (raw.length < 5) {
    for (const ep of envPools) {
      if (raw.length >= 6) break;
      if (pools.some((p) => p.envPrefix?.toUpperCase() === ep.prefix.toUpperCase())) continue;
      raw.push({
        id: `env-${ep.prefix}`,
        label: ep.prefix,
        subtitle: ep.configured ? ep.bucketName || 'সংযুক্ত' : 'সংযোগ বাকি',
        quotaBytes: 10 * 1024 * 1024 * 1024,
        status: ep.configured ? 'ready' : 'slot',
        color: ep.configured ? '#4FD1B8' : getColor(ep.provider),
        envSlot: ep,
      });
    }
  }

  const maxQuota = Math.max(1, ...raw.map((r) => r.quotaBytes));
  return raw.map((item, idx) => {
    const angle = (idx / Math.max(1, raw.length)) * Math.PI * 2 - Math.PI / 2;
    const rx = raw.length <= 4 ? 5.6 : 6.6;
    const rz = raw.length <= 4 ? 4.4 : 5.2;
    const elev = Math.sin(angle * 2) * 0.9;
    const scale = 0.56 + (item.quotaBytes / maxQuota) * 0.44;
    return {
      ...item,
      position: {
        x: Math.cos(angle) * rx,
        y: elev,
        z: Math.sin(angle) * rz,
      },
      radius: item.id === 'primary-b2' ? 0.96 : scale,
    };
  });
}

export interface TreemapDrillRect {
  id: string;
  label: string;
  bytes: number;
  sharePct: number;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  file?: FileItem;
}

/**
 * Partitions a single category's files into a normalized 0..100 squarified-like
 * treemap layout for interactive drill-down inside StorageTreemap.
 */
export function buildCategoryFileTreemap(
  files: FileItem[],
  category: FileCategory,
  color: string
): TreemapDrillRect[] {
  const matched = files
    .filter((f) => !f.trashed && f.category === category && f.size > 0)
    .sort((a, b) => b.size - a.size)
    .slice(0, 14);
  if (matched.length === 0) return [];
  const totalBytes = matched.reduce((sum, f) => sum + f.size, 0) || 1;

  const rects: TreemapDrillRect[] = [];
  let x = 0;
  let y = 0;
  let w = 100;
  let h = 100;
  let remaining = totalBytes;

  for (let i = 0; i < matched.length; i++) {
    const file = matched[i];
    const ratio = i === matched.length - 1 ? 1 : Math.max(0.06, Math.min(0.92, file.size / remaining));
    if (w >= h) {
      const rw = w * ratio;
      rects.push({
        id: file.id,
        label: file.name,
        bytes: file.size,
        sharePct: (file.size / totalBytes) * 100,
        color,
        x,
        y,
        w: rw,
        h,
        file,
      });
      x += rw;
      w -= rw;
    } else {
      const rh = h * ratio;
      rects.push({
        id: file.id,
        label: file.name,
        bytes: file.size,
        sharePct: (file.size / totalBytes) * 100,
        color,
        x,
        y,
        w,
        h: rh,
        file,
      });
      y += rh;
      h -= rh;
    }
    remaining = Math.max(1, remaining - file.size);
  }
  return rects;
}

export interface BandwidthSnapshot {
  bytesTransferred: number;
  totalBytes: number;
  activeCount: number;
  progressPct: number;
  bytesPerSec: number;
  etaSeconds: number | null;
}

/**
 * Computes real aggregate upload progress, rolling speed, and ETA from
 * active UploadTask records and a caller-provided previous byte sample.
 */
export function computeBandwidthSnapshot(
  tasks: UploadTask[],
  prevSample: { bytes: number; ts: number } | null,
  nowTs: number = Date.now()
): BandwidthSnapshot {
  const active = tasks.filter((t) => t.status === 'uploading' || t.status === 'queued');
  const bytesTransferred = active.reduce((sum, t) => sum + Math.max(0, t.bytesTransferred), 0);
  const totalBytes = active.reduce((sum, t) => sum + Math.max(0, t.totalBytes), 0);
  const progressPct = totalBytes > 0 ? Math.min(100, (bytesTransferred / totalBytes) * 100) : 0;

  let bytesPerSec = 0;
  if (prevSample && nowTs > prevSample.ts && bytesTransferred >= prevSample.bytes) {
    const dtSec = (nowTs - prevSample.ts) / 1000;
    if (dtSec >= 0.08) {
      bytesPerSec = (bytesTransferred - prevSample.bytes) / dtSec;
    }
  }
  const remaining = Math.max(0, totalBytes - bytesTransferred);
  const etaSeconds =
    bytesPerSec > 100 && remaining > 0 ? Math.ceil(remaining / bytesPerSec) : null;

  return {
    bytesTransferred,
    totalBytes,
    activeCount: active.length,
    progressPct,
    bytesPerSec,
    etaSeconds,
  };
}

export interface ForecastPoint {
  label: string;
  actualMb: number | null;
  projectedMb: number;
}

/**
 * Builds a clean real-data storage growth trajectory over recent history
 * and projects 3 gentle weeks ahead from actual recent upload byte rate.
 */
export function computeStorageForecast(
  files: FileItem[],
  currentUsedBytes: number,
  quotaBytes: number
): { points: ForecastPoint[]; weeklyAvgMb: number; daysToFull: number | null } {
  const MB = 1024 * 1024;
  const active = files.filter((f) => !f.trashed);
  const now = Date.now();
  const weekMs = 7 * 24 * 60 * 60 * 1000;

  // Compute bytes added in each of the last 4 weeks
  const buckets = [0, 0, 0, 0];
  for (const f of active) {
    const age = now - f.createdAt.getTime();
    if (age >= 0 && age < 4 * weekMs) {
      const idx = 3 - Math.floor(age / weekMs);
      if (idx >= 0 && idx < 4) buckets[idx] += f.size;
    }
  }
  const recentAdded = buckets.reduce((a, b) => a + b, 0);
  const weeklyRateBytes = recentAdded / 4;
  const currentMb = Math.round((currentUsedBytes / MB) * 10) / 10;

  // Walk backwards from current total to construct actual cumulative history
  let running = currentUsedBytes;
  const histBytes: number[] = [];
  for (let i = 3; i >= 0; i--) {
    histBytes.unshift(Math.max(0, running));
    running -= buckets[i];
  }

  const labels = ['-৩ সপ্তাহ', '-২ সপ্তাহ', '-১ সপ্তাহ', 'এখন', '+১ সপ্তাহ', '+২ সপ্তাহ', '+৩ সপ্তাহ'];
  const points: ForecastPoint[] = [];
  for (let i = 0; i < 4; i++) {
    const mb = Math.round((histBytes[i] / MB) * 10) / 10;
    points.push({ label: labels[i], actualMb: mb, projectedMb: mb });
  }
  for (let w = 1; w <= 3; w++) {
    const proj = Math.min(quotaBytes, currentUsedBytes + weeklyRateBytes * w);
    points.push({
      label: labels[3 + w],
      actualMb: null,
      projectedMb: Math.round((proj / MB) * 10) / 10,
    });
  }

  const available = Math.max(0, quotaBytes - currentUsedBytes);
  const dailyRate = weeklyRateBytes / 7;
  const daysToFull = dailyRate > 1024 ? Math.ceil(available / dailyRate) : null;

  return {
    points,
    weeklyAvgMb: Math.round((weeklyRateBytes / MB) * 10) / 10,
    daysToFull,
  };
}

export function formatSpeedBn(bytesPerSec: number): string {
  const digits = '০১২৩৪৫৬৭৮৯';
  const toBn = (s: string) => s.replace(/\d/g, (d) => digits[Number(d)]);
  if (bytesPerSec <= 0) return '০ কেবি/সে';
  if (bytesPerSec < 1024 * 1024) {
    return `${toBn(String(Math.round(bytesPerSec / 1024)))} কেবি/সে`;
  }
  return `${toBn((bytesPerSec / (1024 * 1024)).toFixed(1))} এমবি/সে`;
}

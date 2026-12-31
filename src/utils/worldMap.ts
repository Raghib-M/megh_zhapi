import type { NavSection } from '../types/cloud';

export type WorldPlaceId =
  | 'dashboard'
  | 'files'
  | 'seasons'
  | 'map'
  | 'kantha'
  | 'storage'
  | 'notes'
  | 'trash';

export interface WorldPlaceMeta {
  id: WorldPlaceId;
  labelBn: string;
  englishLabel: string;
  subtitleBn: string;
  /** Normalized world-map coordinates (0..100) for directional camera flights */
  x: number;
  y: number;
  accentHex: string;
}

export const WORLD_PLACES: readonly WorldPlaceMeta[] = [
  {
    id: 'dashboard',
    labelBn: 'আকাশ',
    englishLabel: 'Home Sky',
    subtitleBn: 'স্থির জলে ঝাঁপি ও আজকের জোনাকি',
    x: 50,
    y: 44,
    accentHex: '#8C9EFF',
  },
  {
    id: 'files',
    labelBn: 'ঝাঁপি',
    englishLabel: 'Vault',
    subtitleBn: 'সব ফাইল, খোপ, সাম্প্রতিক ও প্রিয়',
    x: 24,
    y: 36,
    accentHex: '#5FC9BC',
  },
  {
    id: 'seasons',
    labelBn: 'সময়ের নদী',
    englishLabel: 'River of Time',
    subtitleBn: 'ছয় ঋতুতে ভেসে থাকা স্মৃতির স্রোত',
    x: 74,
    y: 30,
    accentHex: '#C9A45C',
  },
  {
    id: 'map',
    labelBn: 'তারামণ্ডল',
    englishLabel: 'Constellations',
    subtitleBn: 'ফোল্ডার নক্ষত্রপুঞ্জ ও ফাইলের মানচিত্র',
    x: 68,
    y: 16,
    accentHex: '#8C9EFF',
  },
  {
    id: 'kantha',
    labelBn: 'নকশি কাঁথা',
    englishLabel: 'Live Quilt',
    subtitleBn: 'ফাইলের আকার ও ধরনে বোনা জীবন্ত কাঁথা',
    x: 34,
    y: 20,
    accentHex: '#C9A45C',
  },
  {
    id: 'storage',
    labelBn: 'জলঘর',
    englishLabel: 'Water House',
    subtitleBn: 'জলের স্তরে জায়গার হিসাব ও ডুপ্লিকেট',
    x: 22,
    y: 64,
    accentHex: '#5FC9BC',
  },
  {
    id: 'notes',
    labelBn: 'পদ্মপুকুর',
    englishLabel: 'Lotus Pond',
    subtitleBn: 'নোট, চিন্তা ও সংযুক্ত স্মৃতির পাতা',
    x: 68,
    y: 64,
    accentHex: '#5FC9BC',
  },
  {
    id: 'trash',
    labelBn: 'শিউলিতলা',
    englishLabel: 'Trash',
    subtitleBn: '৩০ দিনের ঝরে পড়া শিউলি ও পুনরুদ্ধার',
    x: 50,
    y: 80,
    accentHex: '#F0803C',
  },
] as const;

export const WORLD_PLACE_MAP: Record<WorldPlaceId, WorldPlaceMeta> = Object.fromEntries(
  WORLD_PLACES.map((p) => [p.id, p])
) as Record<WorldPlaceId, WorldPlaceMeta>;

export function resolveWorldPlace(section: NavSection): WorldPlaceId {
  if (section === 'folders' || section === 'recent' || section === 'favourites') return 'files';
  if (section === 'storage-pools') return 'storage';
  if (
    section === 'dashboard' ||
    section === 'files' ||
    section === 'seasons' ||
    section === 'map' ||
    section === 'kantha' ||
    section === 'storage' ||
    section === 'notes' ||
    section === 'trash'
  ) {
    return section;
  }
  return 'dashboard';
}

export function isTopLevelWorldSection(section: NavSection): boolean {
  return (
    section === 'dashboard' ||
    section === 'files' ||
    section === 'folders' ||
    section === 'recent' ||
    section === 'favourites' ||
    section === 'seasons' ||
    section === 'map' ||
    section === 'kantha' ||
    section === 'storage' ||
    section === 'notes' ||
    section === 'trash'
  );
}

export interface CameraFlightSpec {
  from: WorldPlaceMeta;
  to: WorldPlaceMeta;
  dx: number;
  dy: number;
  distance: number;
  angleDeg: number;
  /** Guaranteed strictly under 900 ms per brief */
  durationMs: number;
  /** Parallax drift vector in viewport pixels for Jamdani lattice & starfield */
  driftX: number;
  driftY: number;
}

export const MAX_CAMERA_FLIGHT_MS = 860;
export const MIN_CAMERA_FLIGHT_MS = 520;

export function computeCameraFlight(
  fromSection: NavSection,
  toSection: NavSection
): CameraFlightSpec | null {
  const fromId = resolveWorldPlace(fromSection);
  const toId = resolveWorldPlace(toSection);
  if (fromId === toId) return null;

  const from = WORLD_PLACE_MAP[fromId];
  const to = WORLD_PLACE_MAP[toId];
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const normalized = Math.max(0, Math.min(1, distance / 85));
  const durationMs = Math.round(
    Math.min(MAX_CAMERA_FLIGHT_MS, MIN_CAMERA_FLIGHT_MS + normalized * 300)
  );
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const unitX = distance > 0 ? dx / distance : 0;
  const unitY = distance > 0 ? dy / distance : -1;

  return {
    from,
    to,
    dx,
    dy,
    distance,
    angleDeg,
    durationMs,
    driftX: Math.round(unitX * 140),
    driftY: Math.round(unitY * 96),
  };
}

export function shouldAnimateCameraFlight(opts: {
  fromSection: NavSection;
  toSection: NavSection;
  quickMode: boolean;
  calmMode: boolean;
  reducedMotion: boolean;
}): boolean {
  if (opts.quickMode || opts.calmMode || opts.reducedMotion) return false;
  if (!isTopLevelWorldSection(opts.fromSection) || !isTopLevelWorldSection(opts.toSection)) {
    return false;
  }
  return resolveWorldPlace(opts.fromSection) !== resolveWorldPlace(opts.toSection);
}

export const QUICK_MODE_STORAGE_KEY = 'meghjhanpi_quick_mode';
export const CALM_MODE_STORAGE_KEY = 'meghjhanpi_calm_mode';

export function readStoredBooleanFlag(key: string, fallback = false): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === 'on' || val === 'true') return true;
    if (val === 'off' || val === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredBooleanFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? 'on' : 'off');
  } catch {
    // Ignore storage quota errors
  }
}

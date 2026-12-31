export interface WikiLinkEdge {
  fromId: string;
  toId: string;
  targetTitle: string;
}

export interface LotusNodePlacement {
  id: string;
  title: string;
  pinned: boolean;
  xPct: number; // 12..88
  yPct: number; // 18..82
  radius: number; // SVG px radius of leaf
  notchAngleDeg: number;
}

/**
 * Extracts unique [[linked note titles]] from note text (Bangla, English, or Banglish).
 */
export function extractWikiLinks(content: string): string[] {
  if (!content) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const regex = /\[\[([^[\]\n]{1,80})\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const clean = match[1].trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Resolves [[linked]] titles between existing notes into deduplicated pond ripple edges.
 */
export function buildNoteRippleLinks(
  notes: Array<{ id: string; title: string; content: string }>
): WikiLinkEdge[] {
  const byTitle = new Map<string, string>();
  for (const n of notes) {
    const key = n.title.trim().toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, n.id);
  }

  const seenEdge = new Set<string>();
  const edges: WikiLinkEdge[] = [];
  for (const note of notes) {
    const targets = extractWikiLinks(note.content);
    for (const targetTitle of targets) {
      const targetId = byTitle.get(targetTitle.toLowerCase());
      if (!targetId || targetId === note.id) continue;
      const key = `${note.id}->${targetId}`;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);
      edges.push({ fromId: note.id, toId: targetId, targetTitle });
    }
  }
  return edges;
}

function hashId(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Arranges notes as calm floating lotus leaves (পদ্মপাতা) inside the pond viewBox.
 * Pinned notes bloom closer to the calm center of the pond.
 */
export function layoutLotusPondNodes(
  notes: Array<{ id: string; title: string; pinned: boolean; content: string }>,
  maxVisible = 20
): LotusNodePlacement[] {
  const sliced = notes.slice(0, maxVisible);
  const count = sliced.length;
  if (count === 0) return [];

  return sliced.map((note, idx) => {
    const seed = hashId(note.id);
    if (count === 1) {
      return {
        id: note.id,
        title: note.title,
        pinned: note.pinned,
        xPct: 50,
        yPct: 50,
        radius: note.pinned ? 30 : 24,
        notchAngleDeg: (seed % 360),
      };
    }
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    const rx = note.pinned ? 22 : 34;
    const ry = note.pinned ? 20 : 30;
    const jitterX = ((seed % 7) - 3) * 1.1;
    const jitterY = (((seed >>> 4) % 7) - 3) * 0.9;
    const xPct = Math.max(12, Math.min(88, 50 + Math.cos(angle) * rx + jitterX));
    const yPct = Math.max(18, Math.min(82, 50 + Math.sin(angle) * ry + jitterY));
    return {
      id: note.id,
      title: note.title,
      pinned: note.pinned,
      xPct: Number(xPct.toFixed(2)),
      yPct: Number(yPct.toFixed(2)),
      radius: note.pinned ? 26 : 21,
      notchAngleDeg: (seed % 360),
    };
  });
}

export interface StarCollectionLine {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  createdAt: string;
}

export const STAR_COLLECTIONS_STORAGE_KEY = 'meghjhanpi_star_collections_v1';

export function buildCollectionPairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

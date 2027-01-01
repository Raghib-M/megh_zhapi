import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { FileCategory, FileItem, Folder } from '../types/cloud';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FOLDER_COLOR_CLASSES, FolderGlyph } from '../components/FolderGlyph';
import { CATEGORY_LABELS_BN, formatBytesBn, formatNumberBn } from '../utils/formatBn';
import {
  computeFlyToTransform2D,
  computeStarBrightness,
  computeStarRadius,
  findConstellationMatches,
} from '../utils/phase6Helpers';
import {
  buildCollectionPairKey,
  type StarCollectionLine,
} from '../utils/lotusAndStars';
import {
  clearVaultConstellationLines,
  createConstellationLine,
  deleteConstellationLine,
  fetchConstellationLines,
} from '../services/vaultApi';

const FileGalaxy3D = React.lazy(() =>
  import('../components/three/FileGalaxy3D').then((m) => ({ default: m.FileGalaxy3D }))
);

interface ConstellationMapPageProps {
  token: string;
  files: FileItem[];
  folders: Folder[];
  onOpenFolder: (folderId: string) => void;
  onPreviewFile: (file: FileItem) => void;
}

interface MapNode {
  id: string;
  label: string;
  type: 'root' | 'folder' | 'file';
  x: number;
  y: number;
  r: number;
  brightness: number; // 0.42..1.0 based on recency
  color: string;
  category?: FileCategory;
  size?: number;
  parentId?: string;
  rawFolder?: Folder;
  rawFile?: FileItem;
}

interface ConstellationHalo {
  id: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: string;
}

const VIEW_W = 1000;
const VIEW_H = 620;

export const ConstellationMapPage: React.FC<ConstellationMapPageProps> = ({
  token,
  files,
  folders,
  onOpenFolder,
  onPreviewFile,
}) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hovered, setHovered] = useState<MapNode | null>(null);
  const [mapFilter, setMapFilter] = useState<'all' | 'folders' | 'starred'>('all');
  const [nodeQuery, setNodeQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [connectMode, setConnectMode] = useState(false);
  const [pendingStarId, setPendingStarId] = useState<string | null>(null);
  const [collectionLines, setCollectionLines] = useState<StarCollectionLine[]>([]);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchConstellationLines(token)
      .then((lines) => {
        if (active) setCollectionLines(lines);
      })
      .catch(() => {
        // non-fatal load failure
      });
    return () => {
      active = false;
    };
  }, [token]);

  const activeFolders = useMemo(() => {
    const base = folders.filter((f) => !f.trashed);
    return mapFilter === 'starred' ? base.filter((f) => f.starred) : base;
  }, [folders, mapFilter]);

  const activeFiles = useMemo(() => {
    if (mapFilter === 'folders') return [];
    const base = files.filter((f) => !f.trashed);
    return mapFilter === 'starred' ? base.filter((f) => f.starred) : base;
  }, [files, mapFilter]);

  const { nodes, edges, halos } = useMemo(() => {
    const now = new Date();
    const builtNodes: MapNode[] = [
      {
        id: 'root',
        label: 'আমার ঝাঁপি',
        type: 'root',
        x: 500,
        y: 310,
        r: 26,
        brightness: 1,
        color: '#8C9EFF',
      },
    ];
    const builtEdges: Array<{ from: MapNode; to: MapNode; kind: 'constellation' | 'star' }> = [];
    const builtHalos: ConstellationHalo[] = [];
    const nodeMap = new Map<string, MapNode>([['root', builtNodes[0]]]);

    const folderCount = activeFolders.length;
    activeFolders.forEach((folder, idx) => {
      const angle = (idx / Math.max(1, folderCount)) * Math.PI * 2 - Math.PI / 2;
      const dist = folder.parentId ? 232 : 162;
      const x = 500 + Math.cos(angle) * dist;
      const y = 310 + Math.sin(angle) * dist;
      const color = FOLDER_COLOR_CLASSES[folder.color]?.hex || '#62D6C5';
      const node: MapNode = {
        id: folder.id,
        label: folder.name,
        type: 'folder',
        x,
        y,
        r: 18,
        brightness: 0.96,
        color,
        parentId: folder.parentId || 'root',
        rawFolder: folder,
      };
      builtNodes.push(node);
      nodeMap.set(folder.id, node);
    });

    activeFolders.forEach((folder) => {
      const target = nodeMap.get(folder.id);
      const source = nodeMap.get(folder.parentId || 'root') || builtNodes[0];
      if (target && source) builtEdges.push({ from: source, to: target, kind: 'constellation' });
    });

    // Group files around their constellation folder (or root)
    const grouped = new Map<string, FileItem[]>();
    for (const file of activeFiles) {
      const parentKey = file.folderId && nodeMap.has(file.folderId) ? file.folderId : 'root';
      const list = grouped.get(parentKey) || [];
      list.push(file);
      grouped.set(parentKey, list);
    }

    grouped.forEach((groupFiles, parentKey) => {
      const anchor = nodeMap.get(parentKey) || builtNodes[0];
      const clusterRadius = anchor.type === 'root' ? 105 : 68;
      if (anchor.type === 'folder') {
        builtHalos.push({
          id: `halo-${anchor.id}`,
          x: anchor.x,
          y: anchor.y,
          rx: clusterRadius + 22,
          ry: clusterRadius + 16,
          color: anchor.color,
        });
      }

      const capped = groupFiles.slice(0, 28);
      let prevStar: MapNode | null = null;
      capped.forEach((file, idx) => {
        const angle = (idx / Math.max(1, capped.length)) * Math.PI * 2 + 0.35;
        const radius =
          anchor.type === 'root'
            ? 84 + (idx % 3) * 28
            : 48 + (idx % 2) * 24;
        const memDate = file.capturedAt || file.updatedAt || file.createdAt;
        const brightness = computeStarBrightness(memDate, now);
        const node: MapNode = {
          id: file.id,
          label: file.name,
          type: 'file',
          x: anchor.x + Math.cos(angle) * radius,
          y: anchor.y + Math.sin(angle) * radius,
          r: computeStarRadius(file.size),
          brightness,
          color: CATEGORY_ACCENTS[file.category]?.hex || '#8FA3C4',
          category: file.category,
          size: file.size,
          rawFile: file,
        };
        builtNodes.push(node);
        builtEdges.push({ from: anchor, to: node, kind: 'star' });
        // Connect adjacent sibling stars softly to form constellation geometry
        if (prevStar && capped.length >= 3) {
          builtEdges.push({ from: prevStar, to: node, kind: 'star' });
        }
        prevStar = node;
      });
    });

    return { nodes: builtNodes, edges: builtEdges, halos: builtHalos };
  }, [activeFiles, activeFolders]);

  const matches = useMemo(
    () => findConstellationMatches(nodes, nodeQuery),
    [nodes, nodeQuery]
  );

  const safeMatchIndex = matches.length > 0 ? matchIndex % matches.length : 0;
  const focusedMatch = matches[safeMatchIndex] || null;
  const matchIdSet = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);

  // Search flies camera smoothly to the active matched constellation or star
  useEffect(() => {
    if (!nodeQuery.trim()) {
      setMatchIndex(0);
      setScale(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    if (focusedMatch) {
      const targetZoom = focusedMatch.type === 'folder' ? 1.5 : 1.85;
      const next = computeFlyToTransform2D(focusedMatch.x, focusedMatch.y, VIEW_W, VIEW_H, targetZoom);
      setScale(next.scale);
      setPan({ x: next.x, y: next.y });
      setHovered(focusedMatch);
    }
  }, [nodeQuery, focusedMatch?.id]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-node]')) return;
    setIsDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };
  const handlePointerUp = () => {
    setIsDragging(false);
    dragRef.current = null;
  };

  const resetCamera = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setNodeQuery('');
    setHovered(null);
  };

  return (
    <div className="space-y-5 mj-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs text-[var(--mj-accent)]">
            তারামণ্ডল · খোপগুলো নক্ষত্রপুঞ্জ, ফাইলগুলো উজ্জ্বল তারা
          </p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold leading-tight">
            তারামণ্ডল
          </h1>
        </div>

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-3 py-1.5 rounded-[7px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === '2d'
                  ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              ২ডি আকাশ মানচিত্র
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-3 py-1.5 rounded-[7px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === '3d'
                  ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              ৩ডি গ্যালাক্সি
            </button>
          </div>
          {viewMode === '2d' && (
            <>
              <button
                type="button"
                aria-label="ছোট করুন"
                onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.18).toFixed(2))))}
                className="p-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="মানচিত্র রিসেট করুন"
                onClick={resetCamera}
                className="p-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="বড় করুন"
                onClick={() => setScale((s) => Math.min(2.3, Number((s + 0.18).toFixed(2))))}
                className="p-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Desktop 3D Orbital File Galaxy (lazy loaded only when selected) */}
      {viewMode === '3d' && (
        <div className="hidden md:block">
          <React.Suspense
            fallback={
              <div className="h-[560px] lg:h-[640px] rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] flex items-center justify-center text-sm text-[var(--mj-text-muted)]">
                ৩ডি নক্ষত্রপুঞ্জ তৈরি হচ্ছে…
              </div>
            }
          >
            <FileGalaxy3D
              files={files}
              folders={folders}
              filter={mapFilter}
              onFilterChange={setMapFilter}
              searchQuery={nodeQuery}
              onSearchChange={(q) => {
                setNodeQuery(q);
                setMatchIndex(0);
              }}
              focusNodeId={focusedMatch?.id || null}
              onOpenFolder={onOpenFolder}
              onPreviewFile={onPreviewFile}
              onFallbackRequested={() => setViewMode('2d')}
            />
          </React.Suspense>
        </div>
      )}

      {/* Filter & search-to-fly bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${viewMode === '3d' ? 'md:hidden' : ''}`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            { id: 'all', label: 'সবকিছু' },
            { id: 'folders', label: 'শুধু খোপ' },
            { id: 'starred', label: 'প্রিয় তালিকা' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMapFilter(item.id)}
              className={`min-h-[36px] px-3 py-1.5 border text-xs transition-colors cursor-pointer ${
                mapFilter === item.id
                  ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/14 text-[var(--mj-text)] font-semibold'
                  : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setConnectMode((v) => !v);
              setPendingStarId(null);
            }}
            className={`min-h-[36px] px-3 py-1.5 border text-xs transition-colors cursor-pointer whitespace-nowrap ${
              connectMode
                ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)] text-[#0B1026] font-semibold'
                : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-accent)] hover:border-[var(--mj-accent)]'
            }`}
          >
            {connectMode ? (pendingStarId ? 'দ্বিতীয় তারা ছুঁয়ে দিন…' : 'প্রথম তারা ছুঁয়ে দিন…') : 'তারা জুড়ে সংগ্রহ গড়ুন'}
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--mj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={nodeQuery}
              onChange={(e) => {
                setNodeQuery(e.target.value);
                setMatchIndex(0);
              }}
              placeholder="খুঁজলে ক্যামেরা সেখানে উড়ে যাবে…"
              aria-label="মানচিত্রে খুঁজুন"
              className="w-full min-h-[38px] pl-8 pr-8 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs outline-none focus:border-[var(--mj-primary)]"
            />
            {nodeQuery && (
              <button
                type="button"
                aria-label="খোঁজ মুছুন"
                onClick={resetCamera}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {nodeQuery.trim() && matches.length > 0 && (
            <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--mj-primary)]/40 bg-[var(--mj-surface)] px-2 py-1 text-xs tabular-nums shrink-0">
              <button
                type="button"
                aria-label="আগের মিল"
                onClick={() => setMatchIndex((i) => (i - 1 + matches.length) % matches.length)}
                className="p-0.5 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[var(--mj-text)] px-0.5">
                {formatNumberBn(safeMatchIndex + 1)}/{formatNumberBn(matches.length)}
              </span>
              <button
                type="button"
                aria-label="পরের মিল"
                onClick={() => setMatchIndex((i) => (i + 1) % matches.length)}
                className="p-0.5 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Interactive 2D Sky Map (desktop + crisp lightweight mobile view) */}
      <div
        className={`${viewMode === '2d' ? 'block' : 'hidden md:hidden'} relative rounded-[18px] border border-[var(--mj-border)] overflow-hidden h-[340px] sm:h-[460px] md:h-[540px]`}
        style={{
          background:
            'radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--mj-primary) 12%, var(--mj-surface)) 0%, var(--mj-bg) 78%)',
        }}
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="w-full h-full cursor-grab active:cursor-grabbing select-none touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Ambient background sky dust */}
          <g aria-hidden="true" opacity="0.48">
            {[
              [82, 74, 1.5], [164, 162, 1.2], [254, 68, 1.9], [790, 96, 1.5],
              [902, 214, 2.0], [130, 476, 1.6], [858, 512, 1.3], [706, 560, 1.8],
              [344, 548, 1.2], [612, 54, 1.4], [430, 92, 1.2], [932, 398, 1.5],
            ].map(([cx, cy, r], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill={i % 3 === 0 ? '#EBC77C' : i % 2 === 0 ? '#8C9EFF' : '#62D6C5'}
                opacity={0.35 + (i % 4) * 0.14}
              />
            ))}
          </g>

          <g
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: '0 0',
              transition: isDragging ? 'none' : 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Subtle orbital guides */}
            <circle cx="500" cy="310" r="162" fill="none" stroke="var(--mj-border)" strokeDasharray="3 7" opacity="0.55" />
            <circle cx="500" cy="310" r="244" fill="none" stroke="var(--mj-border)" strokeDasharray="2 9" opacity="0.35" />

            {/* Soft constellation cluster halos around folders */}
            {halos.map((h) => (
              <ellipse
                key={h.id}
                cx={h.x}
                cy={h.y}
                rx={h.rx}
                ry={h.ry}
                fill={h.color}
                fillOpacity="0.06"
                stroke={h.color}
                strokeOpacity="0.18"
                strokeDasharray="4 6"
              />
            ))}

            {/* Constellation filament lines */}
            {edges.map((edge, idx) => {
              const isHighlighted =
                (hovered && (hovered.id === edge.from.id || hovered.id === edge.to.id)) ||
                (focusedMatch && (focusedMatch.id === edge.from.id || focusedMatch.id === edge.to.id));
              return (
                <line
                  key={idx}
                  x1={edge.from.x}
                  y1={edge.from.y}
                  x2={edge.to.x}
                  y2={edge.to.y}
                  stroke={edge.kind === 'constellation' ? edge.to.color : 'var(--mj-text-muted)'}
                  strokeOpacity={isHighlighted ? 0.85 : nodeQuery.trim() ? 0.08 : edge.kind === 'constellation' ? 0.44 : 0.2}
                  strokeWidth={isHighlighted ? 2.1 : edge.kind === 'constellation' ? 1.5 : 0.9}
                  style={{ transition: 'stroke-opacity 200ms ease, stroke-width 200ms ease' }}
                />
              );
            })}

            {/* User-drawn brass constellation collection threads */}
            {collectionLines.map((line) => {
              const from = nodes.find((n) => n.id === line.fromId);
              const to = nodes.find((n) => n.id === line.toId);
              if (!from || !to) return null;
              return (
                <line
                  key={line.id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="#C9A45C"
                  strokeOpacity="0.92"
                  strokeWidth="2.1"
                  strokeDasharray="6 4"
                />
              );
            })}

            {/* Stars & Constellations */}
            {nodes.map((node) => {
              const isHovered = hovered?.id === node.id;
              const isFocused = focusedMatch?.id === node.id;
              const hasQuery = Boolean(nodeQuery.trim());
              const isMatch = !hasQuery || node.type === 'root' || matchIdSet.has(node.id);
              const nodeOpacity = isMatch ? node.brightness : 0.16;

              return (
                <g
                  key={node.id}
                  data-node={node.id}
                  transform={`translate(${node.x} ${node.y})`}
                  opacity={nodeOpacity}
                  onMouseEnter={() => setHovered(node)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (connectMode && node.type !== 'root') {
                      if (!pendingStarId) {
                        setPendingStarId(node.id);
                        return;
                      }
                      if (pendingStarId !== node.id) {
                        const firstNode = nodes.find((n) => n.id === pendingStarId);
                        if (firstNode) {
                          const pairKey = buildCollectionPairKey(firstNode.id, node.id);
                          const name = `${firstNode.label.slice(0, 12)} — ${node.label.slice(0, 12)}`;
                          if (!collectionLines.some((l) => l.id === pairKey)) {
                            void createConstellationLine(token, {
                              fromId: firstNode.id,
                              toId: node.id,
                              fromLabel: firstNode.label,
                              toLabel: node.label,
                              name,
                            })
                              .then((saved) => {
                                setCollectionLines((prev) =>
                                  prev.some((l) => l.id === saved.id) ? prev : [saved, ...prev]
                                );
                              })
                              .catch(() => {
                                // ignore transient save failure
                              });
                          }
                        }
                      }
                      setPendingStarId(null);
                      return;
                    }
                    if (node.type === 'folder' && node.rawFolder) onOpenFolder(node.rawFolder.id);
                    else if (node.type === 'file' && node.rawFile) onPreviewFile(node.rawFile);
                    else resetCamera();
                  }}
                  className="cursor-pointer"
                  style={{ transition: 'opacity 250ms ease' }}
                >
                  {/* Focus target ring for search fly-to or pending collection star */}
                  {(isFocused || pendingStarId === node.id) && (
                    <circle
                      r={node.r + 12}
                      fill="none"
                      stroke="#C9A45C"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                    />
                  )}

                  {/* Subtle halo */}
                  <circle
                    r={isHovered || isFocused ? node.r + 8 : node.r + 4}
                    fill={node.color}
                    fillOpacity={isFocused ? 0.28 : 0.12 + node.brightness * 0.1}
                  />

                  {node.type === 'file' ? (
                    <>
                      <circle
                        r={isHovered || isFocused ? node.r + 2 : node.r}
                        fill={node.color}
                        fillOpacity={0.28 + node.brightness * 0.45}
                        stroke={isFocused ? '#EBC77C' : node.color}
                        strokeWidth={isHovered || isFocused ? 2 : 1.1}
                      />
                      <circle
                        r={Math.max(2.2, node.r * 0.36)}
                        fill="#FFFFFF"
                        fillOpacity={node.brightness}
                      />
                    </>
                  ) : (
                    <>
                      <circle
                        r={isHovered || isFocused ? node.r + 2 : node.r}
                        fill="var(--mj-surface)"
                        stroke={isFocused ? '#EBC77C' : node.color}
                        strokeWidth={node.type === 'root' ? 2.4 : 1.9}
                      />
                      <circle
                        r={node.type === 'root' ? 6.5 : 5}
                        fill={node.color}
                      />
                    </>
                  )}

                  {(node.type !== 'file' || isHovered || isFocused) && (
                    <text
                      y={node.r + 20}
                      textAnchor="middle"
                      fill="var(--mj-text)"
                      fontSize={node.type === 'root' ? 16 : 14}
                      fontWeight={node.type === 'file' ? 500 : 600}
                    >
                      {node.label.length > 20 ? `${node.label.slice(0, 18)}…` : node.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Legend & hover detail */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-3 pointer-events-none">
          <div className="hidden sm:flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/90 px-3 py-1.5 text-xs">
            {(['image', 'video', 'document', 'audio', 'archive'] as FileCategory[]).map((cat) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CATEGORY_ACCENTS[cat].hex }} />
                <span className="text-[var(--mj-text-muted)]">{CATEGORY_LABELS_BN[cat]}</span>
              </span>
            ))}
          </div>

          {hovered && (
            <div className="ml-auto rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/95 px-3.5 py-2 text-xs space-y-0.5 shadow-lg max-w-[260px]">
              <div className="font-semibold truncate text-[var(--mj-text)]">{hovered.label}</div>
              <div className="text-[var(--mj-text-muted)] tabular-nums">
                {hovered.type === 'root'
                  ? `${formatNumberBn(activeFolders.length)} খোপ · ${formatNumberBn(activeFiles.length)} ফাইল`
                  : hovered.type === 'folder'
                  ? 'ক্লিক করে খোপটি খুলুন'
                  : `${hovered.category ? CATEGORY_LABELS_BN[hovered.category] : ''} · ${formatBytesBn(hovered.size || 0)}`}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Saved user-drawn constellation collections */}
      {collectionLines.length > 0 && (
        <section
          aria-label="আপনার আঁকা তারা-সংগ্রহ"
          className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs font-medium text-[var(--mj-accent)]">
              আপনার আঁকা তারা-সংগ্রহ ({formatNumberBn(collectionLines.length)})
            </h2>
            <button
              type="button"
              onClick={() => {
                void clearVaultConstellationLines(token)
                  .then(() => setCollectionLines([]))
                  .catch(() => undefined);
              }}
              className="text-[11px] text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer transition-colors"
            >
              সব মুছুন
            </button>
          </div>
          <ul className="divide-y divide-[var(--mj-border)]">
            {collectionLines.map((line) => (
              <li key={line.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <span className="text-[var(--mj-text)] truncate">
                  {line.fromLabel} <span className="text-[var(--mj-accent)] mx-1">↔</span> {line.toLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void deleteConstellationLine(token, line.id)
                      .then(() =>
                        setCollectionLines((prev) => prev.filter((item) => item.id !== line.id))
                      )
                      .catch(() => undefined);
                  }}
                  className="text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer shrink-0"
                  aria-label={`${line.name} সংগ্রহ মুছুন`}
                >
                  মুছুন
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Empty state or quick clickable list on mobile */}
      {activeFolders.length === 0 && activeFiles.length === 0 ? (
        <div className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 text-center text-sm text-[var(--mj-text-muted)]">
          আকাশ মানচিত্র দেখার জন্য অন্তত একটি খোপ বা ফাইল যোগ করুন।
        </div>
      ) : (
        <div className="md:hidden space-y-2.5">
          {activeFolders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => onOpenFolder(folder.id)}
              className="w-full flex items-center gap-3 p-3.5 rounded-[14px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-left cursor-pointer"
            >
              <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
              <span className="font-medium text-sm truncate">{folder.name}</span>
            </button>
          ))}
          {activeFiles.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => onPreviewFile(file)}
              className="w-full flex items-center gap-3 p-3 rounded-[14px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-left cursor-pointer"
            >
              <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{file.name}</div>
                <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">{formatBytesBn(file.size)}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

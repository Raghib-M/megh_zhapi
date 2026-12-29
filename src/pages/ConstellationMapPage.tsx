import React, { useMemo, useRef, useState } from 'react';
import { Maximize2, Search, ZoomIn, ZoomOut } from 'lucide-react';
import type { FileCategory, FileItem, Folder } from '../types/cloud';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FOLDER_COLOR_CLASSES, FolderGlyph } from '../components/FolderGlyph';
import { CATEGORY_LABELS_BN, formatBytesBn, formatNumberBn } from '../utils/formatBn';

const FileGalaxy3D = React.lazy(() =>
  import('../components/three/FileGalaxy3D').then((m) => ({ default: m.FileGalaxy3D }))
);

interface ConstellationMapPageProps {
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
  color: string;
  category?: FileCategory;
  size?: number;
  parentId?: string;
  rawFolder?: Folder;
  rawFile?: FileItem;
}

export const ConstellationMapPage: React.FC<ConstellationMapPageProps> = ({
  files,
  folders,
  onOpenFolder,
  onPreviewFile,
}) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState<MapNode | null>(null);
  const [mapFilter, setMapFilter] = useState<'all' | 'folders' | 'starred'>('all');
  const [nodeQuery, setNodeQuery] = useState('');
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const activeFolders = useMemo(() => {
    const base = folders.filter((f) => !f.trashed);
    return mapFilter === 'starred' ? base.filter((f) => f.starred) : base;
  }, [folders, mapFilter]);
  const activeFiles = useMemo(() => {
    if (mapFilter === 'folders') return [];
    const base = files.filter((f) => !f.trashed);
    return mapFilter === 'starred' ? base.filter((f) => f.starred) : base;
  }, [files, mapFilter]);

  const queryLower = nodeQuery.trim().toLowerCase();

  const { nodes, edges } = useMemo(() => {
    const builtNodes: MapNode[] = [
      { id: 'root', label: 'আমার ঝাঁপি', type: 'root', x: 500, y: 310, r: 30, color: '#8EA2FF' },
    ];
    const builtEdges: Array<{ from: MapNode; to: MapNode }> = [];
    const nodeMap = new Map<string, MapNode>([['root', builtNodes[0]]]);

    const folderCount = activeFolders.length;
    activeFolders.forEach((folder, idx) => {
      const angle = (idx / Math.max(1, folderCount)) * Math.PI * 2 - Math.PI / 2;
      const dist = folder.parentId ? 235 : 155;
      const x = 500 + Math.cos(angle) * dist;
      const y = 310 + Math.sin(angle) * dist;
      const node: MapNode = {
        id: folder.id,
        label: folder.name,
        type: 'folder',
        x,
        y,
        r: 22,
        color: FOLDER_COLOR_CLASSES[folder.color]?.hex || '#7EF0D4',
        parentId: folder.parentId || 'root',
        rawFolder: folder,
      };
      builtNodes.push(node);
      nodeMap.set(folder.id, node);
    });

    activeFolders.forEach((folder) => {
      const target = nodeMap.get(folder.id);
      const source = nodeMap.get(folder.parentId || 'root') || builtNodes[0];
      if (target && source) builtEdges.push({ from: source, to: target });
    });

    // Place files in orbital rings around their parent folder or root
    const grouped = new Map<string, FileItem[]>();
    for (const file of activeFiles) {
      const parentKey = file.folderId && nodeMap.has(file.folderId) ? file.folderId : 'root';
      const list = grouped.get(parentKey) || [];
      list.push(file);
      grouped.set(parentKey, list);
    }

    grouped.forEach((groupFiles, parentKey) => {
      const anchor = nodeMap.get(parentKey) || builtNodes[0];
      groupFiles.slice(0, 28).forEach((file, idx) => {
        const angle = (idx / Math.max(1, groupFiles.length)) * Math.PI * 2 + 0.35;
        const radius = anchor.type === 'root' ? 88 + (idx % 3) * 28 : 54 + (idx % 2) * 24;
        const node: MapNode = {
          id: file.id,
          label: file.name,
          type: 'file',
          x: anchor.x + Math.cos(angle) * radius,
          y: anchor.y + Math.sin(angle) * radius,
          r: Math.min(13, Math.max(7, 7 + Math.log10(Math.max(1, file.size / 1024)))),
          color: CATEGORY_ACCENTS[file.category]?.hex || '#94A3B8',
          category: file.category,
          size: file.size,
          rawFile: file,
        };
        builtNodes.push(node);
        builtEdges.push({ from: anchor, to: node });
      });
    });

    return { nodes: builtNodes, edges: builtEdges };
  }, [activeFiles, activeFolders]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-node]')) return;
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
    dragRef.current = null;
  };

  return (
    <div className="space-y-5 mj-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">ফাইলের মানচিত্র</h1>
          <p className="text-xs sm:text-sm text-[var(--mj-text-muted)]">
            আপনার খোপ ও ফাইলগুলোর পারস্পরিক সম্পর্ক নক্ষত্রপুঞ্জের মতো দেখুন।
          </p>
        </div>
        <div className="hidden md:flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                viewMode === '3d'
                  ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              ৩ডি গ্যালাক্সি
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                viewMode === '2d'
                  ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                  : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              ২ডি মানচিত্র
            </button>
          </div>
          {viewMode === '2d' && (
            <>
              <button
                type="button"
                aria-label="ছোট করুন"
                onClick={() => setScale((s) => Math.max(0.55, Number((s - 0.15).toFixed(2))))}
                className="p-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="মানচিত্র রিসেট করুন"
                onClick={() => {
                  setScale(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="p-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="বড় করুন"
                onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
                className="p-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Desktop 3D Orbital File Galaxy */}
      {viewMode === '3d' && (
        <div className="hidden md:block">
          <React.Suspense
            fallback={
              <div className="h-[560px] lg:h-[640px] rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/70 animate-pulse flex items-center justify-center text-sm text-[var(--mj-text-muted)]">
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
              onSearchChange={setNodeQuery}
              onOpenFolder={onOpenFolder}
              onPreviewFile={onPreviewFile}
              onFallbackRequested={() => setViewMode('2d')}
            />
          </React.Suspense>
        </div>
      )}

      {/* Filter & search bar (shown for 2D map & mobile list) */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${viewMode === '3d' ? 'md:hidden' : ''}`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            { id: 'all', label: 'সবকিছু' },
            { id: 'folders', label: 'শুধু খোপ' },
            { id: 'starred', label: 'প্রিয় তালিকা' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMapFilter(item.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                mapFilter === item.id
                  ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/14 text-[var(--mj-primary)] font-medium'
                  : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--mj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={nodeQuery}
            onChange={(e) => setNodeQuery(e.target.value)}
            placeholder="মানচিত্রে খুঁজুন…"
            aria-label="মানচিত্রে খুঁজুন"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs outline-none focus:border-[var(--mj-primary)]"
          />
        </div>
      </div>

      {/* Desktop interactive 2D constellation fallback canvas */}
      <div className={`${viewMode === '2d' ? 'hidden md:block' : 'hidden'} relative rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 overflow-hidden h-[540px] mj-canvas-texture`}>
        <svg
          viewBox="0 0 1000 620"
          className="w-full h-full cursor-grab active:cursor-grabbing select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Ambient background twinkle stars */}
          <g aria-hidden="true" opacity="0.45">
            {[
              [95, 88, 1.8, 0],
              [180, 190, 1.4, 0.8],
              [270, 74, 2.0, 1.6],
              [820, 110, 1.6, 0.4],
              [910, 240, 2.2, 1.2],
              [140, 480, 1.7, 2.0],
              [865, 505, 1.5, 0.5],
              [710, 560, 1.9, 1.4],
              [340, 550, 1.3, 0.9],
              [620, 62, 1.6, 1.9],
            ].map(([cx, cy, r, delay], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill={i % 2 === 0 ? 'var(--mj-primary)' : 'var(--mj-secondary)'}
                className="mj-node-halo"
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
          </g>

          <g transform={`translate(${pan.x} ${pan.y}) scale(${scale})`}>
            {/* Subtle rotating orbital rings */}
            <g className="mj-constellation-orbit">
              <circle cx="500" cy="310" r="155" fill="none" stroke="var(--mj-border)" strokeDasharray="4 6" opacity="0.55" />
              <circle cx="500" cy="310" r="245" fill="none" stroke="var(--mj-border)" strokeDasharray="2 8" opacity="0.4" />
            </g>

            {/* Animated energy edges */}
            {edges.map((edge, idx) => {
              const isHighlighted =
                hovered && (hovered.id === edge.from.id || hovered.id === edge.to.id);
              return (
                <line
                  key={idx}
                  x1={edge.from.x}
                  y1={edge.from.y}
                  x2={edge.to.x}
                  y2={edge.to.y}
                  stroke={edge.to.color}
                  strokeOpacity={isHighlighted ? 0.85 : 0.34}
                  strokeWidth={isHighlighted ? 2.4 : edge.to.type === 'folder' ? 1.8 : 1.15}
                  className="mj-constellation-edge transition-all duration-200"
                />
              );
            })}

            {/* Nodes */}
            {nodes.map((node, idx) => {
              const isHovered = hovered?.id === node.id;
              const matchesSearch = !queryLower || node.label.toLowerCase().includes(queryLower);
              return (
                <g
                  key={node.id}
                  data-node={node.id}
                  transform={`translate(${node.x} ${node.y})`}
                  opacity={matchesSearch || node.type === 'root' ? 1 : 0.22}
                  onMouseEnter={() => setHovered(node)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (node.type === 'folder' && node.rawFolder) onOpenFolder(node.rawFolder.id);
                    else if (node.type === 'file' && node.rawFile) onPreviewFile(node.rawFile);
                    else onOpenFolder('');
                  }}
                  className="cursor-pointer transition-opacity duration-200"
                >
                  <circle
                    r={isHovered ? node.r + 12 : node.r + 6}
                    fill={node.color}
                    className="mj-node-halo transition-all duration-200"
                    style={{ animationDelay: `${(idx % 6) * 0.6}s` }}
                  />
                  <circle
                    r={isHovered ? node.r + 2.5 : node.r}
                    fill="var(--mj-bg)"
                    stroke={node.color}
                    strokeWidth={isHovered ? 2.8 : node.type === 'root' ? 2.5 : node.type === 'folder' ? 2 : 1.6}
                    className="transition-all duration-200"
                  />
                  <circle
                    r={isHovered ? (node.type === 'file' ? 4.5 : 8) : node.type === 'file' ? 3 : 6}
                    fill={node.color}
                    className="transition-all duration-200"
                  />
                  {(node.type !== 'file' || isHovered) && (
                    <text
                      y={node.r + 18}
                      textAnchor="middle"
                      fill="var(--mj-text)"
                      fontSize={node.type === 'root' ? 13 : 11}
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
        <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4 pointer-events-none">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/90 backdrop-blur px-3 py-2 text-xs">
            {(['image', 'video', 'document', 'audio', 'archive'] as FileCategory[]).map((cat) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: CATEGORY_ACCENTS[cat].hex }} />
                <span>{CATEGORY_LABELS_BN[cat]}</span>
              </span>
            ))}
          </div>

          {hovered && (
            <div className="mj-modal-in rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/95 backdrop-blur px-3.5 py-2.5 text-xs space-y-0.5 shadow-lg">
              <div className="font-semibold">{hovered.label}</div>
              <div className="text-[var(--mj-text-muted)]">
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

      {/* Conventional mobile fallback */}
      <div className="md:hidden space-y-4">
        <p className="text-xs text-[var(--mj-text-muted)]">
          ছোট পর্দায় সহজ ব্রাউজিংয়ের জন্য তালিকা আকারে দেখানো হচ্ছে।
        </p>
        {activeFolders.length === 0 && activeFiles.length === 0 ? (
          <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 text-center text-sm text-[var(--mj-text-muted)]">
            মানচিত্র দেখার জন্য অন্তত একটি খোপ বা ফাইল যোগ করুন।
          </div>
        ) : (
          <div className="space-y-3">
            {activeFolders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => onOpenFolder(folder.id)}
                className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] text-left cursor-pointer"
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
                className="w-full flex items-center gap-3 p-3 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] text-left cursor-pointer"
              >
                <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{file.name}</div>
                  <div className="text-xs text-[var(--mj-text-muted)]">{formatBytesBn(file.size)}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

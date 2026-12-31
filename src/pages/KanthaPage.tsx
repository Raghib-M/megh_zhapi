import React, { useMemo, useState } from 'react';
import { Download, Grid3x3, Table2, X } from 'lucide-react';
import type { FileItem, Folder } from '../types/cloud';
import {
  buildSampleKanthaFiles,
  getDensityLabelBn,
  getMotifForCategory,
  getStitchDensityTier,
  groupFilesByMonthRows,
  KANTHA_MOTIF_ORDER,
  KANTHA_MOTIFS,
  type KanthaMonthRow,
  type KanthaMotifKind,
  type KanthaSampleFile,
  type KanthaStitchNode,
} from '../utils/kanthaLayout';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { generateFolderAlpana } from '../utils/alpanaGenerator';
import { AlpanaCover } from '../components/AlpanaCover';
import {
  exportKanthaToPng,
  KanthaMotifSvg,
  KanthaPlatePreview,
} from '../components/prototype/KanthaMotifSvg';

interface KanthaPageProps {
  files: FileItem[];
  folders?: Folder[];
  dayMode: boolean;
  calmMode: boolean;
  onPreviewFile: (file: FileItem) => void;
  onTriggerUpload: () => void;
}

const STITCH_BATCH_SIZE = 180;
const RECENT_STITCH_WINDOW_MS = 10 * 60 * 1000;

function toKanthaEntry(file: FileItem, folderNameMap: Map<string, string>): KanthaSampleFile {
  const dt = file.capturedAt || file.createdAt;
  const iso = dt.toISOString().slice(0, 10);
  const label = dt.toLocaleDateString('bn-BD', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const toneByCat: Record<FileItem['category'], KanthaSampleFile['plateTone']> = {
    image: 'teal',
    document: 'brass',
    audio: 'indigo',
    video: 'shiuli',
    archive: 'slate',
    other: 'slate',
  };
  return {
    id: file.id,
    name: file.name,
    category: file.category,
    folderName: file.folderId ? folderNameMap.get(file.folderId) || 'খোপে সংরক্ষিত' : 'মূল ঝাঁপি',
    sizeBytes: file.size,
    dateIso: iso,
    capturedLabelBn: label,
    noteBn: file.description || `${KANTHA_MOTIFS[getMotifForCategory(file.category)].meaningBn}।`,
    starred: file.starred,
    plateTone: toneByCat[file.category],
  };
}

/**
 * নকশি কাঁথা — live quilt view connected to the user's real vault files,
 * paired with deterministic Folder আলপনা filters and 5,000-file progressive stitching.
 */
export const KanthaPage: React.FC<KanthaPageProps> = ({
  files,
  folders = [],
  dayMode,
  calmMode,
  onPreviewFile,
  onTriggerUpload,
}) => {
  const activeRealFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const activeFolders = useMemo(() => folders.filter((f) => !f.trashed), [folders]);
  const [showSampleWhenEmpty, setShowSampleWhenEmpty] = useState(false);
  const [motifFilter, setMotifFilter] = useState<'all' | KanthaMotifKind>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [displayMode, setDisplayMode] = useState<'quilt' | 'table'>('quilt');
  const [visibleLimit, setVisibleLimit] = useState<number>(STITCH_BATCH_SIZE);
  const [selectedNode, setSelectedNode] = useState<KanthaStitchNode | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const usingSample = activeRealFiles.length === 0 && showSampleWhenEmpty;

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of activeFolders) map.set(folder.id, folder.name);
    return map;
  }, [activeFolders]);

  const filesByFolder = useMemo(() => {
    const map = new Map<string, FileItem[]>();
    for (const file of activeRealFiles) {
      if (!file.folderId) continue;
      const list = map.get(file.folderId);
      if (list) list.push(file);
      else map.set(file.folderId, [file]);
    }
    return map;
  }, [activeRealFiles]);

  const recentFileIds = useMemo(() => {
    const now = Date.now();
    const ids = new Set<string>();
    for (const file of activeRealFiles) {
      if (now - file.createdAt.getTime() <= RECENT_STITCH_WINDOW_MS) {
        ids.add(file.id);
      }
    }
    return ids;
  }, [activeRealFiles]);

  const entries = useMemo<KanthaSampleFile[]>(() => {
    if (activeRealFiles.length > 0) {
      const scoped =
        folderFilter === 'all'
          ? activeRealFiles
          : activeRealFiles.filter((f) => f.folderId === folderFilter);
      return scoped.map((f) => toKanthaEntry(f, folderNameMap));
    }
    if (!showSampleWhenEmpty) return [];
    const sample = buildSampleKanthaFiles();
    return folderFilter === 'all' ? sample : sample.filter((f) => f.folderName === folderFilter);
  }, [activeRealFiles, folderFilter, folderNameMap, showSampleWhenEmpty]);

  const monthRows = useMemo(() => groupFilesByMonthRows(entries), [entries]);

  const filteredRows = useMemo(() => {
    if (motifFilter === 'all') return monthRows;
    return monthRows
      .map((row) => ({
        ...row,
        nodes: row.nodes.filter((n) => n.motif === motifFilter),
      }))
      .filter((row) => row.nodes.length > 0);
  }, [monthRows, motifFilter]);

  const totalFilteredCount = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.nodes.length, 0),
    [filteredRows]
  );

  // Progressive stitch rendering keeps 5,000-file vaults crisp at 60 fps while totals/exports remain exact
  const visibleRows = useMemo<KanthaMonthRow[]>(() => {
    if (totalFilteredCount <= visibleLimit) return filteredRows;
    let remaining = visibleLimit;
    const out: KanthaMonthRow[] = [];
    for (const row of filteredRows) {
      if (remaining <= 0) break;
      if (row.nodes.length <= remaining) {
        out.push(row);
        remaining -= row.nodes.length;
      } else {
        out.push({ ...row, nodes: row.nodes.slice(0, remaining) });
        remaining = 0;
      }
    }
    return out;
  }, [filteredRows, totalFilteredCount, visibleLimit]);

  const totalBytes = useMemo(() => entries.reduce((s, f) => s + f.sizeBytes, 0), [entries]);
  const hiddenCount = Math.max(0, totalFilteredCount - visibleLimit);

  const handleOpenNode = (node: KanthaStitchNode) => {
    if (!usingSample) {
      const real = activeRealFiles.find((f) => f.id === node.file.id);
      if (real) {
        onPreviewFile(real);
        return;
      }
    }
    setSelectedNode(node);
  };

  const handleExport = (mode: 'poster' | 'wallpaper') => {
    exportKanthaToPng(filteredRows.length > 0 ? filteredRows : monthRows, mode, dayMode);
    setExportNotice(
      mode === 'poster'
        ? 'পোস্টার (১২০০×১৬০০) ডাউনলোড শুরু হয়েছে।'
        : 'ওয়ালপেপার (১৯২০×১০৮০) ডাউনলোড শুরু হয়েছে।'
    );
    window.setTimeout(() => setExportNotice(null), 3200);
  };

  const hasAnySourceFiles = activeRealFiles.length > 0 || showSampleWhenEmpty;

  return (
    <div className="space-y-6">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs tracking-[0.12em] text-[var(--mj-accent)]">
            {usingSample ? 'নমুনা কাঁথা · প্রদর্শনী' : 'আপনার ফাইলে বোনা জীবন্ত কাঁথা'}
          </p>
          <h1 className="mj-font-display text-3xl sm:text-4xl text-[var(--mj-text)] leading-tight">
            নকশি কাঁথা
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--mj-text-muted)] leading-relaxed">
            প্রতিটি ফাইল একটি হাতে বোনা ফোঁড় — ফুল (ছবি), কলকা (নথি), ঢেউ (অডিও), মাছ (ভিডিও) ও ধানের শীষ (অন্যান্য)।
          </p>
        </div>

        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('poster')}
              className="min-h-[40px] inline-flex items-center gap-2 px-3.5 text-sm border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
              <span>পোস্টার</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('wallpaper')}
              className="min-h-[40px] inline-flex items-center gap-2 px-3.5 text-sm border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
              <span>ওয়ালপেপার</span>
            </button>
          </div>
        )}
      </section>

      {exportNotice && (
        <p className="text-sm text-[var(--mj-secondary)]">{exportNotice}</p>
      )}

      {/* Folder আলপনা Filter Strip (real vault folders only) */}
      {!usingSample && activeFolders.length > 0 && (
        <section aria-label="খোপের আলপনা অনুযায়ী ছাঁকুন" className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs tracking-[0.1em] text-[var(--mj-accent)]">খোপের আলপনা</p>
            {folderFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setFolderFilter('all');
                  setVisibleLimit(STITCH_BATCH_SIZE);
                }}
                className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] underline underline-offset-4 cursor-pointer"
              >
                সব খোপ দেখুন
              </button>
            )}
          </div>
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
            {activeFolders.slice(0, 12).map((folder) => {
              const folderFiles = filesByFolder.get(folder.id) ?? [];
              if (folderFiles.length === 0) return null;
              const spec = generateFolderAlpana(folder.id, folderFiles);
              const selected = folderFilter === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    setFolderFilter((cur) => (cur === folder.id ? 'all' : folder.id));
                    setVisibleLimit(STITCH_BATCH_SIZE);
                  }}
                  className={`shrink-0 flex items-center gap-2.5 px-3 py-2 border text-left cursor-pointer transition-colors ${
                    selected
                      ? 'border-[var(--mj-accent)] bg-[var(--mj-elevated)] text-[var(--mj-text)]'
                      : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:border-[var(--mj-accent)]/60 hover:text-[var(--mj-text)]'
                  }`}
                >
                  <AlpanaCover spec={spec} size={32} dayMode={dayMode} />
                  <div className="min-w-0">
                    <div className="text-xs font-medium whitespace-nowrap max-w-[120px] truncate">
                      {folder.name}
                    </div>
                    <div className="text-[11px] opacity-75 tabular-nums whitespace-nowrap">
                      {formatNumberBn(folderFiles.length)} টি ফোঁড়
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!hasAnySourceFiles ? (
        <section className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-8 sm:p-12 text-center space-y-4">
          <div className="mx-auto w-20 h-20 flex items-center justify-center border border-[var(--mj-border)]">
            <KanthaMotifSvg motif="phul" densityTier={2} size={58} dayMode={dayMode} />
          </div>
          <h2 className="mj-font-display text-2xl text-[var(--mj-text)]">
            এখনো কোনো ফোঁড় বোনা হয়নি
          </h2>
          <p className="text-sm text-[var(--mj-text-muted)] max-w-md mx-auto leading-relaxed">
            আপনার প্রথম ফাইলটি আপলোড করলে সেটি এই নকশি কাঁথার প্রথম ফোঁড় হিসেবে যুক্ত হবে।
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="min-h-[42px] px-5 text-sm font-medium bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] cursor-pointer"
            >
              প্রথম ফাইল যোগ করুন
            </button>
            <button
              type="button"
              onClick={() => setShowSampleWhenEmpty(true)}
              className="min-h-[42px] px-5 text-sm border border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer"
            >
              নমুনা কাঁথা দেখুন
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--mj-border)]">
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="নকশার ধরন">
              <button
                type="button"
                role="tab"
                aria-selected={motifFilter === 'all'}
                onClick={() => {
                  setMotifFilter('all');
                  setVisibleLimit(STITCH_BATCH_SIZE);
                }}
                className={`min-h-[36px] px-3 text-xs sm:text-sm cursor-pointer whitespace-nowrap transition-colors ${
                  motifFilter === 'all'
                    ? 'bg-[var(--mj-accent)] text-[#0B1026] font-medium'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                সব ({formatNumberBn(entries.length)})
              </button>
              {KANTHA_MOTIF_ORDER.map((kind) => {
                const count = entries.filter((f) => getMotifForCategory(f.category) === kind).length;
                if (count === 0) return null;
                const active = motifFilter === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMotifFilter(kind);
                      setVisibleLimit(STITCH_BATCH_SIZE);
                    }}
                    className={`min-h-[36px] px-3 text-xs sm:text-sm cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--mj-accent)] text-[#0B1026] font-medium'
                        : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    {KANTHA_MOTIFS[kind].labelBn} ({formatNumberBn(count)})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden sm:inline text-xs text-[var(--mj-text-muted)] tabular-nums">
                {formatBytesBn(totalBytes)}
              </span>
              <div className="inline-flex items-center border border-[var(--mj-border)]">
                <button
                  type="button"
                  onClick={() => setDisplayMode('quilt')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer ${
                    displayMode === 'quilt'
                      ? 'bg-[var(--mj-elevated)] text-[var(--mj-text)]'
                      : 'text-[var(--mj-text-muted)]'
                  }`}
                >
                  <Grid3x3 className="w-3.5 h-3.5" />
                  <span>কাঁথা</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('table')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer ${
                    displayMode === 'table'
                      ? 'bg-[var(--mj-elevated)] text-[var(--mj-text)]'
                      : 'text-[var(--mj-text-muted)]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>তালিকা</span>
                </button>
              </div>
            </div>
          </div>

          {displayMode === 'quilt' ? (
            <section
              className={`relative p-4 sm:p-7 border border-[var(--mj-accent)]/60 bg-[var(--mj-surface)] ${
                calmMode ? '' : 'mj-kantha-cloth-breathe'
              }`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2 border border-dashed border-[var(--mj-accent)]/40"
              />
              <div className="relative z-10 divide-y divide-[var(--mj-border)]">
                {visibleRows.map((row) => (
                  <div
                    key={row.monthKey}
                    className="py-5 first:pt-1 last:pb-1 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
                  >
                    <div className="md:col-span-3 space-y-0.5">
                      <div className="mj-font-display text-2xl text-[var(--mj-text)]">{row.labelBn}</div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                        {row.seasonBn} · {formatNumberBn(row.nodes.length)} টি ফোঁড় · {formatBytesBn(row.totalBytes)}
                      </div>
                    </div>
                    <div className="md:col-span-9 grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 2xl:grid-cols-10 gap-2 items-start">
                      {row.nodes.map((node) => {
                        const isFreshStitch = !calmMode && recentFileIds.has(node.file.id);
                        return (
                          <button
                            key={node.file.id}
                            type="button"
                            onClick={() => handleOpenNode(node)}
                            className={`group flex flex-col items-center gap-1.5 py-2 px-1 cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none ${
                              isFreshStitch ? 'mj-verb-phor' : ''
                            }`}
                            aria-label={`${node.file.name} — ${KANTHA_MOTIFS[node.motif].labelBn}, ${node.densityLabelBn}`}
                          >
                            <KanthaMotifSvg
                              motif={node.motif}
                              densityTier={node.densityTier}
                              size={54}
                              dayMode={dayMode}
                            />
                            <span className="max-w-[74px] truncate text-[11px] text-[var(--mj-text-muted)] group-hover:text-[var(--mj-accent)]">
                              {node.file.name.replace(/\.[a-z0-9]+$/i, '')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section className="overflow-x-auto border border-[var(--mj-border)] bg-[var(--mj-surface)]">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--mj-border)] text-xs text-[var(--mj-accent)]">
                    <th className="py-3 px-4 font-medium">মাস</th>
                    <th className="py-3 px-4 font-medium">নকশা</th>
                    <th className="py-3 px-4 font-medium">ফাইলের নাম</th>
                    <th className="py-3 px-4 font-medium">খোপ</th>
                    <th className="py-3 px-4 font-medium">বুনন</th>
                    <th className="py-3 px-4 font-medium text-right">আকার</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mj-border)]">
                  {visibleRows.flatMap((row) =>
                    row.nodes.map((node) => (
                      <tr
                        key={node.file.id}
                        onClick={() => handleOpenNode(node)}
                        className="cursor-pointer hover:bg-[var(--mj-elevated)]/45"
                      >
                        <td className="py-3 px-4 whitespace-nowrap text-[var(--mj-text-muted)]">{row.labelBn}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {KANTHA_MOTIFS[node.motif].labelBn} · {KANTHA_MOTIFS[node.motif].categoryBn}
                        </td>
                        <td className="py-3 px-4 font-medium">{node.file.name}</td>
                        <td className="py-3 px-4 whitespace-nowrap text-[var(--mj-text-muted)]">
                          {node.file.folderName}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-[var(--mj-text-muted)]">
                          {node.densityLabelBn}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          {formatBytesBn(node.file.sizeBytes)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}

          {hiddenCount > 0 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((cur) => cur + STITCH_BATCH_SIZE)}
                className="min-h-[42px] px-5 text-sm border border-[var(--mj-accent)]/60 text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] cursor-pointer tabular-nums"
              >
                আরও ফোঁড় দেখান ({formatNumberBn(hiddenCount)} টি বাকি)
              </button>
            </div>
          )}

          {/* Quiet Motif & Stitch-Density Legend */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5 pt-2">
            {KANTHA_MOTIF_ORDER.map((kind) => {
              const meta = KANTHA_MOTIFS[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setMotifFilter((cur) => (cur === kind ? 'all' : kind));
                    setVisibleLimit(STITCH_BATCH_SIZE);
                  }}
                  className={`text-left flex items-start gap-3 pb-3 border-b cursor-pointer transition-opacity ${
                    motifFilter === kind
                      ? 'border-[var(--mj-accent)] opacity-100'
                      : motifFilter === 'all'
                        ? 'border-[var(--mj-border)] opacity-95 hover:opacity-100'
                        : 'border-[var(--mj-border)] opacity-55 hover:opacity-90'
                  }`}
                >
                  <KanthaMotifSvg motif={kind} densityTier={2} size={34} dayMode={dayMode} className="shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-medium text-[var(--mj-text)]">
                      {meta.labelBn}
                      <span className="mx-1.5 text-xs text-[var(--mj-accent)]" aria-hidden="true">·</span>
                      <span className="text-xs font-normal text-[var(--mj-text-muted)]">{meta.categoryBn}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--mj-text-muted)]">{meta.meaningBn}</p>
                  </div>
                </button>
              );
            })}
          </section>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--mj-text-muted)]">
            <span className="text-[var(--mj-accent)]">ফোঁড়ের ঘনত্ব (ফাইলের আকার):</span>
            {([1, 2, 3] as const).map((tier) => (
              <span key={tier} className="inline-flex items-center gap-2">
                <KanthaMotifSvg motif="phul" densityTier={tier} size={22} dayMode={dayMode} />
                <span>
                  {getDensityLabelBn(tier)} (
                  {tier === 1 ? '২ এমবি এর কম' : tier === 2 ? '২–২০ এমবি' : '২০ এমবি+'})
                </span>
              </span>
            ))}
          </div>
        </>
      )}

      {selectedNode && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
          onClick={() => setSelectedNode(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full overflow-y-auto p-6 sm:p-8 flex flex-col justify-between gap-6 border-l border-[var(--mj-accent)]/60 bg-[var(--mj-bg)]"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs tracking-[0.12em] text-[var(--mj-accent)]">নকশি কাঁথা · বিবরণী</p>
                  <h2 className="mj-font-display text-2xl leading-snug break-words mt-1">
                    {selectedNode.file.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-[var(--mj-border)] cursor-pointer"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <KanthaPlatePreview
                file={selectedNode.file}
                motif={selectedNode.motif}
                densityTier={selectedNode.densityTier}
                dayMode={dayMode}
              />
              <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">{selectedNode.file.noteBn}</p>
              <dl className="divide-y divide-[var(--mj-border)] border-y border-[var(--mj-border)] text-sm">
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">বুনন</dt>
                  <dd>{getDensityLabelBn(getStitchDensityTier(selectedNode.file.sizeBytes))}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">আকার</dt>
                  <dd className="tabular-nums">{formatBytesBn(selectedNode.file.sizeBytes)}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">সংরক্ষিত খোপ</dt>
                  <dd>{selectedNode.file.folderName}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">তারিখ</dt>
                  <dd className="tabular-nums">{selectedNode.file.capturedLabelBn}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              className="w-full min-h-[42px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-medium cursor-pointer"
            >
              ফিরে যান
            </button>
          </aside>
        </div>
      )}
    </div>
  );
};

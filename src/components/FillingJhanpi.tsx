import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Cloud, Copy, Droplets, Trash2 } from 'lucide-react';
import type { FileCategory, FileItem, StorageStats } from '../types/cloud';
import { buildFillingJhanpiLayers, type FillingJhanpiLayer } from '../utils/phase6Helpers';
import { formatBytesBn, formatDateBn, formatNumberBn, formatPercentBn } from '../utils/formatBn';
import { FileTypeIcon } from './FileTypeIcon';

interface FillingJhanpiProps {
  files: FileItem[];
  stats: StorageStats;
  onPreviewFile?: (file: FileItem) => void;
  onTrashFile?: (file: FileItem) => Promise<void>;
  onSelectCategory?: (category: FileCategory) => void;
  isDemo?: boolean;
}

export const FillingJhanpi: React.FC<FillingJhanpiProps> = ({
  files,
  stats,
  onPreviewFile,
  onTrashFile,
  onSelectCategory,
  isDemo = false,
}) => {
  const data = useMemo(() => buildFillingJhanpiLayers(files, stats), [files, stats]);
  const [selectedCategory, setSelectedCategory] = useState<FileCategory | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [vaporBytes, setVaporBytes] = useState<number>(0);
  const prevUsedRef = useRef<number>(data.usedBytes);

  useEffect(() => {
    const prev = prevUsedRef.current;
    if (data.usedBytes < prev && prev - data.usedBytes > 0) {
      setVaporBytes(prev - data.usedBytes);
      const t = window.setTimeout(() => setVaporBytes(0), 2600);
      prevUsedRef.current = data.usedBytes;
      return () => window.clearTimeout(t);
    }
    prevUsedRef.current = data.usedBytes;
  }, [data.usedBytes]);

  const activeLayer: FillingJhanpiLayer | null = useMemo(() => {
    if (data.layers.length === 0) return null;
    if (selectedCategory) {
      return data.layers.find((l) => l.category === selectedCategory) || data.layers[0];
    }
    return data.layers[0];
  }, [data.layers, selectedCategory]);

  const handleTrash = async (file: FileItem) => {
    if (!onTrashFile || isDemo) return;
    setBusyId(file.id);
    try {
      await onTrashFile(file);
    } finally {
      setBusyId(null);
    }
  };

  // Real fill percentage stays honest in the readout; when multiple categories exist
  // inside a lightly used vault, ensure the stack stays tall enough to tap every layer cleanly.
  const rawFillPct = Math.round(data.totalFillRatio * 100);
  const stackHeightPct =
    data.layers.length === 0
      ? 0
      : Math.min(68, Math.max(rawFillPct, 16 + Math.max(0, data.layers.length - 1) * 10));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
      {/* Left: Woven Filling ঝাঁপি Vessel */}
      <div className="lg:col-span-5 flex flex-col items-center gap-4">
        <div className="relative w-full max-w-[270px] mx-auto">
          {/* Exterior measurement ticks (never collide with water layers) */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:flex flex-col justify-between text-[10px] tabular-nums text-[var(--mj-text-muted)]/60 absolute -right-9 top-9 bottom-6"
          >
            <span>১০০%</span>
            <span>৫০%</span>
            <span>০%</span>
          </div>

          {/* Cloud evaporation cue when trash is emptied / storage decreases */}
          {vaporBytes > 0 && (
            <div
              aria-live="polite"
              className="pointer-events-none absolute -top-9 inset-x-0 z-30 flex items-center justify-center gap-1.5 text-xs text-[var(--mj-secondary)] mj-verb-bhasha"
            >
              <Cloud className="w-4 h-4" />
              <span className="tabular-nums">{formatBytesBn(vaporBytes)} মেঘ হয়ে উড়ে গেল</span>
            </div>
          )}

          {/* Brushed-brass glass vessel lid rim */}
          <div className="relative z-10 mx-auto w-[92%] h-5 rounded-t-[18px] rounded-b-[4px] border border-[var(--mj-accent)]/55 bg-[var(--mj-elevated)]/90 shadow-sm flex items-center justify-center">
            <span className="w-12 h-0.5 bg-[var(--mj-accent)]/65" aria-hidden="true" />
          </div>

          {/* Frosted rain-glass জলঘর vessel body */}
          <div
            className="relative h-[304px] w-full rounded-b-[40px] rounded-t-[12px] border border-[var(--mj-accent)]/55 bg-[var(--mj-bg)]/85 backdrop-blur-md overflow-hidden shadow-[inset_0_-20px_42px_rgba(0,0,0,0.34)]"
            role="group"
            aria-label="জলঘর — স্তরে ট্যাপ করে বড় ফাইল ও ডুপ্লিকেট দেখুন"
          >
            {/* Subtle vertical glass refraction highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-4 left-3 w-2 rounded-full bg-white/[0.06] z-20"
            />
            {/* Delicate brass collar line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-3 border-b border-dashed border-[var(--mj-accent)]/35 z-20"
            />

            {/* Layered water column rising from bottom */}
            {data.layers.length > 0 ? (
              <div
                className="absolute inset-x-0 bottom-0 flex flex-col-reverse transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ height: `${stackHeightPct}%` }}
              >
                {data.layers.map((layer, idx) => {
                  const isActive = activeLayer?.category === layer.category;
                  const isTop = idx === data.layers.length - 1;
                  return (
                    <button
                      key={layer.category}
                      type="button"
                      onClick={() => setSelectedCategory(layer.category)}
                      aria-label={`${layer.labelBn}: ${formatBytesBn(layer.bytes)} (${formatPercentBn(layer.shareOfUsedPct)})`}
                      style={{
                        flexGrow: Math.max(0.32, layer.heightRatio),
                        minHeight: '28px',
                        backgroundColor: `color-mix(in srgb, ${layer.color} ${isActive ? '88%' : '64%'}, var(--mj-bg))`,
                        borderTop: isTop
                          ? `2px solid color-mix(in srgb, ${layer.color} 95%, white)`
                          : '1px solid rgba(255,255,255,0.18)',
                      }}
                      className={`relative w-full transition-all duration-250 cursor-pointer flex items-center justify-center px-2 ${
                        isActive ? 'brightness-110 z-10' : 'hover:brightness-105'
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-[#0A0F1C] drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)] truncate pointer-events-none leading-snug py-0.5">
                        {layer.labelBn}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6 text-[var(--mj-text-muted)]">
                <Droplets className="w-7 h-7 opacity-40" />
                <span className="text-xs leading-relaxed">ঝাঁপি এখনো খালি — ফাইল যোগ করলে পানির স্তর ধীরে ধীরে ভরে উঠবে।</span>
              </div>
            )}

            {/* Centered readout badge at top of interior */}
            <div className="pointer-events-none absolute top-7 inset-x-0 text-center z-20">
              <div className="mj-font-display text-3xl font-semibold tabular-nums leading-none text-[var(--mj-text)]">
                {formatPercentBn(data.usagePercent)}
              </div>
              <div className="text-[11px] tabular-nums text-[var(--mj-text-muted)] mt-1">
                {formatBytesBn(data.usedBytes)} / {formatBytesBn(data.quotaBytes)}
              </div>
            </div>
          </div>

          {/* Woven base foot */}
          <div
            aria-hidden="true"
            className="mx-auto w-[72%] h-2.5 rounded-b-[10px] bg-[var(--mj-elevated)] border-x border-b border-[var(--mj-border)] mj-weave-strip"
          />
        </div>

        {/* Accessible tap chips for every water layer */}
        {data.layers.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {data.layers.map((layer) => {
              const selected = activeLayer?.category === layer.category;
              return (
                <button
                  key={layer.category}
                  type="button"
                  onClick={() => setSelectedCategory(layer.category)}
                  style={
                    selected
                      ? {
                          borderColor: layer.color,
                          backgroundColor: `color-mix(in srgb, ${layer.color} 16%, transparent)`,
                        }
                      : undefined
                  }
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-[10px] border text-xs transition-colors duration-150 cursor-pointer ${
                    selected
                      ? 'text-[var(--mj-text)] font-semibold'
                      : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/50 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: layer.color }}
                    aria-hidden="true"
                  />
                  <span>{layer.labelBn}</span>
                  <span className="tabular-nums opacity-75">{formatPercentBn(layer.shareOfUsedPct)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Selected Layer Detail Panel (Largest files + Duplicates) */}
      <div className="lg:col-span-7 space-y-5">
        {!activeLayer ? (
          <div className="space-y-2">
            <h2 className="mj-font-display text-2xl font-semibold">ভরে ওঠা ঝাঁপি</h2>
            <p className="text-[15px] text-[var(--mj-text-muted)] leading-relaxed">
              আপনার প্রতিটি ফাইল ধরন অনুযায়ী পানির একেকটি স্তর তৈরি করে। যেকোনো স্তরে ট্যাপ করলে ওই ধরনের সবচেয়ে বড় ফাইল ও ডুপ্লিকেট সাথে সাথে দেখা যাবে।
            </p>
          </div>
        ) : (
          <div className="rounded-[14px] border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--mj-border)]/70">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 rounded-[5px] shrink-0"
                  style={{ backgroundColor: activeLayer.color }}
                  aria-hidden="true"
                />
                <div>
                  <h2 className="mj-font-display text-xl font-semibold leading-tight">
                    {activeLayer.labelBn} স্তর
                  </h2>
                  <p className="text-xs tabular-nums text-[var(--mj-text-muted)] mt-0.5">
                    {formatNumberBn(activeLayer.count)} টি ফাইল · {formatBytesBn(activeLayer.bytes)} · মোট ব্যবহারের {formatPercentBn(activeLayer.shareOfUsedPct)}
                  </p>
                </div>
              </div>

              {onSelectCategory && !isDemo && (
                <button
                  type="button"
                  onClick={() => onSelectCategory(activeLayer.category)}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text)] hover:border-[var(--mj-primary)]/50 transition-colors cursor-pointer"
                >
                  <span>সব দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Largest files in this layer */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--mj-text-muted)]">
                এই স্তরের সবচেয়ে বড় ফাইল
              </h3>
              {activeLayer.largestFiles.length === 0 ? (
                <p className="text-xs text-[var(--mj-text-muted)] py-2">কোনো ফাইল তালিকা পাওয়া যায়নি।</p>
              ) : (
                <div className="divide-y divide-[var(--mj-border)]/50">
                  {activeLayer.largestFiles.slice(0, 4).map((file) => (
                    <div key={file.id} className="flex items-center gap-3 py-2">
                      <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                      <button
                        type="button"
                        onClick={() => !isDemo && onPreviewFile?.(file)}
                        className="min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <div className="text-sm font-medium truncate text-[var(--mj-text)] group-hover:text-[var(--mj-primary)] transition-colors">
                          {file.name}
                        </div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {formatBytesBn(file.size)} · {formatDateBn(file.updatedAt)}
                        </div>
                      </button>
                      {!isDemo && onTrashFile && (
                        <button
                          type="button"
                          disabled={busyId === file.id}
                          onClick={() => void handleTrash(file)}
                          aria-label={`${file.name} ফেলে রাখুন`}
                          className="p-2 rounded-[10px] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Duplicate groups in this layer */}
            <div className="space-y-2 pt-2 border-t border-[var(--mj-border)]/60">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--mj-text-muted)] inline-flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
                  <span>এই স্তরের ডুপ্লিকেট</span>
                </h3>
                {activeLayer.duplicateGroups.length > 0 && (
                  <span className="text-xs tabular-nums text-[var(--mj-accent)]">
                    বাঁচানো যাবে {formatBytesBn(activeLayer.wastedBytes)}
                  </span>
                )}
              </div>

              {activeLayer.duplicateGroups.length === 0 ? (
                <p className="text-xs text-[var(--mj-secondary)] py-1">
                  কোনো ডুপ্লিকেট নেই — এই স্তরটি পরিষ্কার আছে।
                </p>
              ) : (
                <div className="space-y-2">
                  {activeLayer.duplicateGroups.slice(0, 3).map((group) => (
                    <div
                      key={group.key}
                      className="rounded-[10px] border border-[var(--mj-accent)]/35 bg-[var(--mj-accent)]/8 px-3 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate text-[var(--mj-text)]">{group.label}</div>
                        <div className="text-[var(--mj-text-muted)] tabular-nums">
                          {formatNumberBn(group.files.length)} টি কপি · অতিরিক্ত {formatBytesBn(group.wastedBytes)}
                        </div>
                      </div>
                      {!isDemo && onTrashFile && group.files[1] && (
                        <button
                          type="button"
                          disabled={busyId === group.files[1].id}
                          onClick={() => void handleTrash(group.files[1])}
                          className="shrink-0 px-2.5 py-1.5 rounded-[8px] border border-[var(--mj-danger)]/40 text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/12 cursor-pointer transition-colors"
                        >
                          অতিরিক্ত সরান
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

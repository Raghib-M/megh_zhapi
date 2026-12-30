import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, LayoutGrid } from 'lucide-react';
import type { FileCategory, FileItem } from '../types/cloud';
import { buildTreemapLayout } from '../utils/vaultExport';
import { buildCategoryFileTreemap } from '../utils/spatialHelpers';
import { CATEGORY_LABELS_BN, formatBytesBn, formatNumberBn, formatPercentBn } from '../utils/formatBn';
import { CATEGORY_ACCENTS } from './FileTypeIcon';

interface StorageTreemapProps {
  files: FileItem[];
  onSelectCategory?: (category: FileCategory) => void;
  onPreviewFile?: (file: FileItem) => void;
  isDemo?: boolean;
}

export const StorageTreemap: React.FC<StorageTreemapProps> = ({
  files,
  onSelectCategory,
  onPreviewFile,
  isDemo = false,
}) => {
  const [drillCategory, setDrillCategory] = useState<FileCategory | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const rects = useMemo(() => buildTreemapLayout(files), [files]);
  const drillRects = useMemo(
    () =>
      drillCategory
        ? buildCategoryFileTreemap(
            files,
            drillCategory,
            CATEGORY_ACCENTS[drillCategory]?.hex || '#8C9EFF'
          )
        : [],
    [files, drillCategory]
  );

  const activeRect = useMemo(
    () => rects.find((r) => r.id === hoveredId) || rects[0] || null,
    [rects, hoveredId]
  );

  const activeDrill = useMemo(
    () => drillRects.find((r) => r.id === hoveredId) || drillRects[0] || null,
    [drillRects, hoveredId]
  );

  return (
    <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            {drillCategory && (
              <button
                type="button"
                onClick={() => {
                  setDrillCategory(null);
                  setHoveredId(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 text-[11px] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] transition cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>সব ধরন</span>
              </button>
            )}
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[var(--mj-primary)]" />
              <span>
                {drillCategory
                  ? `${CATEGORY_LABELS_BN[drillCategory]} — ফাইলের বিভাজন`
                  : 'ইন্টারেক্টিভ স্টোরেজ ট্রি-ম্যাপ'}
              </span>
            </h2>
          </div>
          <p className="text-xs text-[var(--mj-text-muted)]">
            {drillCategory
              ? 'যেকোনো ফাইলে ক্লিক করে প্রিভিউ খুলুন অথবা উপরে ফিরে যান।'
              : 'যেকোনো ক্যাটাগরি ব্লকে ক্লিক করে ভেতরের ফাইলগুলোর আকার দেখুন।'}
          </p>
        </div>

        <div className="text-right text-xs tabular-nums">
          {drillCategory && activeDrill ? (
            <>
              <span className="font-semibold" style={{ color: activeDrill.color }}>
                {activeDrill.label.length > 20 ? `${activeDrill.label.slice(0, 18)}…` : activeDrill.label}
              </span>
              <span className="text-[var(--mj-text-muted)]">
                {' '}· {formatBytesBn(activeDrill.bytes)} ({formatPercentBn(activeDrill.sharePct)})
              </span>
            </>
          ) : activeRect ? (
            <>
              <span className="font-semibold" style={{ color: activeRect.color }}>
                {activeRect.label}
              </span>
              <span className="text-[var(--mj-text-muted)]">
                {' '}· {formatBytesBn(activeRect.bytes)} ({formatPercentBn(activeRect.sharePct)})
              </span>
            </>
          ) : null}
        </div>
      </div>

      {rects.length === 0 ? (
        <div className="h-[260px] rounded-[10px] border border-dashed border-[var(--mj-border)] bg-[var(--mj-bg)]/50 flex flex-col items-center justify-center gap-2 text-sm text-[var(--mj-text-muted)]">
          <LayoutGrid className="w-7 h-7 opacity-40" />
          <span>ট্রি-ম্যাপ দেখার জন্য ফাইল যোগ করুন অথবা ডেমো প্রিভিউ চালু করুন।</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative w-full h-[280px] sm:h-[320px] rounded-[10px] overflow-hidden bg-[var(--mj-bg)] p-1.5 border border-[var(--mj-border)]/60">
            <AnimatePresence mode="wait">
              {drillCategory ? (
                <motion.div
                  key={`drill-${drillCategory}`}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  className="relative w-full h-full"
                >
                  {drillRects.map((dr) => {
                    const isActive = hoveredId === dr.id;
                    const isDimmed = hoveredId !== null && hoveredId !== dr.id;
                    const showLabel = dr.w >= 14 && dr.h >= 18;
                    return (
                      <div
                        key={dr.id}
                        style={{
                          left: `${dr.x}%`,
                          top: `${dr.y}%`,
                          width: `${dr.w}%`,
                          height: `${dr.h}%`,
                          padding: '3px',
                        }}
                        className="absolute"
                        onMouseEnter={() => setHoveredId(dr.id)}
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!isDemo && dr.file && onPreviewFile) onPreviewFile(dr.file);
                          }}
                          style={{
                            backgroundColor: `color-mix(in srgb, ${dr.color} ${isActive ? '42%' : '26%'}, var(--mj-elevated))`,
                            borderColor: `color-mix(in srgb, ${dr.color} ${isActive ? '95%' : '45%'}, transparent)`,
                            opacity: isDimmed ? 0.42 : 1,
                          }}
                          className="w-full h-full rounded-xl border p-2.5 flex flex-col justify-between text-left overflow-hidden cursor-pointer transition-all duration-200 hover:scale-[1.01]"
                        >
                          {showLabel ? (
                            <>
                              <div className="text-xs font-medium truncate text-[var(--mj-text)]">
                                {dr.label}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                <span className="text-[var(--mj-text-muted)]">{formatBytesBn(dr.bytes)}</span>
                                <span className="font-semibold" style={{ color: dr.color }}>
                                  {formatPercentBn(dr.sharePct)}
                                </span>
                              </div>
                            </>
                          ) : null}
                        </button>
                      </div>
                    );
                  })}
                </motion.div>
              ) : (
                <motion.div
                  key="root-treemap"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  className="relative w-full h-full"
                >
                  {rects.map((r) => {
                    const isActive = hoveredId === r.id;
                    const isDimmed = hoveredId !== null && hoveredId !== r.id;
                    const showLabel = r.w >= 12 && r.h >= 16;
                    const showDetails = r.w >= 20 && r.h >= 24;
                    const showTopFiles = r.w >= 32 && r.h >= 42 && r.topFiles.length > 0;
                    const isCompact = r.h < 22 || r.w < 18;

                    return (
                      <div
                        key={r.id}
                        style={{
                          left: `${r.x}%`,
                          top: `${r.y}%`,
                          width: `${r.w}%`,
                          height: `${r.h}%`,
                          padding: '3px',
                        }}
                        className="absolute transition-opacity duration-200"
                        onMouseEnter={() => setHoveredId(r.id)}
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          title={`${r.label}: ${formatBytesBn(r.bytes)} (${formatPercentBn(r.sharePct)})`}
                          aria-label={`${r.label}, ${formatBytesBn(r.bytes)}, ${formatPercentBn(r.sharePct)}`}
                          onClick={() => {
                            if (r.count > 0) {
                              setDrillCategory(r.category);
                              setHoveredId(null);
                            } else {
                              onSelectCategory?.(r.category);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDrillCategory(r.category);
                            }
                          }}
                          style={{
                            backgroundColor: `color-mix(in srgb, ${r.color} ${isActive ? '38%' : '24%'}, var(--mj-elevated))`,
                            borderColor: `color-mix(in srgb, ${r.color} ${isActive ? '92%' : '45%'}, transparent)`,
                            opacity: isDimmed ? 0.45 : 1,
                          }}
                          className={`w-full h-full rounded-xl border flex flex-col justify-between overflow-hidden cursor-pointer transition-all duration-200 ${
                            isCompact ? 'p-1.5' : 'p-2.5 sm:p-3'
                          }`}
                        >
                          {showLabel ? (
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-semibold leading-tight truncate text-[var(--mj-text)]">
                                  {r.label}
                                </div>
                                {showDetails && (
                                  <div className="text-[11px] tabular-nums text-[var(--mj-text-muted)]">
                                    {formatBytesBn(r.bytes)} · {formatNumberBn(r.count)} টি
                                  </div>
                                )}
                              </div>
                              {r.w >= 16 && r.h >= 16 && (
                                <span
                                  className="text-xs font-bold tabular-nums shrink-0 leading-tight"
                                  style={{ color: r.color }}
                                >
                                  {formatPercentBn(r.sharePct)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <span
                                className="w-1.5 h-1.5 rounded-full opacity-80"
                                style={{ backgroundColor: r.color }}
                                aria-hidden="true"
                              />
                            </div>
                          )}

                          {showTopFiles && (
                            <div className="space-y-1 pt-2 border-t border-white/10">
                              {r.topFiles.slice(0, r.h > 65 ? 3 : 2).map((tf) => (
                                <button
                                  key={tf.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isDemo && tf.file && onPreviewFile) {
                                      onPreviewFile(tf.file);
                                    }
                                  }}
                                  className="w-full flex items-center justify-between gap-2 text-[10px] sm:text-[11px] text-[var(--mj-text)]/85 hover:text-[var(--mj-text)] bg-black/15 hover:bg-black/25 rounded px-1.5 py-0.5 transition text-left cursor-pointer"
                                >
                                  <span className="truncate">{tf.name}</span>
                                  <span className="tabular-nums opacity-75 shrink-0">
                                    {formatBytesBn(tf.size)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--mj-text-muted)]">
            {rects.map((r) => (
              <button
                key={r.id}
                type="button"
                onMouseEnter={() => setHoveredId(r.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => setDrillCategory(r.category)}
                className={`inline-flex items-center gap-1.5 hover:text-[var(--mj-text)] transition cursor-pointer tabular-nums ${
                  drillCategory === r.category ? 'text-[var(--mj-text)] font-medium' : ''
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: r.color }} />
                <span>{r.label}</span>
                <span className="opacity-70">{formatPercentBn(r.sharePct)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

import React, { useMemo, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import type { FileCategory, FileItem } from '../types/cloud';
import { buildTreemapLayout } from '../utils/vaultExport';
import { formatBytesBn, formatNumberBn, formatPercentBn } from '../utils/formatBn';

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
  const rects = useMemo(() => buildTreemapLayout(files), [files]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const activeRect = useMemo(
    () => rects.find((r) => r.id === hoveredId) || rects[0] || null,
    [rects, hoveredId]
  );

  return (
    <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-[var(--mj-primary)]" />
            <span>ইন্টারেক্টিভ স্টোরেজ ট্রি-ম্যাপ</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            ব্লকের আকার অনুযায়ী দেখুন কোন ধরনের ফাইল ভল্টের কতটুকু জায়গা দখল করছে।
          </p>
        </div>

        {activeRect && (
          <div className="text-right text-xs tabular-nums">
            <span className="font-semibold" style={{ color: activeRect.color }}>
              {activeRect.label}
            </span>
            <span className="text-[var(--mj-text-muted)]">
              {' '}· {formatBytesBn(activeRect.bytes)} ({formatPercentBn(activeRect.sharePct)})
            </span>
          </div>
        )}
      </div>

      {rects.length === 0 ? (
        <div className="h-[260px] rounded-xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-bg)]/50 flex flex-col items-center justify-center gap-2 text-sm text-[var(--mj-text-muted)]">
          <LayoutGrid className="w-7 h-7 opacity-40" />
          <span>ট্রি-ম্যাপ দেখার জন্য ফাইল যোগ করুন অথবা ডেমো প্রিভিউ চালু করুন।</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative w-full h-[270px] sm:h-[310px] rounded-xl overflow-hidden bg-[var(--mj-bg)] p-1">
            <div className="relative w-full h-full">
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
                      onClick={() => onSelectCategory?.(r.category)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectCategory?.(r.category);
                        }
                      }}
                      style={{
                        backgroundColor: `color-mix(in srgb, ${r.color} ${isActive ? '36%' : '24%'}, var(--mj-elevated))`,
                        borderColor: `color-mix(in srgb, ${r.color} ${isActive ? '90%' : '45%'}, transparent)`,
                        opacity: isDimmed ? 0.45 : 1,
                      }}
                      className={`w-full h-full rounded-lg border flex flex-col justify-between overflow-hidden cursor-pointer transition-all duration-200 ${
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
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--mj-text-muted)]">
            {rects.map((r) => (
              <button
                key={r.id}
                type="button"
                onMouseEnter={() => setHoveredId(r.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectCategory?.(r.category)}
                className="inline-flex items-center gap-1.5 hover:text-[var(--mj-text)] transition cursor-pointer tabular-nums"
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

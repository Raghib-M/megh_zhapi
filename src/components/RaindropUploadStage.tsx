import React, { useEffect, useMemo, useState } from 'react';
import { CloudRain, File as FileIcon } from 'lucide-react';
import type { UploadTask } from '../types/cloud';
import { computeUploadShowerState } from '../utils/phase6Helpers';
import { formatNumberBn } from '../utils/formatBn';

interface RaindropUploadStageProps {
  tasks: UploadTask[];
}

/**
 * Signature upload moment:
 * Each uploading file becomes a raindrop carrying its thumbnail falling into
 * the woven ঝাঁপি as water rises with aggregate progress.
 * Batches of 6+ files unify into a single বর্ষাধারা rain shower.
 */
export const RaindropUploadStage: React.FC<RaindropUploadStageProps> = ({ tasks }) => {
  const shower = useMemo(() => computeUploadShowerState(tasks), [tasks]);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});

  // Create lightweight object URLs for image thumbnails and revoke cleanly on unmount/change
  useEffect(() => {
    const created: Array<[string, string]> = [];
    for (const task of shower.visibleDropTasks) {
      if (task.file && task.file.type.startsWith('image/')) {
        try {
          created.push([task.id, URL.createObjectURL(task.file)]);
        } catch {
          // Skip invalid files gracefully
        }
      }
    }
    const nextMap: Record<string, string> = Object.fromEntries(created);
    setThumbMap(nextMap);

    return () => {
      for (const [, url] of created) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke failures
        }
      }
    };
  }, [shower.visibleDropTasks.map((t) => t.id).join('|')]);

  if (shower.activeCount === 0) return null;

  const waterHeightPct = Math.max(8, Math.min(100, shower.overallProgress));

  return (
    <div
      className="relative h-[126px] w-full overflow-hidden border-b border-[var(--mj-border)]/70"
      style={{
        background:
          'linear-gradient(180deg, rgba(140,158,255,0.12) 0%, rgba(10,15,28,0.18) 100%)',
      }}
      aria-label="বৃষ্টিফোঁটায় ঝাঁপি ভরে উঠছে"
    >
      {/* Top status line */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-2.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[var(--mj-text-muted)] font-medium">
          <CloudRain className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
          <span>
            {shower.isShowerMode
              ? `বর্ষাধারা · ${formatNumberBn(shower.completedInBatch)}/${formatNumberBn(shower.totalInBatch)} ফাইল`
              : `${formatNumberBn(shower.activeCount)} টি ফোঁটা ঝাঁপিতে পড়ছে`}
          </span>
        </span>
        <span className="tabular-nums font-semibold text-[var(--mj-secondary)]">
          {formatNumberBn(shower.overallProgress)}%
        </span>
      </div>

      {/* Unified shower streaks when >= 6 files */}
      {shower.isShowerMode && (
        <div className="pointer-events-none absolute inset-x-6 top-6 bottom-12 z-10 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 12 }).map((_, i) => (
            <span
              key={i}
              className="mj-shower-streak absolute top-0 w-[1.5px] h-5 rounded-full bg-gradient-to-b from-transparent via-[#62D6C5] to-[#8C9EFF]"
              style={{
                left: `${6 + i * 8}%`,
                animationDelay: `${(i % 6) * 0.14}s`,
                animationDuration: `${0.75 + (i % 3) * 0.15}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Falling raindrops carrying file thumbnails */}
      <div className="pointer-events-none absolute inset-x-0 top-7 bottom-10 z-10 flex items-start justify-center gap-4">
        {shower.visibleDropTasks.slice(0, shower.isShowerMode ? 4 : 5).map((task, idx) => {
          const thumbUrl = thumbMap[task.id];
          return (
            <div
              key={task.id}
              className="mj-thumb-drop relative flex flex-col items-center"
              style={{
                animationDelay: `${idx * 0.36}s`,
                animationDuration: shower.isShowerMode ? '1.35s' : '1.9s',
              }}
            >
              {/* Teardrop silhouette holding the real thumbnail */}
              <div
                className="w-8 h-8 overflow-hidden border border-[#62D6C5]/75 bg-[var(--mj-surface)] shadow-[0_6px_14px_rgba(98,214,197,0.32)] flex items-center justify-center"
                style={{
                  borderRadius: '0% 55% 55% 55%',
                  transform: 'rotate(45deg)',
                }}
              >
                <div
                  className="w-[140%] h-[140%] flex items-center justify-center overflow-hidden"
                  style={{ transform: 'rotate(-45deg)' }}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileIcon className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom miniature woven ঝাঁপি catching the raindrops */}
      <div className="absolute inset-x-6 bottom-0 h-[52px] rounded-t-[14px] border-x border-t border-[var(--mj-border)] bg-[var(--mj-bg)]/85 overflow-hidden z-20">
        {/* Rising water level synced with real aggregate upload progress */}
        <div
          className="absolute inset-x-0 bottom-0 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            height: `${waterHeightPct}%`,
            background:
              'linear-gradient(180deg, rgba(98,214,197,0.88) 0%, rgba(140,158,255,0.72) 100%)',
            borderTop: '2px solid rgba(255,255,255,0.45)',
          }}
        />
        {/* Subtle woven texture strip across vessel rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-2.5 mj-weave-strip border-b border-[var(--mj-border)]/50 opacity-70"
        />
        <div className="relative z-10 h-full flex items-end justify-center pb-1.5 text-[10px] font-medium text-[#0A0F1C]/90">
          {waterHeightPct >= 30 ? 'ঝাঁপি ভরে উঠছে' : ''}
        </div>
      </div>
    </div>
  );
};

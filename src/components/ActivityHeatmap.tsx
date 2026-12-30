import React, { useMemo, useState } from 'react';
import { CalendarDays, Flame } from 'lucide-react';
import type { ActivityLog, FileItem } from '../types/cloud';
import { buildActivityHeatmap, type HeatmapDay } from '../utils/vaultExport';
import { formatNumberBn } from '../utils/formatBn';

interface ActivityHeatmapProps {
  files: FileItem[];
  activities: ActivityLog[];
  days?: number;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[var(--mj-bg)] border-[var(--mj-border)]/50',
  1: 'bg-[#62D6C5]/24 border-[#62D6C5]/35',
  2: 'bg-[#62D6C5]/52 border-[#62D6C5]/65',
  3: 'bg-[#8C9EFF]/78 border-[#8C9EFF]/90',
  4: 'bg-[#EBC77C] border-[#EBC77C]',
};

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({
  files,
  activities,
  days = 91,
}) => {
  const summary = useMemo(
    () => buildActivityHeatmap(files, activities, days),
    [files, activities, days]
  );
  const [selected, setSelected] = useState<HeatmapDay | null>(null);

  const weeks = useMemo(() => {
    const cols: HeatmapDay[][] = [];
    for (let i = 0; i < summary.days.length; i += 7) {
      cols.push(summary.days.slice(i, i + 7));
    }
    return cols;
  }, [summary.days]);

  const focusedDay = selected || summary.days[summary.days.length - 1] || null;

  return (
    <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[var(--mj-secondary)]" />
            <span>গত ৯১ দিনের ভল্ট সক্রিয়তা মানচিত্র</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            প্রতিদিনের আপলোড ও কাজের ঘনত্ব — যেকোনো ঘরে হোভার বা ক্লিক করে বিস্তারিত দেখুন।
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div className="flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
            <span className="text-[var(--mj-text-muted)]">ধারাবাহিকতা:</span>
            <span className="font-semibold text-[var(--mj-accent)]">
              {formatNumberBn(summary.longestStreak)} দিন
            </span>
          </div>
          <div>
            <span className="text-[var(--mj-text-muted)]">মোট কাজ:</span>{' '}
            <span className="font-semibold">{formatNumberBn(summary.totalEvents)}</span>
          </div>
          <div className="hidden sm:block">
            <span className="text-[var(--mj-text-muted)]">সক্রিয় দিন:</span>{' '}
            <span className="font-semibold text-[var(--mj-secondary)]">
              {formatNumberBn(summary.activeDays)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-5">
        <div className="overflow-x-auto pb-1 lg:flex-1 min-w-0">
          <div className="flex flex-col gap-1.5 min-w-[340px] lg:min-w-0">
            <div
              className="grid gap-1.5 sm:gap-2 text-[10px] text-[var(--mj-text-muted)]"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(1.25rem, 1fr))` }}
            >
              {weeks.map((week, wIdx) => {
                const first = week[0];
                const prevFirst = wIdx > 0 ? weeks[wIdx - 1][0] : null;
                const showMonth = first && (!prevFirst || prevFirst.monthBn !== first.monthBn);
                return (
                  <div key={wIdx} className="whitespace-nowrap overflow-visible">
                    {showMonth ? first.monthBn : ''}
                  </div>
                );
              })}
            </div>

            <div
              className="grid gap-1.5 sm:gap-2"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(1.25rem, 1fr))` }}
            >
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1.5 sm:gap-2">
                  {week.map((day) => {
                    const isFocused = focusedDay?.dateKey === day.dateKey;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onMouseEnter={() => setSelected(day)}
                        onFocus={() => setSelected(day)}
                        onClick={() => setSelected(day)}
                        title={`${day.labelBn}: ${day.totalCount} টি কাজ`}
                        aria-label={`${day.labelBn}: আপলোড ${day.uploadCount}, মোট কাজ ${day.totalCount}`}
                        className={`w-full aspect-square max-h-9 rounded-[6px] border transition-transform duration-150 cursor-pointer ${
                          LEVEL_CLASSES[day.level]
                        } ${isFocused ? 'scale-110 ring-2 ring-[var(--mj-primary)]/70' : 'hover:scale-105'}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="grid grid-cols-3 lg:grid-cols-1 gap-2.5 lg:w-[220px] xl:w-[250px] shrink-0 lg:border-l lg:border-[var(--mj-border)]/60 lg:pl-5">
          <div className="rounded-[10px] bg-[var(--mj-bg)]/70 border border-[var(--mj-border)]/60 px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--mj-text-muted)]">বর্তমান ধারাবাহিকতা</div>
            <div className="text-lg font-bold tabular-nums text-[var(--mj-accent)] mt-0.5">
              {formatNumberBn(summary.currentStreak)} <span className="text-xs font-medium text-[var(--mj-text-muted)]">দিন</span>
            </div>
          </div>
          <div className="rounded-[10px] bg-[var(--mj-bg)]/70 border border-[var(--mj-border)]/60 px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--mj-text-muted)]">সর্বোচ্চ ধারাবাহিকতা</div>
            <div className="text-lg font-bold tabular-nums text-[var(--mj-primary)] mt-0.5">
              {formatNumberBn(summary.longestStreak)} <span className="text-xs font-medium text-[var(--mj-text-muted)]">দিন</span>
            </div>
          </div>
          <div className="rounded-[10px] bg-[var(--mj-bg)]/70 border border-[var(--mj-border)]/60 px-3.5 py-2.5">
            <div className="text-[11px] text-[var(--mj-text-muted)]">সক্রিয় দিন / {formatNumberBn(days)}</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-bold tabular-nums text-[var(--mj-secondary)]">
                {formatNumberBn(summary.activeDays)}
              </span>
              <span className="text-[11px] tabular-nums text-[var(--mj-text-muted)]">
                ({formatNumberBn(Math.round((summary.activeDays / Math.max(1, days)) * 100))}%)
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-[var(--mj-elevated)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--mj-secondary)] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((summary.activeDays / Math.max(1, days)) * 100))}%` }}
              />
            </div>
          </div>
        </aside>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[var(--mj-border)]/60 text-xs">
        <div className="tabular-nums text-[var(--mj-text-muted)]">
          {focusedDay ? (
            <>
              <span className="font-medium text-[var(--mj-text)]">{focusedDay.labelBn}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>আপলোড: {formatNumberBn(focusedDay.uploadCount)}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>অন্যান্য কাজ: {formatNumberBn(focusedDay.activityCount)}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="text-[var(--mj-secondary)] font-medium">
                মোট: {formatNumberBn(focusedDay.totalCount)}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-[var(--mj-text-muted)] shrink-0">
          <span>কম</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`w-3 h-3 rounded-[3px] border inline-block ${LEVEL_CLASSES[lvl]}`}
            />
          ))}
          <span>বেশি</span>
        </div>
      </div>
    </section>
  );
};

import React, { useMemo } from 'react';
import { CalendarDays, Upload } from 'lucide-react';
import type { FileItem } from '../types/cloud';
import { BENGALI_SEASONS, getBengaliSeason, type BengaliSeasonId } from '../utils/skyTheme';
import { formatBytesBn, formatFullDateBn, formatNumberBn } from '../utils/formatBn';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { FileTypeIcon } from '../components/FileTypeIcon';

interface SeasonsPageProps {
  files: FileItem[];
  onPreviewFile: (file: FileItem) => void;
  onTriggerUpload: () => void;
}

export const SeasonsPage: React.FC<SeasonsPageProps> = ({
  files,
  onPreviewFile,
  onTriggerUpload,
}) => {
  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);

  const groups = useMemo(() => {
    const map = new Map<BengaliSeasonId, FileItem[]>();
    for (const s of BENGALI_SEASONS) map.set(s.id, []);
    for (const file of activeFiles) {
      const season = getBengaliSeason(file.capturedAt || file.createdAt);
      map.get(season.id)?.push(file);
    }
    return BENGALI_SEASONS.map((season) => ({
      season,
      items: (map.get(season.id) || []).sort(
        (a, b) => (b.capturedAt || b.createdAt).getTime() - (a.capturedAt || a.createdAt).getTime()
      ),
    }));
  }, [activeFiles]);

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-[13px] text-[var(--mj-text-muted)]">ষড়ঋতু · সময়ের আলোয় সাজানো স্মৃতি</p>
        <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          ঋতু ও স্মৃতি
        </h1>
        <p className="text-[15px] text-[var(--mj-text-muted)] max-w-2xl leading-relaxed">
          আপনার ছবি, ভিডিও ও ফাইলগুলো বাংলার ছয় ঋতুর আলোয় স্বয়ংক্রিয়ভাবে ভাগ করা হয়েছে।
        </p>
      </header>

      {activeFiles.length === 0 ? (
        <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-10 text-center space-y-4">
          <CalendarDays className="w-8 h-8 mx-auto text-[var(--mj-accent)]" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="mj-font-display text-xl font-semibold">এখনো কোনো স্মৃতি জমা হয়নি</h2>
            <p className="text-[15px] text-[var(--mj-text-muted)]">
              প্রথম ছবি বা নথিটি যোগ করলেই সেটি তার ঋতু অনুযায়ী এখানে সাজিয়ে দেখা যাবে।
            </p>
          </div>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:bg-[var(--mj-primary-hover)] transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>ফাইল যোগ করুন</span>
          </button>
        </section>
      ) : (
        <div className="space-y-8">
          {/* Clean season jump bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {groups.map(({ season, items }) => (
              <a
                key={season.id}
                href={`#season-${season.id}`}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm hover:border-[var(--mj-primary)]/45 transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: season.tintHex }}
                />
                <span className="font-medium text-[var(--mj-text)]">{season.nameBn}</span>
                <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                  {formatNumberBn(items.length)}
                </span>
              </a>
            ))}
          </div>

          {groups.map(({ season, items }) =>
            items.length === 0 ? null : (
              <section key={season.id} id={`season-${season.id}`} className="space-y-4">
                <div
                  className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--mj-border)]"
                >
                  <div className="flex items-baseline gap-3">
                    <h2
                      className="mj-font-display text-2xl font-semibold"
                      style={{ color: season.tintHex }}
                    >
                      {season.nameBn}
                    </h2>
                    <span className="text-sm text-[var(--mj-text-muted)]">
                      {season.monthsBn} · {season.moodBn}
                    </span>
                  </div>
                  <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                    {formatNumberBn(items.length)} টি ফাইল
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {items.map((file) => {
                    const thumbSrc =
                      file.thumbDataUrl ||
                      (file.category === 'image' &&
                      file.extension.toLowerCase() !== 'svg' &&
                      isSafeDownloadUrl(file.downloadUrl)
                        ? file.downloadUrl
                        : null);
                    const displayDate = file.capturedAt || file.createdAt;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => onPreviewFile(file)}
                        className="group text-left space-y-2 cursor-pointer focus-visible:outline-none"
                      >
                        <div className="aspect-[4/3] w-full rounded-[10px] overflow-hidden border border-[var(--mj-border)] bg-[var(--mj-surface)] flex items-center justify-center group-hover:border-[var(--mj-primary)]/50 transition-colors">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={file.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                          )}
                        </div>
                        <div className="px-0.5 space-y-0.5">
                          <div className="text-sm font-medium truncate text-[var(--mj-text)] group-hover:text-[var(--mj-primary)] transition-colors">
                            {file.name}
                          </div>
                          <div className="text-xs text-[var(--mj-text-muted)] tabular-nums truncate">
                            {formatFullDateBn(displayDate)} · {formatBytesBn(file.size)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )
          )}
        </div>
      )}
    </div>
  );
};

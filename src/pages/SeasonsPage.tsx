import React, { useMemo, useState } from 'react';
import { CalendarDays, Camera, Upload } from 'lucide-react';
import type { FileItem } from '../types/cloud';
import { BENGALI_SEASONS, type BengaliSeasonId } from '../utils/skyTheme';
import {
  buildSeasonRiverBuckets,
  getFileMemoryDate,
  summarizeSeasonCounts,
  type RiverZoomLevel,
} from '../utils/phase6Helpers';
import { formatBytesBn, formatFullDateBn, formatNumberBn } from '../utils/formatBn';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { FileTypeIcon } from '../components/FileTypeIcon';

interface SeasonsPageProps {
  files: FileItem[];
  onPreviewFile: (file: FileItem) => void;
  onTriggerUpload: () => void;
}

const ZOOM_OPTIONS: ReadonlyArray<{ id: RiverZoomLevel; labelBn: string }> = [
  { id: 'year', labelBn: 'বছর' },
  { id: 'month', labelBn: 'মাস' },
  { id: 'day', labelBn: 'দিন' },
];

export const SeasonsPage: React.FC<SeasonsPageProps> = ({
  files,
  onPreviewFile,
  onTriggerUpload,
}) => {
  const [zoom, setZoom] = useState<RiverZoomLevel>('month');
  const [seasonFilter, setSeasonFilter] = useState<BengaliSeasonId | 'all'>('all');

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const seasonCounts = useMemo(() => summarizeSeasonCounts(activeFiles), [activeFiles]);
  const buckets = useMemo(
    () => buildSeasonRiverBuckets(activeFiles, zoom, seasonFilter),
    [activeFiles, zoom, seasonFilter]
  );

  const selectedSeasonMeta = useMemo(
    () => (seasonFilter === 'all' ? null : BENGALI_SEASONS.find((s) => s.id === seasonFilter) || null),
    [seasonFilter]
  );

  const riverGradient = useMemo(() => {
    if (selectedSeasonMeta) {
      return `linear-gradient(180deg, ${selectedSeasonMeta.tintHex} 0%, color-mix(in srgb, ${selectedSeasonMeta.tintHex} 24%, transparent) 100%)`;
    }
    return `linear-gradient(180deg, ${BENGALI_SEASONS.map((s, i) => `${s.tintHex} ${Math.round((i / (BENGALI_SEASONS.length - 1)) * 100)}%`).join(', ')})`;
  }, [selectedSeasonMeta]);

  return (
    <div className="space-y-7 mj-fade-in">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[13px] text-[var(--mj-text-muted)]">ষড়ঋতু নদ · ছবির সময় ধরে প্রবাহ</p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
            ঋতু ও স্মৃতি
          </h1>
          <p className="text-[15px] text-[var(--mj-text-muted)] max-w-2xl leading-relaxed">
            ছবি তোলার আসল তারিখ (EXIF) বা আপলোডের সময় ধরে বাংলার ছয় ঋতুর আলোয় সাজানো প্রবহমান স্মৃতি।
          </p>
        </div>

        {/* Zoom switcher: বছর / মাস / দিন */}
        <div
          role="tablist"
          aria-label="সময়ের বিস্তার"
          className="inline-flex self-start sm:self-auto rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-1 text-sm shrink-0"
        >
          {ZOOM_OPTIONS.map((opt) => {
            const active = zoom === opt.id;
            return (
              <button
                key={opt.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setZoom(opt.id)}
                className={`min-h-[36px] px-4 py-1 rounded-[7px] transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                {opt.labelBn}
              </button>
            );
          })}
        </div>
      </header>

      {activeFiles.length === 0 ? (
        <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-10 text-center space-y-4">
          <CalendarDays className="w-8 h-8 mx-auto text-[var(--mj-accent)]" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="mj-font-display text-xl font-semibold">এখনো কোনো স্মৃতি জমা হয়নি</h2>
            <p className="text-[15px] text-[var(--mj-text-muted)]">
              প্রথম ছবি বা নথিটি যোগ করলেই সেটি তার ঋতু অনুযায়ী এই নদীতে সাজিয়ে দেখা যাবে।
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
        <div className="space-y-7">
          {/* Six-season ambient light ribbon */}
          <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-3.5">
            <div
              className="h-2 w-full rounded-[6px] overflow-hidden opacity-85"
              aria-hidden="true"
              style={{
                background: `linear-gradient(90deg, ${BENGALI_SEASONS.map((s) => s.tintHex).join(', ')})`,
              }}
            />

            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSeasonFilter('all')}
                className={`shrink-0 whitespace-nowrap min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] border text-sm transition-colors duration-150 cursor-pointer ${
                  seasonFilter === 'all'
                    ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/14 text-[var(--mj-text)] font-semibold'
                    : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/50 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                <span>সব ঋতু</span>
                <span className="text-xs tabular-nums opacity-80">{formatNumberBn(activeFiles.length)}</span>
              </button>

              {seasonCounts.map(({ season, count }) => {
                const selected = seasonFilter === season.id;
                return (
                  <button
                    key={season.id}
                    type="button"
                    onClick={() => setSeasonFilter((prev) => (prev === season.id ? 'all' : season.id))}
                    style={
                      selected
                        ? {
                            borderColor: season.tintHex,
                            backgroundColor: `color-mix(in srgb, ${season.tintHex} 16%, transparent)`,
                          }
                        : undefined
                    }
                    className={`shrink-0 whitespace-nowrap min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] border text-sm transition-colors duration-150 cursor-pointer ${
                      selected
                        ? 'text-[var(--mj-text)] font-semibold'
                        : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/45 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: season.tintHex, opacity: count > 0 ? 1 : 0.35 }}
                    />
                    <span>{season.nameBn}</span>
                    <span className="text-xs tabular-nums opacity-80">{formatNumberBn(count)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Flowing ষড়ঋতু river */}
          {buckets.length === 0 ? (
            <section className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-8 text-center space-y-3">
              <p className="text-[15px] text-[var(--mj-text-muted)]">
                এই ঋতুতে এখনো কোনো স্মৃতি জমা হয়নি।
              </p>
              <button
                type="button"
                onClick={() => setSeasonFilter('all')}
                className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[var(--mj-border)] text-sm text-[var(--mj-text)] hover:border-[var(--mj-primary)]/50 transition-colors cursor-pointer"
              >
                সব ঋতু দেখুন
              </button>
            </section>
          ) : (
            <div className="relative pl-7 sm:pl-10 space-y-8">
              {/* Continuous river light spine */}
              <div
                aria-hidden="true"
                className="absolute left-[10px] sm:left-[15px] top-3 bottom-3 w-[3px] rounded-full opacity-75"
                style={{ background: riverGradient }}
              />

              {buckets.map((bucket) => (
                <section
                  key={bucket.id}
                  className="relative rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-4 transition-colors duration-250"
                  style={{
                    backgroundImage: `linear-gradient(125deg, color-mix(in srgb, ${bucket.season.tintHex} 11%, transparent) 0%, transparent 48%)`,
                  }}
                >
                  {/* River node droplet */}
                  <span
                    aria-hidden="true"
                    className="absolute -left-[24px] sm:-left-[31px] top-6 w-3.5 h-3.5 rounded-full border-2 border-[var(--mj-bg)] z-10"
                    style={{
                      backgroundColor: bucket.season.tintHex,
                      boxShadow: `0 0 12px color-mix(in srgb, ${bucket.season.tintHex} 60%, transparent)`,
                    }}
                  />

                  <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--mj-border)]/70">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h2
                        className="mj-font-display text-2xl font-semibold leading-tight"
                        style={{ color: bucket.season.tintHex }}
                      >
                        {bucket.labelBn}
                      </h2>
                      <span className="text-[13px] text-[var(--mj-text-muted)]">
                        {bucket.subLabelBn}
                      </span>
                    </div>
                    <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                      {formatNumberBn(bucket.items.length)} টি · {formatBytesBn(bucket.totalBytes)}
                    </span>
                  </div>

                  {/* Memory stream grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                    {bucket.items.map((file) => {
                      const thumbSrc =
                        file.thumbDataUrl ||
                        (file.category === 'image' &&
                        file.extension.toLowerCase() !== 'svg' &&
                        isSafeDownloadUrl(file.downloadUrl)
                          ? file.downloadUrl
                          : null);
                      const displayDate = getFileMemoryDate(file);
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="group text-left space-y-2 cursor-pointer focus-visible:outline-none"
                        >
                          <div className="relative aspect-[4/3] w-full rounded-[10px] overflow-hidden border border-[var(--mj-border)] bg-[var(--mj-bg)] flex items-center justify-center group-hover:border-[var(--mj-primary)]/60 transition-colors duration-150">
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
                            {file.capturedAt && (
                              <span
                                title="EXIF ধারণ তারিখ ব্যবহার করা হয়েছে"
                                className="inline-flex items-center justify-center w-6 h-6 rounded-[6px] bg-black/55 text-[#EBC77C] absolute top-2 right-2"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="px-0.5 space-y-0.5">
                            <div className="text-[14px] font-medium truncate text-[var(--mj-text)] group-hover:text-[var(--mj-primary)] transition-colors duration-150">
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
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

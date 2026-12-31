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
import {
  extractMemoryYears,
  getRiverBankTheme,
  isOneYearAnniversary,
} from '../utils/livingPlaces';
import { formatBytesBn, formatFullDateBn, formatNumberBn } from '../utils/formatBn';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { FileTypeIcon } from '../components/FileTypeIcon';

interface SeasonsPageProps {
  files: FileItem[];
  dayMode?: boolean;
  calmMode?: boolean;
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
  dayMode = false,
  calmMode = false,
  onPreviewFile,
  onTriggerUpload,
}) => {
  const [zoom, setZoom] = useState<RiverZoomLevel>('month');
  const [seasonFilter, setSeasonFilter] = useState<BengaliSeasonId | 'all'>('all');
  const [yearFilter, setYearFilter] = useState<number | 'all'>('all');

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);

  const availableYears = useMemo(
    () => extractMemoryYears(activeFiles.map((f) => getFileMemoryDate(f))),
    [activeFiles]
  );

  const yearScopedFiles = useMemo(() => {
    if (yearFilter === 'all') return activeFiles;
    return activeFiles.filter((f) => getFileMemoryDate(f).getFullYear() === yearFilter);
  }, [activeFiles, yearFilter]);

  const seasonCounts = useMemo(() => summarizeSeasonCounts(yearScopedFiles), [yearScopedFiles]);
  const buckets = useMemo(
    () => buildSeasonRiverBuckets(yearScopedFiles, zoom, seasonFilter),
    [yearScopedFiles, zoom, seasonFilter]
  );

  const selectedSeasonMeta = useMemo(
    () => (seasonFilter === 'all' ? null : BENGALI_SEASONS.find((s) => s.id === seasonFilter) || null),
    [seasonFilter]
  );

  const bankTheme = useMemo(() => getRiverBankTheme(seasonFilter), [seasonFilter]);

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
          <p className="text-xs tracking-[0.12em] text-[var(--mj-accent)]">
            সময়ের নদী · ষড়ঋতু প্রবাহ
          </p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
            সময়ের নদী
          </h1>
          <p className="text-[15px] text-[var(--mj-text-muted)] max-w-2xl leading-relaxed">
            কাগজের নৌকায় ভেসে বাংলার ছয় ঋতু পার হন — প্রতিটি স্মৃতি এখানে লণ্ঠন হয়ে জলের ওপর ভাসছে।
          </p>
        </div>

        {/* Zoom switcher: বছর / মাস / দিন */}
        <div
          role="tablist"
          aria-label="সময়ের বিস্তার"
          className="inline-flex self-start sm:self-auto border border-[var(--mj-border)] bg-[var(--mj-surface)] p-1 text-sm shrink-0"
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
                className={`min-h-[36px] px-4 py-1 transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--mj-accent)] text-[#0B1026] font-semibold'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                {opt.labelBn}
              </button>
            );
          })}
        </div>
      </header>

      {/* Atmospheric Paper-Boat River Panorama */}
      <section
        aria-label="নদী ও কাগজের নৌকা"
        className="relative w-full h-[142px] sm:h-[162px] overflow-hidden border border-[var(--mj-border)]"
        style={{
          background: dayMode
            ? `linear-gradient(180deg, #EFEBE1 0%, ${bankTheme.bankColorDay} 68%, #9BB1BD 100%)`
            : `linear-gradient(180deg, ${bankTheme.skyTopNight} 0%, ${bankTheme.skyBottomNight} 58%, ${bankTheme.waterColorNight} 100%)`,
        }}
      >
        <svg
          viewBox="0 0 900 170"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Weather hints */}
          {bankTheme.weatherKind === 'rain' &&
            [90, 170, 260, 350, 460, 580, 690, 810].map((rx, idx) => (
              <line
                key={`rain-${rx}`}
                x1={rx}
                y1={12 + (idx % 3) * 14}
                x2={rx - 8}
                y2={42 + (idx % 3) * 14}
                stroke="#5FC9BC"
                strokeOpacity="0.34"
                strokeWidth="1.2"
              />
            ))}
          {bankTheme.weatherKind === 'kash' &&
            [70, 108, 760, 800, 838].map((kx) => (
              <g key={`kash-${kx}`} opacity="0.65">
                <line x1={kx} y1="112" x2={kx + 8} y2="66" stroke="#C9A45C" strokeWidth="1.2" />
                <ellipse cx={kx + 10} cy="62" rx="4" ry="12" fill="#F6F1E7" fillOpacity="0.72" />
              </g>
            ))}

          {/* Distant quiet river bank */}
          <path
            d="M0 104 Q210 86 450 98 T900 92 L900 120 L0 120 Z"
            fill={dayMode ? bankTheme.bankColorDay : bankTheme.bankColorNight}
            fillOpacity="0.92"
          />
          {/* Water horizon shimmer */}
          <line x1="0" y1="116" x2="900" y2="116" stroke={bankTheme.lanternGlow} strokeOpacity="0.28" strokeWidth="1" />
          <line x1="120" y1="136" x2="360" y2="136" stroke="#F6F1E7" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="510" y1="146" x2="780" y2="146" stroke="#F6F1E7" strokeOpacity="0.14" strokeWidth="1" />
        </svg>

        {/* Dead-centered paper boat carrying the current season lantern */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-[42px] sm:bottom-[30px] flex justify-center z-10"
        >
          <div className={calmMode ? '' : 'mj-verb-dheu-sway'}>
            <svg width="96" height="58" viewBox="0 0 96 58">
              <polygon points="48,6 48,38 74,38" fill="#F6F1E7" fillOpacity="0.96" />
              <polygon points="48,14 48,38 25,38" fill="#E8DCC6" fillOpacity="0.88" />
              <path
                d="M10 38 L86 38 L70 52 L26 52 Z"
                fill="#F6F1E7"
                fillOpacity="0.94"
                stroke="#C9A45C"
                strokeWidth="1.2"
              />
              <circle cx="48" cy="5" r="3.2" fill={bankTheme.lanternGlow} />
              <ellipse cx="48" cy="54" rx="34" ry="2.2" fill={bankTheme.lanternGlow} fillOpacity="0.26" />
            </svg>
          </div>
        </div>

        <div className="relative z-10 h-full px-4 sm:px-6 flex items-end justify-between pb-2.5 sm:pb-3.5">
          <div>
            <p className="text-xs tracking-[0.08em] text-[var(--mj-accent)]">
              {selectedSeasonMeta ? selectedSeasonMeta.nameBn : 'সকল ঋতু'}
            </p>
            <p className="text-xs sm:text-sm text-[var(--mj-text)]/90 mt-0.5">
              {bankTheme.weatherLabelBn}
            </p>
          </div>
          {availableYears.length > 0 && (
            <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
              {yearFilter === 'all'
                ? `${formatNumberBn(availableYears[availableYears.length - 1])}–${formatNumberBn(availableYears[0])}`
                : formatNumberBn(yearFilter)}
            </span>
          )}
        </div>
      </section>

      {activeFiles.length === 0 ? (
        <section className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-10 text-center space-y-4">
          <CalendarDays className="w-8 h-8 mx-auto text-[var(--mj-accent)]" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="mj-font-display text-xl font-semibold">এখনো কোনো স্মৃতি জমা হয়নি</h2>
            <p className="text-[15px] text-[var(--mj-text-muted)]">
              প্রথম ছবি বা নথিটি যোগ করলেই সেটি তার ঋতু অনুযায়ী এই নদীতে লণ্ঠন হয়ে ভাসবে।
            </p>
          </div>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:bg-[var(--mj-primary-hover)] transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>ফাইল যোগ করুন</span>
          </button>
        </section>
      ) : (
        <div className="space-y-7">
          {/* Six-season ambient ribbon + Year scrubber */}
          <section className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-3.5">
            <div
              className="h-1.5 w-full overflow-hidden opacity-85"
              aria-hidden="true"
              style={{
                background: `linear-gradient(90deg, ${BENGALI_SEASONS.map((s) => s.tintHex).join(', ')})`,
              }}
            />

            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSeasonFilter('all')}
                className={`shrink-0 whitespace-nowrap min-h-[36px] inline-flex items-center gap-2 px-3 border text-xs sm:text-sm transition-colors cursor-pointer ${
                  seasonFilter === 'all'
                    ? 'border-[var(--mj-accent)] bg-[var(--mj-elevated)] text-[var(--mj-text)] font-semibold'
                    : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/50 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                <span>সব ঋতু</span>
                <span className="text-xs tabular-nums opacity-80">{formatNumberBn(yearScopedFiles.length)}</span>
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
                    className={`shrink-0 whitespace-nowrap min-h-[36px] inline-flex items-center gap-2 px-3 border text-xs sm:text-sm transition-colors cursor-pointer ${
                      selected
                        ? 'text-[var(--mj-text)] font-semibold'
                        : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/45 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: season.tintHex, opacity: count > 0 ? 1 : 0.35 }}
                    />
                    <span>{season.nameBn}</span>
                    <span className="text-xs tabular-nums opacity-80">{formatNumberBn(count)}</span>
                  </button>
                );
              })}
            </div>

            {availableYears.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-[var(--mj-border)]/60">
                <span className="text-xs text-[var(--mj-accent)] shrink-0">বছর:</span>
                <button
                  type="button"
                  onClick={() => setYearFilter('all')}
                  className={`shrink-0 px-2.5 py-1 text-xs cursor-pointer tabular-nums ${
                    yearFilter === 'all'
                      ? 'text-[var(--mj-text)] font-semibold underline underline-offset-4'
                      : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  সব
                </button>
                {availableYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setYearFilter(yr)}
                    className={`shrink-0 px-2.5 py-1 text-xs cursor-pointer tabular-nums ${
                      yearFilter === yr
                        ? 'text-[var(--mj-accent)] font-semibold underline underline-offset-4'
                        : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    {formatNumberBn(yr)}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Flowing ষড়ঋতু river */}
          {buckets.length === 0 ? (
            <section className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-8 text-center space-y-3">
              <p className="text-[15px] text-[var(--mj-text-muted)]">
                এই সময়সীমায় কোনো স্মৃতি জমা হয়নি।
              </p>
              <button
                type="button"
                onClick={() => {
                  setSeasonFilter('all');
                  setYearFilter('all');
                }}
                className="min-h-[40px] px-4 py-2 border border-[var(--mj-border)] text-sm text-[var(--mj-text)] hover:border-[var(--mj-accent)] transition-colors cursor-pointer"
              >
                সব স্মৃতি দেখুন
              </button>
            </section>
          ) : (
            <div className="relative pl-7 sm:pl-10 space-y-8">
              <div
                aria-hidden="true"
                className="absolute left-[10px] sm:left-[15px] top-3 bottom-3 w-[2px] opacity-80"
                style={{ background: riverGradient }}
              />

              {buckets.map((bucket) => (
                <section
                  key={bucket.id}
                  className="relative border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-4 transition-colors duration-250"
                  style={{
                    backgroundImage: `linear-gradient(125deg, color-mix(in srgb, ${bucket.season.tintHex} 9%, transparent) 0%, transparent 48%)`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[24px] sm:-left-[30px] top-6 w-3 h-3 rounded-full border-2 border-[var(--mj-bg)] z-10"
                    style={{ backgroundColor: bucket.season.tintHex }}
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

                  {/* Memory lanterns stream */}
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
                      const anniversary = isOneYearAnniversary(displayDate);
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="group text-left space-y-2 cursor-pointer focus-visible:outline-none"
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden border border-[var(--mj-accent)]/35 bg-[var(--mj-bg)] flex items-center justify-center group-hover:border-[var(--mj-accent)] transition-colors duration-150">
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
                                title="EXIF ধারণ তারিখ ব্যবহার করা হয়েছে"
                                className="inline-flex items-center justify-center w-6 h-6 bg-black/60 text-[#C9A45C] absolute top-2 right-2"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {anniversary && (
                              <span
                                title="এই স্মৃতিটির বয়স এক বছর পূর্ণ হয়েছে"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B1026]/82 border border-[#C9A45C]/55 text-[#C9A45C] text-[10px] absolute bottom-2 left-2"
                              >
                                <svg width="11" height="8" viewBox="0 0 12 9" aria-hidden="true">
                                  <path d="M1 6 L11 6 L9 8.5 L3 8.5 Z" fill="currentColor" />
                                  <polygon points="6,1 6,6 9.5,6" fill="currentColor" fillOpacity="0.85" />
                                </svg>
                                <span>১ বছর+</span>
                              </span>
                            )}
                          </div>
                          <div className="px-0.5 space-y-0.5">
                            <div className="text-[14px] font-medium truncate text-[var(--mj-text)] group-hover:text-[var(--mj-accent)] transition-colors duration-150">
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

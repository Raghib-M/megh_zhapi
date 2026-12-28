import React, { useMemo, useState } from 'react';
import type { FileCategory } from '../types/cloud';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { CATEGORY_ACCENTS } from './FileTypeIcon';

export interface AuraSegment {
  category: FileCategory;
  label: string;
  bytes: number;
  count: number;
  color: string;
}

interface VaultAuraVisualizerProps {
  segments: AuraSegment[];
  usedBytes: number;
  quotaBytes: number;
  healthScore?: number;
  fileCount: number;
  mode?: 'hero' | 'studio';
  onSelectCategory?: (category: FileCategory) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const clampedEnd = Math.min(endAngle, startAngle + 359.6);
  const start = polarToCartesian(cx, cy, r, clampedEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const DEFAULT_CATEGORY_ORDER: Array<{ category: FileCategory; label: string }> = [
  { category: 'image', label: 'ছবি' },
  { category: 'video', label: 'ভিডিও' },
  { category: 'document', label: 'ডকুমেন্ট' },
  { category: 'audio', label: 'অডিও' },
  { category: 'archive', label: 'আর্কাইভ' },
  { category: 'other', label: 'অন্যান্য' },
];

export const VaultAuraVisualizer: React.FC<VaultAuraVisualizerProps> = ({
  segments,
  usedBytes,
  quotaBytes,
  healthScore = 100,
  fileCount,
  mode = 'hero',
  onSelectCategory,
}) => {
  const [hovered, setHovered] = useState<FileCategory | null>(null);

  const normalized = useMemo(() => {
    const map = new Map(segments.map((s) => [s.category, s]));
    return DEFAULT_CATEGORY_ORDER.map(({ category, label }) => {
      const existing = map.get(category);
      const color = existing?.color || CATEGORY_ACCENTS[category].hex;
      return {
        category,
        label: existing?.label || label,
        bytes: existing?.bytes || 0,
        count: existing?.count || 0,
        color,
      };
    });
  }, [segments]);

  const activeSegments = useMemo(
    () => normalized.filter((s) => s.bytes > 0),
    [normalized]
  );

  const totalDataBytes = useMemo(
    () => activeSegments.reduce((sum, s) => sum + s.bytes, 0),
    [activeSegments]
  );

  const arcs = useMemo(() => {
    if (activeSegments.length === 0 || totalDataBytes === 0) return [];
    const n = activeSegments.length;
    const gap = n > 1 ? 6 : 0;
    const usableSpan = 360 - gap * n;
    const minSweep = Math.min(7, usableSpan / n);

    // Reserve minimum floor for every visible slice, then distribute remainder proportionally
    const rawShares = activeSegments.map((seg) => seg.bytes / totalDataBytes);
    const remainingSpan = Math.max(0, usableSpan - minSweep * n);
    let cursor = gap / 2;

    return activeSegments.map((seg, i) => {
      const sweep = minSweep + rawShares[i] * remainingSpan;
      const start = cursor;
      const end = start + sweep;
      cursor = end + gap;
      return {
        ...seg,
        startAngle: start,
        endAngle: end,
        midAngle: start + sweep / 2,
        sharePct: rawShares[i] * 100,
      };
    });
  }, [activeSegments, totalDataBytes]);

  const ticks = useMemo(() => Array.from({ length: 48 }, (_, i) => i * 7.5), []);
  const safeQuota = Math.max(1, quotaBytes);
  const usedPct = Math.min(100, Math.round((usedBytes / safeQuota) * 100));
  const clampedHealth = Math.max(0, Math.min(100, Math.round(healthScore)));

  const focused = hovered
    ? normalized.find((s) => s.category === hovered) || null
    : null;

  const isStudio = mode === 'studio';
  const sizeClass = isStudio
    ? 'w-[280px] h-[280px] sm:w-[320px] sm:h-[320px]'
    : 'w-[230px] h-[230px] sm:w-[272px] sm:h-[272px]';

  const cx = 160;
  const cy = 160;
  const mainRadius = 112;
  const healthRadius = 136;
  const healthArcEnd = Math.max(2, (clampedHealth / 100) * 359.2);

  return (
    <div
      className={
        isStudio
          ? 'grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-8 lg:gap-12 items-center'
          : 'flex flex-col items-center justify-center'
      }
    >
      <div className={`relative ${sizeClass} shrink-0 mx-auto select-none`}>
        {/* Breathing luminous backdrop */}
        <div
          className="absolute inset-6 rounded-full mj-aura-breathe pointer-events-none"
          style={{
            background: focused
              ? `radial-gradient(circle, ${focused.color}28 0%, transparent 68%)`
              : 'radial-gradient(circle, color-mix(in srgb, var(--mj-secondary) 22%, transparent) 0%, color-mix(in srgb, var(--mj-primary) 12%, transparent) 44%, transparent 70%)',
          }}
        />

        <svg viewBox="0 0 320 320" className="w-full h-full relative z-10 overflow-visible">
          <defs>
            <linearGradient id="mjAuraTrack" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--mj-primary)" stopOpacity="0.18" />
              <stop offset="50%" stopColor="var(--mj-secondary)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--mj-accent)" stopOpacity="0.16" />
            </linearGradient>
          </defs>

          {/* Outer counter-rotating astronomical dial */}
          <g className="mj-orbit-cw" style={{ transformOrigin: '160px 160px' }}>
            <circle
              cx={cx}
              cy={cy}
              r={150}
              fill="none"
              stroke="var(--mj-border)"
              strokeWidth="0.75"
              strokeDasharray="2 7"
              opacity="0.7"
            />
            {ticks.map((deg) => {
              const isMajor = deg % 45 === 0;
              const p1 = polarToCartesian(cx, cy, isMajor ? 142 : 146, deg);
              const p2 = polarToCartesian(cx, cy, 150, deg);
              return (
                <line
                  key={deg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isMajor ? 'var(--mj-text-muted)' : 'var(--mj-border)'}
                  strokeWidth={isMajor ? 1.2 : 0.75}
                  opacity={isMajor ? 0.6 : 0.4}
                />
              );
            })}
          </g>

          {/* Inner counter-rotating hairline ring */}
          <g className="mj-orbit-ccw" style={{ transformOrigin: '160px 160px' }}>
            <circle
              cx={cx}
              cy={cy}
              r={88}
              fill="none"
              stroke="url(#mjAuraTrack)"
              strokeWidth="1"
              strokeDasharray="22 10 4 10"
            />
            <circle
              cx={cx + 88}
              cy={cy}
              r="2.4"
              fill="var(--mj-secondary)"
              opacity="0.75"
            />
            <circle
              cx={cx - 88}
              cy={cy}
              r="1.8"
              fill="var(--mj-accent)"
              opacity="0.65"
            />
          </g>

          {/* Vault health halo arc */}
          <circle
            cx={cx}
            cy={cy}
            r={healthRadius}
            fill="none"
            stroke="var(--mj-border)"
            strokeWidth="1.5"
            opacity="0.32"
          />
          <path
            d={describeArc(cx, cy, healthRadius, 0, healthArcEnd)}
            fill="none"
            stroke="var(--mj-secondary)"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.65"
          />

          {/* Main segmented capacity ring base */}
          <circle
            cx={cx}
            cy={cy}
            r={mainRadius}
            fill="none"
            stroke="var(--mj-border)"
            strokeWidth="11"
            opacity="0.28"
          />

          {/* Actual category arcs */}
          {arcs.length === 0 ? (
            <circle
              cx={cx}
              cy={cy}
              r={mainRadius}
              fill="none"
              stroke="var(--mj-primary)"
              strokeWidth="2.5"
              strokeDasharray="6 8"
              opacity="0.45"
            />
          ) : (
            arcs.map((arc) => {
              const isFocused = hovered === arc.category;
              const isDimmed = hovered !== null && !isFocused;
              const pearl = polarToCartesian(cx, cy, mainRadius, arc.midAngle);
              return (
                <g
                  key={arc.category}
                  className={onSelectCategory ? 'cursor-pointer' : undefined}
                  onMouseEnter={() => setHovered(arc.category)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelectCategory?.(arc.category)}
                  style={{
                    opacity: isDimmed ? 0.28 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <path
                    d={describeArc(cx, cy, mainRadius, arc.startAngle, arc.endAngle)}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={isFocused ? 17 : 12}
                    strokeLinecap="round"
                    style={{
                      transition: 'stroke-width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                      filter: isFocused ? `drop-shadow(0 0 8px ${arc.color}88)` : undefined,
                    }}
                  />
                  {arc.sharePct >= 8 && (
                    <circle
                      cx={pearl.x}
                      cy={pearl.y}
                      r={isFocused ? 3.8 : 2.5}
                      fill="var(--mj-bg)"
                      stroke={arc.color}
                      strokeWidth="1.5"
                    />
                  )}
                </g>
              );
            })
          )}
        </svg>

        {/* Crisp center metric readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6 z-20">
          {focused ? (
            <>
              <span
                className="text-[11px] font-medium tracking-wide"
                style={{ color: focused.color }}
              >
                {focused.label}
              </span>
              <span className="text-2xl sm:text-3xl font-semibold tabular-nums mt-0.5 leading-none">
                {formatBytesBn(focused.bytes)}
              </span>
              <span className="text-[11px] text-[var(--mj-text-muted)] mt-1.5 tabular-nums">
                {formatNumberBn(focused.count)} টি ফাইল
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] text-[var(--mj-text-muted)] tracking-wide">
                {fileCount === 0 ? 'নীরব আকাশ' : 'ব্যবহৃত ধারণক্ষমতা'}
              </span>
              <span className="text-2xl sm:text-3xl font-semibold tabular-nums mt-0.5 leading-none">
                {fileCount === 0 ? '০%' : `${formatNumberBn(usedPct)}%`}
              </span>
              <span className="text-[11px] text-[var(--mj-text-muted)] mt-1.5 tabular-nums">
                {formatBytesBn(usedBytes)} / {formatBytesBn(quotaBytes)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Studio mode hairline interactive legend */}
      {isStudio && (
        <div className="w-full space-y-1">
          <div className="flex items-baseline justify-between pb-3 border-b border-[var(--mj-border)]/70">
            <div>
              <h3 className="text-sm font-semibold">ক্যাটাগরি বণ্টন</h3>
              <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                যেকোনো ধরনে মাউস রাখুন বা ক্লিক করে ফাইল দেখুন
              </p>
            </div>
            <span className="text-xs tabular-nums text-[var(--mj-secondary)] font-medium">
              স্বাস্থ্য {formatNumberBn(clampedHealth)}/১০০
            </span>
          </div>

          <div className="divide-y divide-[var(--mj-border)]/45">
            {normalized.map((seg) => {
              const share =
                totalDataBytes > 0 ? Math.round((seg.bytes / totalDataBytes) * 100) : 0;
              const isFocused = hovered === seg.category;
              return (
                <button
                  key={seg.category}
                  type="button"
                  onMouseEnter={() => setHovered(seg.category)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelectCategory?.(seg.category)}
                  className={`w-full flex items-center gap-3 py-3 px-2 rounded-lg text-left transition-colors cursor-pointer ${
                    isFocused ? 'bg-[var(--mj-surface)]' : 'hover:bg-[var(--mj-surface)]/55'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-sm font-medium flex-1 min-w-0 truncate">
                    {seg.label}
                  </span>
                  <span className="hidden sm:block w-24 h-1 rounded-full bg-[var(--mj-border)]/50 overflow-hidden">
                    <span
                      className="block h-full rounded-full transition-all duration-500"
                      style={{ width: `${share}%`, backgroundColor: seg.color }}
                    />
                  </span>
                  <span className="text-xs tabular-nums text-[var(--mj-text-muted)] w-12 text-right">
                    {formatNumberBn(seg.count)} টি
                  </span>
                  <span className="text-xs sm:text-sm font-medium tabular-nums w-20 text-right">
                    {formatBytesBn(seg.bytes)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

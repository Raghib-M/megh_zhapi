import React from 'react';
import {
  KANTHA_MOTIFS,
  type KanthaMonthRow,
  type KanthaMotifKind,
  type KanthaSampleFile,
} from '../../utils/kanthaLayout';
import { formatBytesBn, formatNumberBn } from '../../utils/formatBn';

interface KanthaMotifSvgProps {
  motif: KanthaMotifKind;
  densityTier: 1 | 2 | 3;
  size?: number;
  dayMode?: boolean;
  className?: string;
}

/**
 * Original hand-stitched Bengali নকশি কাঁথা embroidery motifs.
 * Density tier encodes file size:
 *  - 1 (সূক্ষ্ম ফোঁড়): delicate running-stitch silhouette
 *  - 2 (মাঝারি ফোঁড়): inner ribs & accent backstitches
 *  - 3 (ঘন বুনন): concentric kantha rings & French-knot clusters
 */
export const KanthaMotifSvg: React.FC<KanthaMotifSvgProps> = ({
  motif,
  densityTier,
  size = 56,
  dayMode = false,
  className = '',
}) => {
  const meta = KANTHA_MOTIFS[motif];
  const primary = dayMode ? meta.threadPrimaryDay : meta.threadPrimary;
  const secondary = dayMode ? meta.threadSecondaryDay : meta.threadSecondary;
  const brass = dayMode ? '#8D6720' : '#C9A45C';
  const stitchDash = densityTier === 1 ? '3.2 2.4' : densityTier === 2 ? '4.5 1.8' : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle outer kantha framing ring for large / densely woven files */}
      {densityTier === 3 && (
        <circle
          cx="32"
          cy="32"
          r="28.5"
          stroke={brass}
          strokeOpacity={dayMode ? 0.45 : 0.42}
          strokeWidth="0.95"
          strokeDasharray="2.4 3.2"
        />
      )}

      {motif === 'phul' && (
        <g transform="translate(32 32)">
          {/* 8-petal Bengali shiuli/kantha rosette */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <path
              key={deg}
              d="M0 -6 C -5 -13, -4.5 -21, 0 -23.5 C 4.5 -21, 5 -13, 0 -6 Z"
              transform={`rotate(${deg})`}
              stroke={deg % 90 === 0 ? primary : secondary}
              strokeWidth={densityTier === 3 ? 1.65 : 1.3}
              strokeLinejoin="round"
              strokeDasharray={deg % 90 === 0 ? stitchDash : '2.2 2.2'}
              fill={densityTier >= 2 && deg % 90 === 0 ? primary : 'none'}
              fillOpacity={densityTier === 3 ? 0.22 : 0.12}
            />
          ))}
          {densityTier >= 2 &&
            [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <line
                key={`r-${deg}`}
                x1="0"
                y1="-8"
                x2="0"
                y2="-17"
                transform={`rotate(${deg})`}
                stroke={secondary}
                strokeWidth="0.95"
                strokeLinecap="round"
                strokeDasharray="2 2"
                opacity="0.72"
              />
            ))}
          <circle cx="0" cy="0" r="5.2" stroke={brass} strokeWidth="1.4" fill={brass} fillOpacity={densityTier >= 2 ? 0.3 : 0.08} />
          <circle cx="0" cy="0" r="2" fill={secondary} />
          {densityTier === 3 &&
            [22.5, 112.5, 202.5, 292.5].map((deg) => (
              <circle
                key={`k-${deg}`}
                cx="0"
                cy="-24"
                r="1.4"
                transform={`rotate(${deg})`}
                fill={brass}
              />
            ))}
        </g>
      )}

      {motif === 'kolka' && (
        <g transform="translate(32 33)">
          {/* Traditional paisley teardrop scroll */}
          <path
            d="M0 20 C -15 20, -20 4, -12 -9 C -6 -19, 7 -23, 13 -14 C 16 -9, 10 -6, 8 -10 C 4 -15, -3 -12, -5 -6 C -8 2, -2 9, 6 9 C 14 9, 16 1, 13 -5 C 19 3, 15 20, 0 20 Z"
            stroke={primary}
            strokeWidth={densityTier === 3 ? 1.8 : 1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={stitchDash}
            fill={densityTier >= 2 ? primary : 'none'}
            fillOpacity={densityTier === 3 ? 0.2 : 0.1}
          />
          {/* Inner echo scroll */}
          <path
            d="M-1 14 C -9 14, -12 4, -7 -4 C -3 -10, 4 -11, 6 -6"
            stroke={secondary}
            strokeWidth="1.15"
            strokeLinecap="round"
            strokeDasharray="2.5 2.1"
          />
          {densityTier >= 2 && (
            <>
              <circle cx="-1" cy="3" r="3" stroke={secondary} strokeWidth="1.15" fill={primary} fillOpacity="0.28" />
              <path d="M-8 10 Q -2 12 5 11" stroke={brass} strokeWidth="1" strokeDasharray="1.8 2" />
            </>
          )}
          {densityTier === 3 && (
            <>
              <circle cx="-13" cy="2" r="1.4" fill={brass} />
              <circle cx="-10" cy="-9" r="1.3" fill={secondary} />
              <circle cx="0" cy="-18" r="1.4" fill={brass} />
              <circle cx="11" cy="11" r="1.3" fill={secondary} />
              <circle cx="2" cy="17" r="1.3" fill={brass} />
            </>
          )}
        </g>
      )}

      {motif === 'dheu' && (
        <g>
          {/* Three flowing monsoon wave crests (audio rhythm) */}
          <path
            d="M8 22 Q 16 12, 24 22 T 40 22 T 56 22"
            stroke={secondary}
            strokeWidth={densityTier === 3 ? 1.65 : 1.3}
            strokeLinecap="round"
            strokeDasharray={stitchDash}
          />
          <path
            d="M6 32 Q 14.5 19, 23 32 T 41 32 T 58 32"
            stroke={primary}
            strokeWidth={densityTier === 3 ? 1.95 : 1.5}
            strokeLinecap="round"
          />
          <path
            d="M8 42 Q 16 32, 24 42 T 40 42 T 56 42"
            stroke={primary}
            strokeWidth={densityTier === 3 ? 1.6 : 1.25}
            strokeLinecap="round"
            strokeDasharray="3 2.2"
          />
          {densityTier >= 2 && (
            <>
              <path
                d="M14 50 Q 23 44, 32 50 T 50 50"
                stroke={brass}
                strokeWidth="1.1"
                strokeLinecap="round"
                strokeDasharray="2 2.4"
              />
              <circle cx="16" cy="14" r="1.5" fill={secondary} />
              <circle cx="32" cy="14" r="1.5" fill={primary} />
              <circle cx="48" cy="14" r="1.5" fill={secondary} />
            </>
          )}
          {densityTier === 3 && (
            <>
              <circle cx="23" cy="27" r="1.6" fill={brass} />
              <circle cx="41" cy="27" r="1.6" fill={brass} />
              <path d="M12 12 H52" stroke={brass} strokeOpacity="0.45" strokeWidth="0.9" strokeDasharray="2 3" />
              <path d="M12 54 H52" stroke={brass} strokeOpacity="0.45" strokeWidth="0.9" strokeDasharray="2 3" />
            </>
          )}
        </g>
      )}

      {motif === 'mach' && (
        <g transform="translate(32 32)">
          {/* Folk Jamdani fish motif */}
          <path
            d="M-21 0 C -13 -11, 1 -13, 12 -4 L 22 -11 L 19 0 L 22 11 L 12 4 C 1 13, -13 11, -21 0 Z"
            stroke={primary}
            strokeWidth={densityTier === 3 ? 1.8 : 1.4}
            strokeLinejoin="round"
            strokeDasharray={stitchDash}
            fill={densityTier >= 2 ? primary : 'none'}
            fillOpacity={densityTier === 3 ? 0.22 : 0.11}
          />
          {/* Eye */}
          <circle cx="-12" cy="-1.5" r="2.1" stroke={secondary} strokeWidth="1.1" fill={dayMode ? '#141B2D' : '#F6F1E7'} />
          {/* Gill curve */}
          <path d="M-7 -6 Q -4 0, -7 6" stroke={secondary} strokeWidth="1.2" strokeLinecap="round" />
          {/* Diamond folk scales */}
          {densityTier >= 2 && (
            <path
              d="M-2 -5 L 3 0 L -2 5 M 4 -5 L 9 0 L 4 5"
              stroke={secondary}
              strokeWidth="1.05"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {densityTier === 3 && (
            <>
              <path d="M-4 -10 Q 0 -16, 6 -10" stroke={brass} strokeWidth="1.1" strokeLinecap="round" strokeDasharray="2 1.6" />
              <path d="M-4 10 Q 0 16, 6 10" stroke={brass} strokeWidth="1.1" strokeLinecap="round" strokeDasharray="2 1.6" />
              <circle cx="1" cy="0" r="1.4" fill={brass} />
              <circle cx="7" cy="0" r="1.4" fill={brass} />
            </>
          )}
        </g>
      )}

      {motif === 'dhan' && (
        <g transform="translate(32 32)">
          {/* Central paddy stalk curving gracefully */}
          <path
            d="M0 24 Q -2 4, 2 -20"
            stroke={primary}
            strokeWidth={densityTier === 3 ? 1.7 : 1.35}
            strokeLinecap="round"
          />
          {[-14, -7, 0, 7, 14].map((y, idx) => (
            <g key={y}>
              <path
                d={`M0 ${y} Q -10 ${y - 3}, -12 ${y - 10} Q -4 ${y - 9}, 0 ${y}`}
                stroke={idx % 2 === 0 ? primary : secondary}
                strokeWidth="1.15"
                strokeLinejoin="round"
                fill={densityTier >= 2 ? (idx % 2 === 0 ? primary : secondary) : 'none'}
                fillOpacity={densityTier === 3 ? 0.28 : 0.14}
              />
              <path
                d={`M0 ${y - 2} Q 10 ${y - 5}, 12 ${y - 12} Q 4 ${y - 11}, 0 ${y - 2}`}
                stroke={idx % 2 === 0 ? secondary : primary}
                strokeWidth="1.15"
                strokeLinejoin="round"
                fill={densityTier >= 2 ? (idx % 2 === 0 ? secondary : primary) : 'none'}
                fillOpacity={densityTier === 3 ? 0.24 : 0.12}
              />
            </g>
          ))}
          {densityTier === 3 && (
            <>
              <circle cx="2" cy="-22" r="1.8" fill={brass} />
              <circle cx="-13" cy="-2" r="1.3" fill={secondary} />
              <circle cx="13" cy="-4" r="1.3" fill={secondary} />
            </>
          )}
        </g>
      )}
    </svg>
  );
};

/**
 * Serene procedural preview plate for the Museum Accession Detail Card
 * (zero external image URLs, never shows a broken image).
 */
export const KanthaPlatePreview: React.FC<{
  file: KanthaSampleFile;
  motif: KanthaMotifKind;
  densityTier: 1 | 2 | 3;
  dayMode?: boolean;
}> = ({ file, motif, densityTier, dayMode = false }) => {
  const toneBg = {
    teal: dayMode ? 'linear-gradient(135deg, #D9ECE9 0%, #EEF3EF 100%)' : 'linear-gradient(135deg, #0D2D38 0%, #10233A 100%)',
    indigo: dayMode ? 'linear-gradient(135deg, #DFE3F4 0%, #F1EFE8 100%)' : 'linear-gradient(135deg, #131C42 0%, #0B1026 100%)',
    shiuli: dayMode ? 'linear-gradient(135deg, #F3DFD1 0%, #F6F1E7 100%)' : 'linear-gradient(135deg, #2D1F2E 0%, #10233A 100%)',
    brass: dayMode ? 'linear-gradient(135deg, #ECE3CE 0%, #F6F1E7 100%)' : 'linear-gradient(135deg, #242228 0%, #10233A 100%)',
    slate: dayMode ? 'linear-gradient(135deg, #E2E6EC 0%, #F6F1E7 100%)' : 'linear-gradient(135deg, #142238 0%, #0B1026 100%)',
  }[file.plateTone];

  return (
    <div
      className="relative w-full aspect-[4/3] overflow-hidden flex items-center justify-center border"
      style={{
        background: toneBg,
        borderColor: dayMode ? 'rgba(141, 103, 32, 0.35)' : 'rgba(201, 164, 92, 0.35)',
      }}
    >
      {/* Jamdani corner diamond lines */}
      <svg viewBox="0 0 240 180" className="absolute inset-0 w-full h-full opacity-25" aria-hidden="true">
        <path
          d="M12 12 H228 V168 H12 Z"
          fill="none"
          stroke={dayMode ? '#8D6720' : '#C9A45C'}
          strokeWidth="0.9"
          strokeDasharray="4 4"
        />
        <path
          d="M120 18 L216 90 L120 162 L24 90 Z"
          fill="none"
          stroke={dayMode ? '#8D6720' : '#C9A45C'}
          strokeWidth="0.7"
          strokeDasharray="2 5"
        />
      </svg>
      <div className="relative z-10 flex flex-col items-center gap-2">
        <KanthaMotifSvg motif={motif} densityTier={densityTier} size={96} dayMode={dayMode} />
        <span
          className="text-[11px] tracking-widest"
          style={{ color: dayMode ? '#5B4B2A' : 'rgba(246,241,231,0.72)' }}
        >
          {KANTHA_MOTIFS[motif].labelBn} · {KANTHA_MOTIFS[motif].categoryBn}
        </span>
      </div>
    </div>
  );
};

function drawCanvasMotif(
  ctx: CanvasRenderingContext2D,
  motif: KanthaMotifKind,
  densityTier: 1 | 2 | 3,
  cx: number,
  cy: number,
  r: number,
  dayMode: boolean
) {
  const meta = KANTHA_MOTIFS[motif];
  const primary = dayMode ? meta.threadPrimaryDay : meta.threadPrimary;
  const secondary = dayMode ? meta.threadSecondaryDay : meta.threadSecondary;
  const brass = dayMode ? '#8D6720' : '#C9A45C';

  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (densityTier === 3) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = brass;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.4;
    ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const dash = densityTier === 1 ? [5, 4] : densityTier === 2 ? [7, 2.5] : [];
  ctx.setLineDash(dash);

  if (motif === 'phul') {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.2);
      ctx.bezierCurveTo(-r * 0.22, -r * 0.48, -r * 0.2, -r * 0.85, 0, -r * 0.94);
      ctx.bezierCurveTo(r * 0.2, -r * 0.85, r * 0.22, -r * 0.48, 0, -r * 0.2);
      ctx.strokeStyle = i % 2 === 0 ? primary : secondary;
      ctx.lineWidth = densityTier === 3 ? 2.4 : 1.8;
      if (densityTier >= 2 && i % 2 === 0) {
        ctx.fillStyle = primary;
        ctx.globalAlpha = densityTier === 3 ? 0.25 : 0.14;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    ctx.strokeStyle = brass;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = secondary;
    ctx.fill();
  } else if (motif === 'kolka') {
    ctx.beginPath();
    ctx.moveTo(0, r * 0.78);
    ctx.bezierCurveTo(-r * 0.65, r * 0.78, -r * 0.78, r * 0.05, -r * 0.42, -r * 0.42);
    ctx.bezierCurveTo(-r * 0.15, -r * 0.82, r * 0.35, -r * 0.88, r * 0.5, -r * 0.5);
    ctx.bezierCurveTo(r * 0.62, -r * 0.24, r * 0.34, -r * 0.12, r * 0.22, -r * 0.32);
    ctx.bezierCurveTo(r * 0.02, -r * 0.52, -r * 0.24, -r * 0.32, -r * 0.2, -r * 0.04);
    ctx.bezierCurveTo(-r * 0.15, r * 0.28, r * 0.14, r * 0.4, r * 0.38, r * 0.28);
    ctx.bezierCurveTo(r * 0.68, r * 0.12, r * 0.62, r * 0.78, 0, r * 0.78);
    ctx.strokeStyle = primary;
    ctx.lineWidth = densityTier === 3 ? 2.6 : 2;
    if (densityTier >= 2) {
      ctx.fillStyle = primary;
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.setLineDash([4, 3]);
    ctx.arc(0, r * 0.1, r * 0.15, 0, Math.PI * 2);
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else if (motif === 'dheu') {
    const offsets = [-r * 0.38, 0, r * 0.38];
    offsets.forEach((oy, idx) => {
      ctx.beginPath();
      ctx.setLineDash(idx === 1 ? [] : [5, 3.5]);
      ctx.moveTo(-r * 0.82, oy);
      ctx.quadraticCurveTo(-r * 0.45, oy - r * 0.32, 0, oy);
      ctx.quadraticCurveTo(r * 0.45, oy + r * 0.32, r * 0.82, oy);
      ctx.strokeStyle = idx === 0 ? secondary : primary;
      ctx.lineWidth = idx === 1 ? 2.8 : 2;
      ctx.stroke();
    });
  } else if (motif === 'mach') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.84, 0);
    ctx.bezierCurveTo(-r * 0.48, -r * 0.48, r * 0.08, -r * 0.54, r * 0.46, -r * 0.18);
    ctx.lineTo(r * 0.84, -r * 0.46);
    ctx.lineTo(r * 0.7, 0);
    ctx.lineTo(r * 0.84, r * 0.46);
    ctx.lineTo(r * 0.46, r * 0.18);
    ctx.bezierCurveTo(r * 0.08, r * 0.54, -r * 0.48, r * 0.48, -r * 0.84, 0);
    ctx.closePath();
    ctx.strokeStyle = primary;
    ctx.lineWidth = densityTier === 3 ? 2.6 : 2;
    if (densityTier >= 2) {
      ctx.fillStyle = primary;
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(-r * 0.46, -r * 0.06, r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = secondary;
    ctx.fill();
  } else {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, r * 0.82);
    ctx.quadraticCurveTo(-r * 0.08, 0, r * 0.08, -r * 0.78);
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (let i = -2; i <= 2; i++) {
      const y = i * r * 0.26;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(-r * 0.42, y - r * 0.14, -r * 0.48, y - r * 0.42);
      ctx.quadraticCurveTo(-r * 0.16, y - r * 0.34, 0, y);
      ctx.strokeStyle = i % 2 === 0 ? primary : secondary;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, y - r * 0.06);
      ctx.quadraticCurveTo(r * 0.42, y - r * 0.2, r * 0.48, y - r * 0.48);
      ctx.quadraticCurveTo(r * 0.16, y - r * 0.4, 0, y - r * 0.06);
      ctx.strokeStyle = i % 2 === 0 ? secondary : primary;
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function exportKanthaToPng(
  rows: KanthaMonthRow[],
  mode: 'poster' | 'wallpaper',
  dayMode: boolean
): void {
  const width = mode === 'poster' ? 1200 : 1920;
  const height = mode === 'poster' ? 1600 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bg = dayMode ? '#F6F1E7' : '#0B1026';
  const surface = dayMode ? '#ECE5D6' : '#10233A';
  const text = dayMode ? '#141B2D' : '#F6F1E7';
  const muted = dayMode ? '#525B6F' : 'rgba(246,241,231,0.68)';
  const brass = dayMode ? '#8D6720' : '#C9A45C';

  // Background wash
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const grad = ctx.createRadialGradient(width * 0.5, height * 0.32, 40, width * 0.5, height * 0.32, width * 0.72);
  grad.addColorStop(0, surface);
  grad.addColorStop(1, bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle cotton weave crosshatch
  ctx.save();
  ctx.strokeStyle = dayMode ? 'rgba(20,27,45,0.04)' : 'rgba(246,241,231,0.035)';
  ctx.lineWidth = 1;
  const step = 20;
  for (let x = 0; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Double brass & kantha running-stitch border
  const pad = mode === 'poster' ? 48 : 42;
  ctx.save();
  ctx.strokeStyle = brass;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
  ctx.setLineDash([12, 8]);
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.85;
  ctx.strokeRect(pad + 16, pad + 16, width - (pad + 16) * 2, height - (pad + 16) * 2);
  ctx.restore();

  // Header
  ctx.fillStyle = brass;
  ctx.textAlign = 'center';
  ctx.font = `500 ${mode === 'poster' ? 20 : 18}px "Hind Siliguri", sans-serif`;
  ctx.fillText('মেঘঝাঁপি · নকশি কাঁথা সংকলন', width / 2, pad + (mode === 'poster' ? 76 : 58));

  ctx.fillStyle = text;
  ctx.font = `600 ${mode === 'poster' ? 68 : 54}px "AlinurShishir", "Noto Serif Bengali", serif`;
  ctx.fillText('নকশি কাঁথা · ২০২৬', width / 2, pad + (mode === 'poster' ? 148 : 118));

  const totalFiles = rows.reduce((s, r) => s + r.nodes.length, 0);
  const totalBytes = rows.reduce((s, r) => s + r.totalBytes, 0);
  ctx.fillStyle = muted;
  ctx.font = `400 ${mode === 'poster' ? 22 : 19}px "Hind Siliguri", sans-serif`;
  ctx.fillText(
    `${formatNumberBn(totalFiles)} টি স্মৃতির ফোঁড় · ${formatBytesBn(totalBytes)} · ${formatNumberBn(rows.length)} টি মাস`,
    width / 2,
    pad + (mode === 'poster' ? 192 : 154)
  );

  // Quilt grid of monthly rows
  const gridTop = pad + (mode === 'poster' ? 245 : 190);
  const gridBottom = height - pad - (mode === 'poster' ? 120 : 92);
  const usableH = gridBottom - gridTop;
  const rowCount = Math.max(1, rows.length);
  const rowH = usableH / rowCount;
  const leftLabelW = mode === 'poster' ? 230 : 280;
  const rowLeft = pad + 56;
  const rowRight = width - pad - 56;

  rows.forEach((row, ri) => {
    const cy = gridTop + ri * rowH + rowH * 0.5;
    // Kantha row stitch divider
    if (ri > 0) {
      ctx.save();
      ctx.setLineDash([8, 9]);
      ctx.strokeStyle = brass;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rowLeft, gridTop + ri * rowH);
      ctx.lineTo(rowRight, gridTop + ri * rowH);
      ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = text;
    ctx.font = `600 ${mode === 'poster' ? 25 : 22}px "AlinurShishir", "Noto Serif Bengali", serif`;
    ctx.fillText(row.labelBn, rowLeft, cy - 4);
    ctx.fillStyle = muted;
    ctx.font = `400 ${mode === 'poster' ? 18 : 16}px "Hind Siliguri", sans-serif`;
    ctx.fillText(`${row.seasonBn} · ${formatNumberBn(row.nodes.length)} টি ফোঁড়`, rowLeft, cy + 22);

    const slotLeft = rowLeft + leftLabelW;
    const slotW = rowRight - slotLeft;
    const maxCols = Math.max(1, row.nodes.length);
    const colGap = Math.min(mode === 'poster' ? 110 : 148, slotW / Math.max(maxCols, 6));
    const motifR = Math.min(rowH * 0.31, colGap * 0.36, mode === 'poster' ? 38 : 34);

    row.nodes.forEach((node, ci) => {
      const mx = slotLeft + ci * colGap + colGap * 0.5;
      drawCanvasMotif(ctx, node.motif, node.densityTier, mx, cy, motifR, dayMode);
    });
  });

  // Footer legend
  const legendY = height - pad - (mode === 'poster' ? 56 : 44);
  ctx.textAlign = 'center';
  ctx.fillStyle = muted;
  ctx.font = `400 ${mode === 'poster' ? 19 : 17}px "Hind Siliguri", sans-serif`;
  ctx.fillText(
    'ফুল: ছবি  ·  কলকা: নথি  ·  ঢেউ: অডিও  ·  মাছ: ভিডিও  ·  ধানের শীষ: অন্যান্য',
    width / 2,
    legendY
  );

  const link = document.createElement('a');
  link.download = `meghjhanpi-kantha-2026-${mode}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

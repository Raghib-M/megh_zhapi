import React, { useId } from 'react';
import type { JhanpiWaterLayers } from '../utils/skyTheme';

interface JhanpiVesselProps {
  /** 0 (closed) to 1 (fully open) hinged lid progress */
  lidProgress?: number;
  /** Optional real storage water layers */
  layers?: JhanpiWaterLayers;
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Custom woven Bengali ঝাঁপি vessel rendered as crisp vector geometry.
 * - On Login: lid lifts progressively (0..4 digits -> 0..100% open).
 * - On Home / Storage: water rises & layers by real file type (teal images, periwinkle media, amber docs).
 */
export const JhanpiVessel: React.FC<JhanpiVesselProps> = ({
  lidProgress = 0,
  layers,
  size = 112,
  className = '',
  glow = false,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clampedLid = Math.max(0, Math.min(1, lidProgress));
  const lidRotateDeg = -clampedLid * 34;
  const lidLiftY = -clampedLid * 12;

  const bodyTop = 44;
  const bodyBottom = 96;
  const bodyHeight = bodyBottom - bodyTop;
  const totalFillH = layers ? layers.totalRatio * bodyHeight : 0;
  const imgH = layers ? totalFillH * layers.imageRatio : 0;
  const mediaH = layers ? totalFillH * layers.mediaRatio : 0;
  const otherH = layers ? totalFillH * layers.otherRatio : 0;

  const otherY = bodyBottom - otherH;
  const mediaY = otherY - mediaH;
  const imgY = mediaY - imgH;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 112"
      fill="none"
      className={`shrink-0 overflow-visible ${className}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`mj-jhanpi-clip-${uid}`}>
          <path d="M22 44H98L90 86C88.6 92.4 83.2 96 76.6 96H43.4C36.8 96 31.4 92.4 30 86L22 44Z" />
        </clipPath>
        <linearGradient id={`mj-jhanpi-lid-${uid}`} x1="20" y1="24" x2="100" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8C9EFF" />
          <stop offset="55%" stopColor="#62D6C5" />
          <stop offset="100%" stopColor="#8C9EFF" />
        </linearGradient>
        <radialGradient id={`mj-jhanpi-glow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#62D6C5" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#8C9EFF" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#8C9EFF" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft interior glow revealed as lid lifts */}
      <ellipse
        cx="60"
        cy="43"
        rx={glow ? 40 : 32}
        ry={glow ? 16 : 11}
        fill={`url(#mj-jhanpi-glow-${uid})`}
        style={{
          opacity: glow ? Math.max(0.35, clampedLid) : clampedLid * 0.9,
          transition: 'opacity 600ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />

      {/* Base shadow */}
      <ellipse cx="60" cy="101" rx="28" ry="4.5" fill="#000000" fillOpacity="0.22" />

      {/* Vessel back rim */}
      <path
        d="M21 44C21 40.5 38 38 60 38C82 38 99 40.5 99 44"
        fill="var(--mj-elevated)"
        stroke="var(--mj-border)"
        strokeWidth="1.2"
      />

      {/* Vessel glass body */}
      <path
        d="M22 44H98L90 86C88.6 92.4 83.2 96 76.6 96H43.4C36.8 96 31.4 92.4 30 86L22 44Z"
        fill="var(--mj-surface)"
        fillOpacity="0.72"
      />

      {/* Layered storage water clipped inside the woven ঝাঁপি */}
      {totalFillH > 0.5 && (
        <g clipPath={`url(#mj-jhanpi-clip-${uid})`}>
          {/* Bottom layer: documents / archives / other (amber #EBC77C) */}
          {otherH > 0 && (
            <rect
              x="16"
              y={otherY}
              width="88"
              height={otherH + 2}
              fill="#EBC77C"
              fillOpacity="0.82"
              style={{ transition: 'y 600ms cubic-bezier(0.16, 1, 0.3, 1), height 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          )}
          {/* Middle layer: video / audio (periwinkle #8C9EFF) */}
          {mediaH > 0 && (
            <rect
              x="16"
              y={mediaY}
              width="88"
              height={mediaH + 1}
              fill="#8C9EFF"
              fillOpacity="0.82"
              style={{ transition: 'y 600ms cubic-bezier(0.16, 1, 0.3, 1), height 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          )}
          {/* Top layer: photos/images (teal #62D6C5) */}
          {imgH > 0 && (
            <rect
              x="16"
              y={imgY}
              width="88"
              height={imgH + 1}
              fill="#62D6C5"
              fillOpacity="0.85"
              style={{ transition: 'y 600ms cubic-bezier(0.16, 1, 0.3, 1), height 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          )}
          {/* Gentle waterline meniscus shimmer */}
          <path
            d={`M18 ${Math.max(bodyTop, bodyBottom - totalFillH)} Q 40 ${Math.max(bodyTop, bodyBottom - totalFillH) - 2.5}, 60 ${Math.max(bodyTop, bodyBottom - totalFillH)} T 102 ${Math.max(bodyTop, bodyBottom - totalFillH)}`}
            stroke="#EDF0F7"
            strokeOpacity="0.55"
            strokeWidth="1.2"
            fill="none"
          />
        </g>
      )}

      {/* Subtle woven cane crosshatch over vessel body */}
      <g clipPath={`url(#mj-jhanpi-clip-${uid})`} opacity="0.34">
        <path
          d="M28 44L38 96M44 44L49 96M60 44V96M76 44L71 96M92 44L82 96"
          stroke="var(--mj-text)"
          strokeWidth="0.9"
        />
        <path
          d="M22 57H98M25 70H95M28 83H92"
          stroke="var(--mj-text)"
          strokeWidth="0.9"
        />
      </g>

      {/* Crisp vessel outer stroke */}
      <path
        d="M22 44H98L90 86C88.6 92.4 83.2 96 76.6 96H43.4C36.8 96 31.4 92.4 30 86L22 44Z"
        stroke="var(--mj-primary)"
        strokeOpacity="0.55"
        strokeWidth="1.6"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Hinged lid (pivots smoothly from left edge) */}
      <g
        style={{
          transformOrigin: '20px 42px',
          transform: `translateY(${lidLiftY}px) rotate(${lidRotateDeg}deg)`,
          transition: 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <path
          d="M19 42C19 32.5 27.5 27 38 27H82C92.5 27 101 32.5 101 42H19Z"
          fill={`url(#mj-jhanpi-lid-${uid})`}
          fillOpacity="0.9"
          stroke="var(--mj-border)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Soft curved woven handle */}
        <path
          d="M52 27C54 21.5 66 21.5 68 27"
          stroke="#EBC77C"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Amber front clasp */}
        <rect
          x="54"
          y="39.5"
          width="12"
          height="6"
          rx="2"
          fill="#EBC77C"
          stroke="#0A0F1C"
          strokeWidth="1.1"
        />
      </g>
    </svg>
  );
};

import React from 'react';
import { describeAlpanaBn, type AlpanaSpec } from '../utils/alpanaGenerator';

interface AlpanaCoverProps {
  spec: AlpanaSpec;
  size?: number;
  dayMode?: boolean;
  className?: string;
}

/**
 * Pure procedural Bengali আলপনা (rice-flour mandala) SVG generated from an AlpanaSpec.
 * Original geometry — crisp from 36px card emblems up to 128px folder cover plates.
 */
export const AlpanaCover: React.FC<AlpanaCoverProps> = ({
  spec,
  size = 48,
  dayMode = false,
  className = '',
}) => {
  const primary = dayMode ? spec.primaryColorDay : spec.primaryColorNight;
  const secondary = dayMode ? spec.secondaryColorDay : spec.secondaryColorNight;
  const brass = dayMode ? '#8D6720' : '#C9A45C';
  const paper = dayMode ? '#F6F1E7' : '#0B1026';
  const ink = dayMode ? '#141B2D' : '#F6F1E7';

  const petals = spec.petalCount;
  const petalAngles = Array.from({ length: petals }, (_, i) => (i * 360) / petals);
  const dots = spec.dotCount;
  const dotAngles = Array.from({ length: dots }, (_, i) => (i * 360) / dots);

  const label = describeAlpanaBn(spec);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
    >
      <circle cx="50" cy="50" r="48" fill={paper} stroke={brass} strokeWidth="1.2" strokeOpacity="0.65" />

      <g transform={`rotate(${spec.rotationDeg} 50 50)`}>
        {/* Outer rice-flour dotted rim (size & age cadence) */}
        {dotAngles.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const x = 50 + Math.cos(rad) * 42;
          const y = 50 + Math.sin(rad) * 42;
          const shareColor =
            !spec.isEmpty && spec.typeShares.length > 0
              ? dayMode
                ? spec.typeShares[idx % spec.typeShares.length].colorDay
                : spec.typeShares[idx % spec.typeShares.length].colorNight
              : brass;
          return (
            <circle
              key={`d-${deg}`}
              cx={x.toFixed(2)}
              cy={y.toFixed(2)}
              r={idx % 2 === 0 ? 1.85 : 1.15}
              fill={idx % 2 === 0 ? shareColor : ink}
              fillOpacity={spec.isEmpty ? 0.45 : idx % 2 === 0 ? 0.92 : 0.62}
            />
          );
        })}

        {/* Primary lotus/আলপনা petals */}
        {petalAngles.map((deg) => (
          <path
            key={`p-${deg}`}
            d="M50 50 C44 37 44 22 50 13 C56 22 56 37 50 50 Z"
            transform={`rotate(${deg} 50 50)`}
            fill={primary}
            fillOpacity={spec.isEmpty ? 0.12 : 0.24}
            stroke={primary}
            strokeWidth="1.1"
            strokeOpacity={spec.isEmpty ? 0.52 : 0.92}
          />
        ))}

        {/* Secondary fine inner petals (adds woven richness for non-empty folders) */}
        {!spec.isEmpty &&
          petalAngles.map((deg) => (
            <path
              key={`s-${deg}`}
              d="M50 50 C47.5 41 47.5 31 50 24 C52.5 31 52.5 41 50 50 Z"
              transform={`rotate(${deg + 180 / petals} 50 50)`}
              fill="none"
              stroke={secondary}
              strokeWidth="0.9"
              strokeOpacity="0.72"
            />
          ))}

        {/* Concentric brass rings proportional to storage size tier */}
        {spec.innerRingCount >= 1 && (
          <circle cx="50" cy="50" r="24" fill="none" stroke={brass} strokeWidth="0.9" strokeOpacity="0.72" />
        )}
        {spec.innerRingCount >= 2 && (
          <circle
            cx="50"
            cy="50"
            r="32"
            fill="none"
            stroke={brass}
            strokeWidth="0.75"
            strokeDasharray="2.5 2.5"
            strokeOpacity="0.65"
          />
        )}
        {spec.innerRingCount >= 3 && (
          <circle cx="50" cy="50" r="37" fill="none" stroke={primary} strokeWidth="0.85" strokeOpacity="0.55" />
        )}

        {/* Inner Jamdani diamond core */}
        <polygon
          points="50,39 61,50 50,61 39,50"
          fill={paper}
          stroke={brass}
          strokeWidth="1.15"
          strokeOpacity="0.92"
        />
        <circle cx="50" cy="50" r={spec.isEmpty ? 2.4 : 4.1} fill={primary} />
        <circle cx="50" cy="50" r="1.4" fill={ink} fillOpacity={spec.isEmpty ? 0.45 : 0.9} />
      </g>
    </svg>
  );
};

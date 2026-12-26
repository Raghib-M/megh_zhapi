import React, { useMemo } from 'react';
import { createAmbientMotes, createRainDrops } from '../utils/motionHelpers';

interface MonsoonSkyAmbientProps {
  enabled?: boolean;
  intensity?: 'subtle' | 'full';
  showClouds?: boolean;
  className?: string;
}

/**
 * Pure CSS GPU-accelerated atmospheric monsoon sky:
 * - Soft drifting layered cloud silhouettes
 * - Gentle diagonal rainfall streaks
 * - Floating twilight star/firefly motes (dark) or sunlit dust motes (light)
 */
export const MonsoonSkyAmbient: React.FC<MonsoonSkyAmbientProps> = ({
  enabled = true,
  intensity = 'subtle',
  showClouds = true,
  className = '',
}) => {
  const rainDrops = useMemo(() => createRainDrops(intensity === 'full' ? 16 : 8), [intensity]);
  const motes = useMemo(() => createAmbientMotes(intensity === 'full' ? 10 : 6), [intensity]);

  if (!enabled) return null;

  const isFull = intensity === 'full';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 overflow-hidden z-0 select-none ${className}`}
      style={{ contain: 'strict', transform: 'translateZ(0)' }}
    >
      {/* Ambient radial atmospheric breath */}
      <div
        className={`absolute -top-28 -right-24 w-[420px] h-[420px] rounded-full mj-sky-glow ${
          isFull ? 'opacity-48' : 'opacity-26'
        }`}
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--mj-primary) 28%, transparent) 0%, transparent 70%)',
        }}
      />
      <div
        className={`absolute -bottom-32 -left-24 w-[380px] h-[380px] rounded-full mj-sky-glow ${
          isFull ? 'opacity-42' : 'opacity-22'
        }`}
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--mj-secondary) 22%, transparent) 0%, transparent 72%)',
          animationDelay: '-3.5s',
        }}
      />

      {/* Slowly drifting monsoon cloud silhouettes */}
      {showClouds && (
        <div className="absolute inset-x-0 top-0 h-[44vh] overflow-hidden opacity-[0.14] dark:opacity-[0.18]">
          <svg
            viewBox="0 0 280 96"
            className="absolute top-[6%] left-0 w-[240px] sm:w-[320px] mj-cloud-drift-1"
            fill="currentColor"
            style={{ color: 'var(--mj-primary)' }}
          >
            <path d="M24 78h214c18 0 32-11 32-25 0-12-10-22-24-24-3-16-20-28-40-28-14 0-27 6-35 16-6-4-14-6-22-6-20 0-36 13-39 30-14 1-25 10-25 22 0 8 6 15 16 15z" />
          </svg>

          <svg
            viewBox="0 0 240 84"
            className="absolute top-[22%] left-0 w-[200px] sm:w-[270px] mj-cloud-drift-2"
            fill="currentColor"
            style={{ color: 'var(--mj-secondary)', opacity: 0.72 }}
          >
            <path d="M20 70h184c16 0 28-10 28-22 0-11-9-20-21-21-4-15-19-25-37-25-13 0-24 6-31 15-5-3-12-5-19-5-17 0-31 11-34 26-12 1-22 9-22 19 0 7 5 13 12 13z" />
          </svg>
        </div>
      )}

      {/* Gentle diagonal monsoon rain streaks */}
      <div className="absolute inset-0 overflow-hidden">
        {rainDrops.map((drop) => (
          <span
            key={drop.id}
            className="mj-raindrop absolute top-0 w-[1.5px] rounded-full"
            style={
              {
                left: `${drop.leftPct}%`,
                height: `${drop.heightPx}px`,
                background:
                  'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--mj-primary) 72%, var(--mj-secondary) 28%))',
                '--mj-rain-dur': `${drop.durationSec}s`,
                '--mj-rain-delay': `${drop.delaySec}s`,
                '--mj-rain-opacity': isFull ? drop.opacity : Number((drop.opacity * 0.55).toFixed(2)),
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Drifting firefly / starlight / paper-dust motes */}
      <div className="absolute inset-0 overflow-hidden">
        {motes.map((mote) => (
          <span
            key={mote.id}
            className="mj-mote absolute rounded-full"
            style={
              {
                left: `${mote.leftPct}%`,
                top: `${mote.topPct}%`,
                width: `${mote.sizePx}px`,
                height: `${mote.sizePx}px`,
                backgroundColor: mote.id % 3 === 0 ? 'var(--mj-accent)' : mote.id % 2 === 0 ? 'var(--mj-secondary)' : 'var(--mj-primary)',
                '--mj-mote-dur': `${mote.durationSec}s`,
                '--mj-mote-delay': `${mote.delaySec}s`,
                '--mj-mote-x': `${mote.driftX}px`,
                '--mj-mote-y': `${mote.driftY}px`,
                opacity: isFull ? 0.65 : 0.35,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
};

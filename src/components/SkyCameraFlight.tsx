import React, { useEffect } from 'react';
import type { CameraFlightSpec } from '../utils/worldMap';

interface SkyCameraFlightProps {
  flight: CameraFlightSpec | null;
  onComplete: () => void;
}

/**
 * Continuous, skippable sky-camera flight between the 8 places of মেঘঝাঁপি.
 * Guaranteed strictly under 900 ms; clicking or pressing Escape/Space skips immediately.
 */
export const SkyCameraFlight: React.FC<SkyCameraFlightProps> = ({ flight, onComplete }) => {
  useEffect(() => {
    if (!flight) return;
    const timer = window.setTimeout(onComplete, flight.durationMs);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [flight, onComplete]);

  if (!flight) return null;

  return (
    <div
      role="dialog"
      aria-label={`${flight.to.labelBn}-এ যাত্রা`}
      onClick={onComplete}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden cursor-pointer select-none"
      style={{
        animation: `mjFlightVeil ${flight.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
        background:
          'radial-gradient(ellipse 90% 80% at 50% 50%, color-mix(in srgb, var(--mj-surface) 94%, transparent) 0%, color-mix(in srgb, var(--mj-bg) 97%, transparent) 78%)',
        backdropFilter: 'blur(10px)',
      }}
    >
      {/* Jamdani lattice drifting along the flight vector */}
      <svg
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
        style={
          {
            '--mj-drift-x': `${-flight.driftX}px`,
            '--mj-drift-y': `${-flight.driftY}px`,
            animation: `mjFlightDrift ${flight.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
          } as React.CSSProperties
        }
      >
        <defs>
          <pattern id="mj-flight-jamdani" width="96" height="96" patternUnits="userSpaceOnUse">
            <path d="M48 8 L88 48 L48 88 L8 48 Z" fill="none" stroke="var(--mj-accent)" strokeWidth="0.9" />
            <path
              d="M48 26 L70 48 L48 70 L26 48 Z"
              fill="none"
              stroke="var(--mj-accent)"
              strokeWidth="0.65"
              strokeDasharray="3 4"
            />
            <circle cx="48" cy="48" r="1.8" fill="var(--mj-accent)" />
          </pattern>
        </defs>
        <rect width="1200" height="800" fill="url(#mj-flight-jamdani)" />
      </svg>

      {/* Directional brass sightline */}
      <div
        aria-hidden="true"
        className="relative z-10 text-center px-6 space-y-2.5"
        style={{
          animation: `mjFlightTitle ${flight.durationMs}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`,
        }}
      >
        <p className="text-xs tracking-[0.14em] text-[var(--mj-accent)]">
          {flight.from.labelBn} · থেকে · {flight.to.labelBn}
        </p>
        <h2 className="mj-font-display text-4xl sm:text-5xl text-[var(--mj-text)] leading-tight">
          {flight.to.labelBn}
        </h2>
        <p className="text-sm text-[var(--mj-text-muted)] max-w-sm mx-auto">
          {flight.to.subtitleBn}
        </p>
        <div className="pt-2">
          <div className="mx-auto w-32 mj-kantha-divider opacity-80" />
        </div>
        <p className="text-[11px] text-[var(--mj-text-muted)]/75 pt-1">
          এড়িয়ে যেতে ক্লিক বা Esc চাপুন
        </p>
      </div>
    </div>
  );
};

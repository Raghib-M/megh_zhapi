import React from 'react';

interface MeghjhanpiLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Custom মেঘঝাঁপি emblem inspired by a monsoon cloud canopy,
 * a woven Bengali storage box (ঝাঁপি), and a floating container.
 * Animates its hovering canopy lid, brass clasp glint, and soft raindrops.
 */
export const MeghjhanpiLogo: React.FC<MeghjhanpiLogoProps> = ({
  size = 36,
  className = '',
  animated = false,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`shrink-0 ${animated ? 'mj-logo-alive' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mj-logo-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D2C43" />
          <stop offset="100%" stopColor="#0C1220" />
        </linearGradient>
        <linearGradient id="mj-logo-canopy" x1="12" y1="12" x2="52" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#91A8FF" />
          <stop offset="100%" stopColor="#62D6C5" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#mj-logo-bg)" />
      <rect x="1" y="1" width="62" height="62" rx="13" stroke="#293851" strokeWidth="1.5" />
      {/* Tiny animated monsoon raindrops */}
      <line x1="20" y1="27" x2="18.5" y2="31" stroke="#62D6C5" strokeWidth="1.3" strokeLinecap="round" className="mj-logo-drop mj-logo-drop-1" />
      <line x1="32" y1="27" x2="30.5" y2="31" stroke="#91A8FF" strokeWidth="1.3" strokeLinecap="round" className="mj-logo-drop mj-logo-drop-2" />
      <line x1="44" y1="27" x2="42.5" y2="31" stroke="#62D6C5" strokeWidth="1.3" strokeLinecap="round" className="mj-logo-drop mj-logo-drop-3" />
      {/* Floating cloud canopy lid */}
      <g className="mj-logo-canopy">
        <path
          d="M12 26C12 20.8 16.2 16.5 21.5 16.5C23.2 16.5 24.9 17 26.3 17.9C28.4 13.8 32.6 11 37.5 11C44.2 11 49.6 16.2 50 22.8C51.8 23.8 53 25.8 53 28H12V26Z"
          fill="url(#mj-logo-canopy)"
        />
        <path d="M20 24H44" stroke="#0C1220" strokeWidth="1.5" strokeLinecap="round" opacity="0.28" />
      </g>
      {/* Woven storage box body */}
      <path
        d="M13 31H51L47.5 48C47.1 49.9 45.4 51.2 43.5 51.2H20.5C18.6 51.2 16.9 49.9 16.5 48L13 31Z"
        fill="#172337"
        stroke="#91A8FF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Woven lattice threads */}
      <path d="M23 31L26 51M32 31V51M41 31L38 51" stroke="#62D6C5" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <path d="M15 38H49M16.5 44.5H47.5" stroke="#91A8FF" strokeWidth="1.1" strokeLinecap="round" opacity="0.4" />
      {/* Golden brass clasp */}
      <rect x="28.5" y="28.5" width="7" height="4.8" rx="1.5" fill="#EBC77C" stroke="#0C1220" strokeWidth="1" className="mj-logo-clasp" />
    </svg>
  );
};

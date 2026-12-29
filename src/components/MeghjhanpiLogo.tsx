import React from 'react';

interface MeghjhanpiLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
  lidOpen?: boolean;
}

/**
 * Custom মেঘঝাঁপি emblem: a soft cloud silhouette whose base is woven
 * Bengali ঝাঁপি latticework, topped with a delicate hinged lid line
 * that lifts smoothly on hover, unlock, or drag-over.
 */
export const MeghjhanpiLogo: React.FC<MeghjhanpiLogoProps> = ({
  size = 36,
  className = '',
  animated = false,
  lidOpen = false,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`group shrink-0 ${animated ? 'mj-logo-alive' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mj-logo-bg-v2" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#182740" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
        <linearGradient id="mj-logo-cloud-v2" x1="10" y1="12" x2="54" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8EA2FF" />
          <stop offset="65%" stopColor="#7EF0D4" />
          <stop offset="100%" stopColor="#8EA2FF" />
        </linearGradient>
        <linearGradient id="mj-logo-lid-v2" x1="14" y1="16" x2="50" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A8B8FF" />
          <stop offset="100%" stopColor="#7EF0D4" />
        </linearGradient>
      </defs>

      {/* Deep ink squircle frame */}
      <rect width="64" height="64" rx="16" fill="url(#mj-logo-bg-v2)" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        stroke="rgba(148, 178, 255, 0.24)"
        strokeWidth="1.25"
      />

      {/* Soft inner rain-mint glow visible when lid lifts */}
      <ellipse
        cx="32"
        cy="31"
        rx="16"
        ry="5"
        fill="#7EF0D4"
        style={{
          opacity: lidOpen ? 0.55 : 0.14,
          transition: 'opacity 420ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />

      {/* Lifting lid line & soft cloud canopy */}
      <g
        className="mj-logo-canopy"
        style={{
          transformOrigin: '14px 29px',
          transform: lidOpen ? 'translateY(-4.5px) rotate(-14deg)' : undefined,
          transition: 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Top lid rim line */}
        <path
          d="M16 29.5H48"
          stroke="url(#mj-logo-lid-v2)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Soft cloud crown rising from the lid */}
        <path
          d="M14.5 29C14.5 24.4 18.2 20.6 22.8 20.6C24.2 20.6 25.6 21 26.8 21.7C28.8 17.6 32.8 14.8 37.5 14.8C43.5 14.8 48.4 19.3 49 25.1C50.3 25.9 51.2 27.3 51.4 29H14.5Z"
          fill="url(#mj-logo-cloud-v2)"
          fillOpacity="0.92"
        />
        {/* Subtle marigold handle crest */}
        <path
          d="M29 14.2C30.4 12.6 33.6 12.6 35 14.2"
          stroke="#F2C66D"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>

      {/* Woven Bengali ঝাঁপি lower body (cloud-soft corners) */}
      <path
        d="M14.5 32.5H49.5L46.4 45.2C45.6 48.6 42.6 51 39.1 51H24.9C21.4 51 18.4 48.6 17.6 45.2L14.5 32.5Z"
        fill="#121E33"
        stroke="#8EA2FF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Woven diagonal & horizontal bamboo/cane lattice lines */}
      <path
        d="M22.5 32.5L25.8 50.6M32 32.5V50.8M41.5 32.5L38.2 50.6"
        stroke="#7EF0D4"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.62"
      />
      <path
        d="M16.2 38.8H47.8M17.8 44.8H46.2"
        stroke="#8EA2FF"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M20 32.5L31 44.8M44 32.5L33 44.8M24 38.8L32 50.6M40 38.8L32 50.6"
        stroke="#8EA2FF"
        strokeWidth="0.9"
        strokeLinecap="round"
        opacity="0.3"
      />

      {/* Tiny warm marigold clasp */}
      <rect
        x="29"
        y="30.2"
        width="6"
        height="4.4"
        rx="1.5"
        fill="#F2C66D"
        stroke="#070B14"
        strokeWidth="1"
        className="mj-logo-clasp"
      />

      {/* Subtle raindrops falling gently inside logo when animated */}
      <circle cx="22" cy="27.5" r="0.9" fill="#7EF0D4" className="mj-logo-drop mj-logo-drop-1" />
      <circle cx="32" cy="26.5" r="0.9" fill="#EEF2FF" className="mj-logo-drop mj-logo-drop-2" />
      <circle cx="42" cy="27.5" r="0.9" fill="#7EF0D4" className="mj-logo-drop mj-logo-drop-3" />
    </svg>
  );
};

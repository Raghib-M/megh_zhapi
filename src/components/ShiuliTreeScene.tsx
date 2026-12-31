import React from 'react';
import type { ShiuliBlossomPlacement } from '../utils/livingPlaces';

interface ShiuliTreeSceneProps {
  blossoms: ShiuliBlossomPlacement[];
  selectedId: string | null;
  sweeping?: boolean;
  restoringId?: string | null;
  calmMode?: boolean;
  dayMode?: boolean;
  onSelectBlossom: (id: string) => void;
}

/**
 * শিউলিতলা — serene procedural night tree with fallen শিউলি blossoms.
 * Full canopy stays uncropped on both wide desktop and narrow mobile viewports.
 */
export const ShiuliTreeScene: React.FC<ShiuliTreeSceneProps> = ({
  blossoms,
  selectedId,
  sweeping = false,
  restoringId = null,
  calmMode = false,
  dayMode = false,
  onSelectBlossom,
}) => {
  const skyGrad = dayMode
    ? 'linear-gradient(180deg, #ECE7DC 0%, #F4EFE4 64%, #DCE0DF 100%)'
    : 'linear-gradient(180deg, #0B1026 0%, #101D38 62%, #10233A 100%)';
  const groundColor = dayMode ? '#CFD5CE' : '#0C172B';
  const trunkColor = dayMode ? '#4A3B31' : '#262C42';
  const leafBack = dayMode ? '#3E5A56' : '#132A3C';
  const leafFront = dayMode ? '#2D4846' : '#1A3A4F';
  const brass = dayMode ? '#8D6720' : '#C9A45C';

  return (
    <div
      className="relative w-full h-[290px] sm:h-[340px] overflow-hidden border border-[var(--mj-border)]"
      style={{ background: skyGrad }}
      role="group"
      aria-label="শিউলিতলা — ঝরে পড়া ফুল বেছে নিয়ে পুনরুদ্ধার করুন বা স্থায়ীভাবে মুছুন"
    >
      {/* Distant quiet moonlight halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[10%] top-[10%] w-28 h-28 rounded-full"
        style={{
          background: dayMode
            ? 'radial-gradient(circle, rgba(240,128,60,0.18) 0%, transparent 72%)'
            : 'radial-gradient(circle, rgba(246,241,231,0.17) 0%, transparent 72%)',
        }}
      />

      {/* Full-width ground hill band (stretches edge-to-edge cleanly) */}
      <svg
        viewBox="0 0 1200 120"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-[108px] sm:h-[118px]"
      >
        <path d="M0 34 Q300 4 620 26 T1200 18 L1200 120 L0 120 Z" fill={groundColor} />
        <path
          d="M0 34 Q300 4 620 26 T1200 18"
          fill="none"
          stroke={brass}
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />
      </svg>

      {/* Full-proportion Shiuli Tree (never crops canopy on desktop or mobile) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[26px] sm:bottom-[30px] flex justify-center">
        <svg
          viewBox="0 0 520 290"
          aria-hidden="true"
          className="w-[340px] sm:w-[440px] h-auto max-h-[260px] sm:max-h-[300px]"
        >
          {/* Back canopy layer */}
          <g fill={leafBack} fillOpacity="0.92">
            <ellipse cx="205" cy="96" rx="88" ry="48" />
            <ellipse cx="322" cy="100" rx="86" ry="46" />
            <ellipse cx="262" cy="64" rx="82" ry="44" />
            <ellipse cx="132" cy="128" rx="64" ry="34" />
            <ellipse cx="388" cy="130" rx="66" ry="34" />
          </g>

          {/* Tapered trunk & organic arching branches */}
          <path
            d="M244 268 C248 228 248 188 252 146 L268 146 C272 188 272 228 278 268 Z"
            fill={trunkColor}
          />
          <path
            d="M254 176 C222 148 186 130 142 134 M266 170 C298 142 336 128 380 134 M258 146 C250 116 236 96 212 86 M262 146 C272 114 290 96 318 86"
            fill="none"
            stroke={trunkColor}
            strokeWidth="7"
            strokeLinecap="round"
          />

          {/* Subtle curved root base */}
          <path
            d="M230 270 Q246 262 254 252 M292 270 Q276 262 268 252"
            fill="none"
            stroke={trunkColor}
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Front canopy layer */}
          <g fill={leafFront} fillOpacity="0.86">
            <ellipse cx="222" cy="104" rx="62" ry="32" />
            <ellipse cx="304" cy="108" rx="58" ry="30" />
            <ellipse cx="260" cy="78" rx="56" ry="30" />
            <ellipse cx="164" cy="128" rx="44" ry="22" />
            <ellipse cx="356" cy="132" rx="46" ry="22" />
          </g>

          {/* Quiet hanging tiny blossoms on canopy */}
          {[
            [176, 122],
            [220, 96],
            [262, 76],
            [308, 100],
            [348, 124],
            [202, 134],
            [292, 128],
            [382, 140],
            [144, 138],
          ].map(([cx, cy], idx) => (
            <g key={`c-${idx}`} opacity={dayMode ? 0.9 : 0.78}>
              <circle cx={cx} cy={cy} r="2.8" fill="#F6F1E7" />
              <circle cx={cx} cy={cy} r="1.2" fill="#F0803C" />
            </g>
          ))}
        </svg>
      </div>

      {/* Subtle brass ground accent ring around the fallen flowers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[108px] flex justify-center items-end pb-4"
      >
        <div
          className="w-[74%] max-w-[680px] h-[52px] rounded-[50%] border border-dashed"
          style={{ borderColor: dayMode ? 'rgba(141,103,32,0.22)' : 'rgba(201,164,92,0.18)' }}
        />
      </div>

      {/* Interactive Fallen শিউলি Blossoms */}
      {blossoms.length === 0 ? (
        <div className="relative z-10 h-full flex flex-col items-center justify-end pb-7 text-center px-4">
          <p className="mj-font-display text-lg text-[var(--mj-text)]">শিউলিতলা এখন পরিষ্কার</p>
          <p className="text-xs text-[var(--mj-text-muted)] mt-1">
            কোনো মুছে ফেলা ফুল মাটিতে নেই — সব স্মৃতি নিরাপদে ঝাঁপিতে আছে।
          </p>
        </div>
      ) : (
        <div className="relative z-10 w-full h-full">
          {blossoms.map((blossom) => {
            const selected = selectedId === blossom.id;
            const restoring = restoringId === blossom.id;
            return (
              <button
                key={blossom.id}
                type="button"
                onClick={() => onSelectBlossom(blossom.id)}
                aria-label={`${blossom.name} — ${blossom.stageLabelBn}`}
                title={`${blossom.name} (${blossom.stageLabelBn})`}
                className="group absolute cursor-pointer focus-visible:outline-none transition-all duration-700"
                style={{
                  left: `${blossom.xPct}%`,
                  top: `${blossom.yPct}%`,
                  transform: sweeping
                    ? `translate(220px, -18px) rotate(${blossom.tiltDeg + 90}deg) scale(${blossom.scale * 0.65})`
                    : restoring
                      ? `translate(0, -140px) scale(${blossom.scale * 0.9})`
                      : `translate(-50%, -50%) rotate(${blossom.tiltDeg}deg) scale(${selected ? blossom.scale * 1.24 : blossom.scale})`,
                  opacity: sweeping ? 0 : restoring ? 0 : blossom.petalOpacity,
                  transitionDelay: sweeping && !calmMode ? `${blossom.delaySec * 90}ms` : '0ms',
                }}
              >
                <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
                  {selected && (
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      stroke={brass}
                      strokeWidth="1.2"
                      strokeDasharray="2.5 2.5"
                    />
                  )}
                  {[0, 60, 120, 180, 240, 300].map((deg) => (
                    <ellipse
                      key={deg}
                      cx="18"
                      cy="9.5"
                      rx="3.4"
                      ry="6.6"
                      transform={`rotate(${deg} 18 18)`}
                      fill={blossom.petalColor}
                    />
                  ))}
                  <circle cx="18" cy="18" r="3.4" fill={blossom.stemColor} />
                  <circle cx="18" cy="18" r="1.2" fill="#0B1026" fillOpacity="0.45" />
                </svg>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

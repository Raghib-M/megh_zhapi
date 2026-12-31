import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Star } from 'lucide-react';
import {
  buildSampleTodayFireflies,
  getMotifForCategory,
  getSkyMoodForHour,
  getStitchDensityTier,
  type FireflyPlacement,
  type SkyMomentId,
} from '../../utils/kanthaLayout';
import { formatBytesBn } from '../../utils/formatBn';
import { KanthaMotifSvg } from './KanthaMotifSvg';

interface JamdaniHomeSkyProps {
  dayMode: boolean;
  calmMode: boolean;
  onJumpToKantha: () => void;
}

interface WaterRipple {
  id: number;
  xPct: number;
  yPct: number;
}

const SKY_MOMENTS: Array<{ id: SkyMomentId; hour: number; labelBn: string }> = [
  { id: 'dawn', hour: 6, labelBn: 'ভোর' },
  { id: 'noon', hour: 13, labelBn: 'দুপুর' },
  { id: 'dusk', hour: 18, labelBn: 'সন্ধ্যা' },
  { id: 'midnight', hour: 23, labelBn: 'নীল রাত' },
];

const STARS = [
  { x: 10, y: 12, r: 1.2, o: 0.7 },
  { x: 18, y: 24, r: 1.6, o: 0.5 },
  { x: 26, y: 9, r: 1.1, o: 0.8 },
  { x: 35, y: 18, r: 1.5, o: 0.45 },
  { x: 44, y: 8, r: 1.2, o: 0.65 },
  { x: 56, y: 14, r: 1.4, o: 0.75 },
  { x: 64, y: 7, r: 1.1, o: 0.6 },
  { x: 72, y: 20, r: 1.6, o: 0.55 },
  { x: 81, y: 11, r: 1.3, o: 0.82 },
  { x: 89, y: 22, r: 1.2, o: 0.5 },
  { x: 14, y: 38, r: 1.0, o: 0.4 },
  { x: 86, y: 36, r: 1.1, o: 0.45 },
  { x: 49, y: 26, r: 1.0, o: 0.45 },
  { x: 68, y: 31, r: 1.1, o: 0.5 },
];

const RAIN_WISPS = [
  { x: 12, delay: '0s', dur: '2.9s', h: 52 },
  { x: 28, delay: '0.8s', dur: '3.4s', h: 40 },
  { x: 46, delay: '1.7s', dur: '2.6s', h: 56 },
  { x: 63, delay: '0.4s', dur: '3.2s', h: 44 },
  { x: 79, delay: '1.2s', dur: '2.8s', h: 48 },
  { x: 91, delay: '2.1s', dur: '3.6s', h: 38 },
];

/**
 * Woven bamboo & brass ঝাঁপি vessel crafted specifically for the Midnight Jamdani
 * prototype. Renders both upright above the waterline and inverted as its reflection.
 */
const JamdaniJhanpiGraphic: React.FC<{ dayMode: boolean; lidOpen?: boolean; reflected?: boolean }> = ({
  dayMode,
  lidOpen = false,
  reflected = false,
}) => {
  const brass = dayMode ? '#8D6720' : '#C9A45C';
  const bodyFill = dayMode ? '#EFE8D8' : '#10233A';
  const lidFill = dayMode ? '#1F314D' : '#162F4C';
  const strokeMain = dayMode ? '#334059' : '#F6F1E7';
  const waterGlow = dayMode ? '#187569' : '#5FC9BC';
  const shiuli = '#F0803C';

  return (
    <svg
      viewBox="0 0 260 190"
      className={`w-full h-auto select-none ${reflected ? 'scale-y-[-1]' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`jmd-water-${reflected ? 'r' : 'm'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={waterGlow} stopOpacity="0.65" />
          <stop offset="55%" stopColor="#8C9EFF" stopOpacity="0.38" />
          <stop offset="100%" stopColor={brass} stopOpacity="0.45" />
        </linearGradient>
        <clipPath id={`jmd-clip-${reflected ? 'r' : 'm'}`}>
          <path d="M56 84 H204 L186 158 C184 166 177 171 169 171 H91 C83 171 76 166 74 158 Z" />
        </clipPath>
      </defs>

      {/* Soft lantern-warm interior glow peeking beneath the brass clasp */}
      {!reflected && (
        <ellipse
          cx="130"
          cy="82"
          rx="66"
          ry="16"
          fill={shiuli}
          fillOpacity={lidOpen ? 0.28 : 0.14}
          style={{ transition: 'fill-opacity 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      )}

      {/* Body shell */}
      <path
        d="M56 84 H204 L186 158 C184 166 177 171 169 171 H91 C83 171 76 166 74 158 Z"
        fill={bodyFill}
        fillOpacity={dayMode ? 0.94 : 0.88}
      />

      {/* Stored layered monsoon water inside vessel */}
      <g clipPath={`url(#jmd-clip-${reflected ? 'r' : 'm'})`}>
        <rect x="52" y="114" width="156" height="60" fill={`url(#jmd-water-${reflected ? 'r' : 'm'})`} />
        <path
          d="M52 114 Q 90 109, 130 114 T 208 114"
          stroke={dayMode ? '#F6F1E7' : '#F6F1E7'}
          strokeOpacity="0.58"
          strokeWidth="1.2"
        />
        {/* Jamdani woven diamond lattice across the vessel body */}
        {[82, 106, 130, 154, 178].map((x) => (
          <path
            key={x}
            d={`M${x} 84 L${x - 16} 128 L${x} 171 M${x} 84 L${x + 16} 128 L${x} 171`}
            stroke={brass}
            strokeOpacity={dayMode ? 0.32 : 0.28}
            strokeWidth="1"
          />
        ))}
        {/* Kantha horizontal stitch band */}
        <path d="M56 104 H204" stroke={brass} strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.6" />
        <path d="M64 146 H196" stroke={strokeMain} strokeWidth="0.9" strokeDasharray="3 5" strokeOpacity="0.35" />
      </g>

      {/* Outer brass hairline rim */}
      <path
        d="M56 84 H204 L186 158 C184 166 177 171 169 171 H91 C83 171 76 166 74 158 Z"
        stroke={brass}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Domed Jamdani lid */}
      <g
        style={{
          transformOrigin: '54px 82px',
          transform: lidOpen ? 'translateY(-10px) rotate(-14deg)' : 'translateY(0) rotate(0deg)',
          transition: 'transform 650ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <path
          d="M48 83 C48 61, 70 50, 96 50 H164 C190 50, 212 61, 212 83 Z"
          fill={lidFill}
          stroke={brass}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Jamdani diamond crown ornament */}
        <path
          d="M90 83 L106 62 L122 83 M114 83 L130 60 L146 83 M138 83 L154 62 L170 83"
          stroke={brass}
          strokeWidth="1.1"
          strokeOpacity="0.68"
        />
        <circle cx="130" cy="60" r="2.2" fill={shiuli} />
        {/* Arch handle */}
        <path
          d="M110 50 C114 34, 146 34, 150 50"
          stroke={brass}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        {/* Brushed brass clasp */}
        <rect
          x="118"
          y="77"
          width="24"
          height="11"
          rx="2.5"
          fill={brass}
          stroke={dayMode ? '#F6F1E7' : '#0B1026'}
          strokeWidth="1.2"
        />
        <circle cx="130" cy="82.5" r="2" fill={dayMode ? '#141B2D' : '#0B1026'} />
      </g>
    </svg>
  );
};

export const JamdaniHomeSky: React.FC<JamdaniHomeSkyProps> = ({
  dayMode,
  calmMode,
  onJumpToKantha,
}) => {
  const [selectedHour, setSelectedHour] = useState<number>(() => {
    const h = new Date().getHours();
    return h;
  });
  const fireflies = useMemo(() => buildSampleTodayFireflies(), []);
  const [activeFirefly, setActiveFirefly] = useState<FireflyPlacement>(fireflies[0]);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [ripples, setRipples] = useState<WaterRipple[]>([]);
  const [lidHover, setLidHover] = useState(false);
  const rippleSeq = useRef(0);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const mood = useMemo(() => getSkyMoodForHour(selectedHour), [selectedHour]);

  // Subtle mobile device-orientation tilt parallax (ignored in calmMode)
  useEffect(() => {
    if (calmMode || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const nx = Math.max(-1, Math.min(1, e.gamma / 28));
      const ny = Math.max(-1, Math.min(1, (e.beta - 35) / 28));
      setParallax({ x: nx, y: ny });
    };
    window.addEventListener('deviceorientation', onTilt, { passive: true });
    return () => window.removeEventListener('deviceorientation', onTilt);
  }, [calmMode]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (calmMode || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setParallax({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    });
  };

  const handleWaterRipple = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const id = ++rippleSeq.current;
    setRipples((prev) => [...prev.slice(-3), { id, xPct, yPct }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 1500);
  };

  const brass = dayMode ? '#8D6720' : '#C9A45C';
  const textMain = dayMode ? '#141B2D' : '#F6F1E7';
  const textMuted = dayMode ? '#4F586C' : 'rgba(246, 241, 231, 0.72)';

  const activeMotif = getMotifForCategory(activeFirefly.file.category);
  const activeDensity = getStitchDensityTier(activeFirefly.file.sizeBytes);

  return (
    <div className="space-y-8">
      {/* Main living sky stage */}
      <section
        ref={stageRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setParallax({ x: 0, y: 0 })}
        className="relative w-full overflow-hidden border"
        style={{
          borderColor: dayMode ? 'rgba(141,103,32,0.32)' : 'rgba(201,164,92,0.28)',
          borderRadius: '2px',
        }}
      >
        {/* Upper Sky Half (reflects time of day) */}
        <div
          className="relative h-[285px] sm:h-[345px] 2xl:h-[430px] overflow-hidden"
          style={{
            background: dayMode ? mood.skyGradientDay : mood.skyGradientNight,
            transition: 'background 650ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Original Jamdani loom diamond background geometry (Parallax Layer 1) */}
          <svg
            viewBox="0 0 1200 400"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              opacity: dayMode ? 0.14 : 0.12,
              transform: calmMode
                ? 'none'
                : `translate3d(${parallax.x * -10}px, ${parallax.y * -6}px, 0)`,
              transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <defs>
              <pattern id="mj-jamdani-sky" width="96" height="96" patternUnits="userSpaceOnUse">
                <path
                  d="M48 6 L90 48 L48 90 L6 48 Z"
                  fill="none"
                  stroke={brass}
                  strokeWidth="0.9"
                />
                <path
                  d="M48 22 L74 48 L48 74 L22 48 Z"
                  fill="none"
                  stroke={brass}
                  strokeWidth="0.7"
                  strokeDasharray="3 4"
                />
                <circle cx="48" cy="48" r="2.2" fill={brass} />
                <circle cx="0" cy="0" r="1.4" fill={brass} />
                <circle cx="96" cy="96" r="1.4" fill={brass} />
              </pattern>
            </defs>
            <rect width="1200" height="400" fill="url(#mj-jamdani-sky)" />
          </svg>

          {/* Subtle horizon atmospheric wash */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-[-48px] h-40 pointer-events-none"
            style={{
              background: `radial-gradient(ellipse 68% 95% at 50% 100%, ${
                dayMode ? mood.horizonGlowDay : mood.horizonGlowNight
              }, transparent 72%)`,
              transition: 'background 650ms ease',
            }}
          />

          {/* Quiet stars (night sky only) */}
          {!dayMode && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{
                opacity: mood.starOpacity,
                transform: calmMode
                  ? 'none'
                  : `translate3d(${parallax.x * -6}px, ${parallax.y * -4}px, 0)`,
                transition: 'opacity 600ms ease, transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              aria-hidden="true"
            >
              {STARS.map((s, i) => (
                <circle
                  key={i}
                  cx={s.x}
                  cy={s.y}
                  r={s.r * 0.14}
                  fill="#F6F1E7"
                  fillOpacity={s.o}
                />
              ))}
            </svg>
          )}

          {/* Verb 1: ঝরা — whisper-quiet rain wisps */}
          {!calmMode && (
            <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
              {RAIN_WISPS.map((w, i) => (
                <span
                  key={i}
                  className="mj-verb-jhora absolute top-0 w-[1px]"
                  style={{
                    left: `${w.x}%`,
                    height: `${w.h}px`,
                    background: `linear-gradient(180deg, transparent, ${
                      dayMode ? 'rgba(24,117,105,0.22)' : 'rgba(95,201,188,0.22)'
                    }, transparent)`,
                    animationDelay: w.delay,
                    animationDuration: w.dur,
                  }}
                />
              ))}
            </div>
          )}

          {/* Editorial Sky Greeting at Top */}
          <div className="relative z-10 text-center px-5 pt-5 sm:pt-8 2xl:pt-12 max-w-2xl mx-auto">
            <p className="text-xs" style={{ color: brass }}>
              বুধবার, ৩০ ডিসেম্বর ২০২৬ · {mood.labelBn} · {mood.hourLabelBn}
            </p>
            <h1
              className="mj-font-display mt-1.5 sm:mt-2 text-3xl sm:text-[3rem] 2xl:text-[3.5rem] leading-[1.15] text-balance"
              style={{ color: textMain }}
            >
              {mood.greetingBn}, মালিক
            </h1>
            <p className="mt-1.5 sm:mt-2 text-xs sm:text-[15px] leading-relaxed max-w-lg mx-auto" style={{ color: textMuted }}>
              {mood.subtitleBn}
            </p>
          </div>

          {/* Interactive জোনাকি (Fireflies for today's files) */}
          <div
            className="absolute inset-0 z-20 pointer-events-none"
            style={{
              transform: calmMode
                ? 'none'
                : `translate3d(${parallax.x * 16}px, ${parallax.y * 10}px, 0)`,
              transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Delicate kantha thread linking the focused firefly directly to the jhanpi clasp */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line
                x1={activeFirefly.xPct}
                y1={Math.min(82, activeFirefly.yPct + 20)}
                x2={50}
                y2={80}
                stroke={brass}
                strokeOpacity={dayMode ? 0.42 : 0.5}
                strokeWidth="0.2"
                strokeDasharray="1.1 1.2"
              />
            </svg>

            {fireflies.map((ff) => {
              const isActive = ff.file.id === activeFirefly.file.id;
              const yPos = Math.min(82, ff.yPct + 20);
              return (
                <button
                  key={ff.file.id}
                  type="button"
                  onClick={() => setActiveFirefly(ff)}
                  onMouseEnter={() => setActiveFirefly(ff)}
                  onFocus={() => setActiveFirefly(ff)}
                  className={`pointer-events-auto absolute group flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none ${
                    calmMode ? '' : 'mj-verb-bhasha'
                  }`}
                  style={{
                    left: `${ff.xPct}%`,
                    top: `${yPos}%`,
                    transform: calmMode ? 'translate(-50%, -50%)' : undefined,
                    animationDelay: `${ff.delaySec}s`,
                    opacity: isActive ? 1 : Math.max(0.58, mood.fireflyStrength),
                  }}
                  aria-label={`${ff.file.name} — ${ff.file.capturedLabelBn}`}
                >
                  <span
                    className="relative flex items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-125"
                    style={{
                      width: `${isActive ? 34 : 26}px`,
                      height: `${isActive ? 34 : 26}px`,
                      background: `radial-gradient(circle, ${ff.color} 0%, ${ff.color}44 45%, transparent 72%)`,
                    }}
                  >
                    <span
                      className="rounded-full"
                      style={{
                        width: `${isActive ? ff.sizePx * 0.72 : ff.sizePx * 0.56}px`,
                        height: `${isActive ? ff.sizePx * 0.72 : ff.sizePx * 0.56}px`,
                        backgroundColor: dayMode && ff.color === '#F6F1E7' ? '#334059' : ff.color,
                        boxShadow: dayMode ? 'none' : `0 0 12px ${ff.color}88`,
                      }}
                    />
                  </span>
                  <span
                    className={`hidden sm:block text-[11px] whitespace-nowrap transition-opacity duration-200 ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    style={{ color: textMain }}
                  >
                    {ff.file.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Center Woven ঝাঁপি resting right on the horizon waterline (dead-centered via flex) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[-14px] z-30 flex justify-center">
            <div
              className="pointer-events-auto w-[162px] sm:w-[216px] 2xl:w-[258px] cursor-pointer"
              onMouseEnter={() => setLidHover(true)}
              onMouseLeave={() => setLidHover(false)}
              onClick={onJumpToKantha}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onJumpToKantha();
                }
              }}
              aria-label="নকশি কাঁথা খুলুন"
              style={{
                transform: calmMode
                  ? 'none'
                  : `translate3d(${parallax.x * 6}px, ${parallax.y * 2.5}px, 0)`,
                transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <JamdaniJhanpiGraphic dayMode={dayMode} lidOpen={lidHover} />
            </div>
          </div>
        </div>

        {/* Hairline Brushed Brass Horizon Waterline */}
        <div
          aria-hidden="true"
          className="h-px w-full"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${brass} 28%, ${brass} 72%, transparent 100%)`,
            opacity: 0.72,
          }}
        />

        {/* Lower Still-Water Half with dead-centered reflection & click-to-ripple */}
        <div
          onClick={handleWaterRipple}
          className="relative h-[138px] sm:h-[175px] 2xl:h-[220px] overflow-hidden cursor-crosshair"
          style={{
            background: dayMode ? mood.waterGradientDay : mood.waterGradientNight,
            transition: 'background 650ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          title="জলে ট্যাপ করে ঢেউ তুলুন"
        >
          {/* Reflected inverted ঝাঁপি (dead-centered via flex) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[-14px] flex justify-center"
          >
            <div
              className={`w-[162px] sm:w-[216px] 2xl:w-[258px] ${calmMode ? '' : 'mj-verb-dheu-sway-center'}`}
              style={{
                opacity: dayMode ? mood.reflectionOpacity * 0.36 : mood.reflectionOpacity * 0.44,
                filter: 'blur(1.2px)',
                maskImage: 'linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.28) 58%, transparent 94%)',
                WebkitMaskImage: 'linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.28) 58%, transparent 94%)',
              }}
            >
              <JamdaniJhanpiGraphic dayMode={dayMode} lidOpen={lidHover} reflected />
            </div>
          </div>

          {/* Horizontal still-water shimmer lines */}
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
            {[16, 32, 50, 68, 84].map((topPct, i) => (
              <div
                key={i}
                className="mx-auto h-px"
                style={{
                  marginTop: i === 0 ? '20px' : '26px',
                  width: `${68 - i * 8}%`,
                  background: `linear-gradient(90deg, transparent, ${
                    dayMode ? 'rgba(20,27,45,0.14)' : 'rgba(246,241,231,0.16)'
                  }, transparent)`,
                }}
              />
            ))}
          </div>

          {/* Interactive concentric ঢেউ ripples on tap */}
          {ripples.map((rp) => (
            <span
              key={rp.id}
              className="mj-verb-dheu-ring absolute -translate-x-1/2 -translate-y-1/2 rounded-full border pointer-events-none"
              style={{
                left: `${rp.xPct}%`,
                top: `${rp.yPct}%`,
                width: '120px',
                height: '34px',
                borderColor: dayMode ? '#187569' : '#5FC9BC',
              }}
            />
          ))}

          {/* Time-of-day scrubber pinned quietly on the water */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-5 inset-x-0 flex items-center justify-center px-4"
          >
            <div
              className="inline-flex items-center gap-1 p-1 border"
              style={{
                borderColor: dayMode ? 'rgba(141,103,32,0.34)' : 'rgba(201,164,92,0.32)',
                backgroundColor: dayMode ? 'rgba(246,241,231,0.82)' : 'rgba(11,16,38,0.74)',
                backdropFilter: 'blur(8px)',
              }}
            >
              {SKY_MOMENTS.map((m) => {
                const active = mood.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedHour(m.hour)}
                    className="min-h-[34px] px-3.5 text-xs tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active
                        ? dayMode
                          ? '#141B2D'
                          : '#C9A45C'
                        : 'transparent',
                      color: active
                        ? dayMode
                          ? '#F6F1E7'
                          : '#0B1026'
                        : textMuted,
                    }}
                  >
                    {m.labelBn}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Kantha running-stitch hairline divider */}
      <div className="mj-kantha-divider" aria-hidden="true" />

      {/* Focused Today's Firefly Memory Preview + Single Primary Link to নকশি কাঁথা */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-center">
        <div className="lg:col-span-8 flex flex-row items-center gap-4 sm:gap-5">
          <div
            className="shrink-0 w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center border"
            style={{
              borderColor: dayMode ? 'rgba(141,103,32,0.34)' : 'rgba(201,164,92,0.32)',
              backgroundColor: dayMode ? 'rgba(236,229,214,0.6)' : 'rgba(16,35,58,0.65)',
            }}
          >
            <KanthaMotifSvg
              motif={activeMotif}
              densityTier={activeDensity}
              size={58}
              dayMode={dayMode}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 text-xs" style={{ color: brass }}>
              <span>আজকের জোনাকি</span>
              <span aria-hidden="true">·</span>
              <span>{activeFirefly.file.folderName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{activeFirefly.file.capturedLabelBn}</span>
              {activeFirefly.file.starred && (
                <Star className="w-3.5 h-3.5 fill-current" style={{ color: '#F0803C' }} />
              )}
            </div>
            <h2 className="mj-font-display text-2xl sm:text-[1.75rem] truncate" style={{ color: textMain }}>
              {activeFirefly.file.name}
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: textMuted }}>
              {activeFirefly.file.noteBn}
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="tabular-nums">{formatBytesBn(activeFirefly.file.sizeBytes)}</span>
            </p>
          </div>
        </div>

        <div className="lg:col-span-4 flex lg:justify-end">
          <button
            type="button"
            onClick={onJumpToKantha}
            className="min-h-[44px] inline-flex items-center gap-2.5 px-6 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: dayMode ? '#141B2D' : '#8C9EFF',
              color: dayMode ? '#F6F1E7' : '#0B1026',
            }}
          >
            <span>নকশি কাঁথা দেখুন</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>
    </div>
  );
};

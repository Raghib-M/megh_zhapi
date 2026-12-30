import React, { useEffect, useRef, useState } from 'react';

interface MonsoonSkyAmbientProps {
  enabled?: boolean;
  intensity?: 'subtle' | 'full';
  showClouds?: boolean;
  className?: string;
}

interface BurstDrop {
  id: number;
  x: number;
  y: number;
}

/**
 * Lightweight atmospheric monsoon sky:
 * - Soft aurora radial glows
 * - Faint canvas rain that automatically pauses when tab is hidden or prefers-reduced-motion
 * - Clickable drifting clouds that trigger a delicate raindrop burst
 */
export const MonsoonSkyAmbient: React.FC<MonsoonSkyAmbientProps> = ({
  enabled = true,
  intensity = 'subtle',
  showClouds = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bursts, setBursts] = useState<BurstDrop[]>([]);
  const burstSeq = useRef(0);

  const isFull = intensity === 'full';

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const dropCount = isFull ? 46 : 20;
    const drops = Array.from({ length: dropCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 12 + Math.random() * (isFull ? 18 : 11),
      speed: (isFull ? 3.8 : 2.1) + Math.random() * 2.2,
      alpha: (isFull ? 0.16 : 0.08) + Math.random() * 0.08,
    }));

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const draw = () => {
      rafId = 0;
      if (document.hidden) return;
      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains('dark');
      ctx.strokeStyle = isDark ? 'rgba(142, 162, 255, 1)' : 'rgba(91, 116, 232, 1)';
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';

      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        ctx.globalAlpha = isDark ? d.alpha : d.alpha * 0.55;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.22, d.y + d.len);
        ctx.stroke();

        d.y += d.speed;
        d.x -= d.speed * 0.22;
        if (d.y > height + 20) {
          d.y = -20 - Math.random() * 40;
          d.x = Math.random() * (width + 120);
        }
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    if (!document.hidden) {
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, isFull]);

  if (!enabled) return null;

  const triggerCloudBurst = (e: React.MouseEvent<HTMLButtonElement>) => {
    const id = ++burstSeq.current;
    const rect = e.currentTarget.getBoundingClientRect();
    setBursts((prev) => [...prev.slice(-4), { id, x: rect.left + rect.width / 2, y: rect.bottom - 6 }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 900);
  };

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 overflow-hidden z-0 select-none ${className}`}
      style={{ contain: 'strict' }}
    >
      {/* Very soft aurora radial wash behind canvas */}
      <div
        className={`absolute -top-36 right-[-8%] w-[520px] h-[520px] rounded-full mj-sky-glow ${
          isFull ? 'opacity-50' : 'opacity-28'
        }`}
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--mj-primary) 24%, transparent) 0%, transparent 70%)',
        }}
      />
      <div
        className={`absolute -bottom-40 left-[-6%] w-[480px] h-[480px] rounded-full mj-sky-glow ${
          isFull ? 'opacity-42' : 'opacity-22'
        }`}
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--mj-secondary) 20%, transparent) 0%, transparent 72%)',
          animationDelay: '-3.5s',
        }}
      />

      {/* Lightweight faint canvas rainfall (pauses when tab hidden) */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Clickable softly drifting clouds — clicking releases a tiny rain burst */}
      {showClouds && (
        <div className="absolute inset-x-0 top-14 md:top-0 h-[36vh] overflow-hidden opacity-[0.10] sm:opacity-[0.14] dark:opacity-[0.12] dark:sm:opacity-[0.16]">
          <button
            type="button"
            tabIndex={-1}
            onClick={triggerCloudBurst}
            className="pointer-events-auto absolute top-[18%] sm:top-[8%] left-0 w-[200px] sm:w-[300px] mj-cloud-drift-1 cursor-pointer bg-transparent border-0 p-0"
            style={{ color: 'var(--mj-primary)' }}
          >
            <svg viewBox="0 0 280 96" fill="currentColor" className="w-full h-auto">
              <path d="M24 78h214c18 0 32-11 32-25 0-12-10-22-24-24-3-16-20-28-40-28-14 0-27 6-35 16-6-4-14-6-22-6-20 0-36 13-39 30-14 1-25 10-25 22 0 8 6 15 16 15z" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={triggerCloudBurst}
            className="pointer-events-auto absolute top-[24%] left-0 w-[180px] sm:w-[250px] mj-cloud-drift-2 cursor-pointer bg-transparent border-0 p-0"
            style={{ color: 'var(--mj-secondary)', opacity: 0.72 }}
          >
            <svg viewBox="0 0 240 84" fill="currentColor" className="w-full h-auto">
              <path d="M20 70h184c16 0 28-10 28-22 0-11-9-20-21-21-4-15-19-25-37-25-13 0-24 6-31 15-5-3-12-5-19-5-17 0-31 11-34 26-12 1-22 9-22 19 0 7 5 13 12 13z" />
            </svg>
          </button>
        </div>
      )}

      {/* Subtle raindrop bursts triggered when a cloud is clicked */}
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="fixed pointer-events-none"
          style={{ left: burst.x, top: burst.y }}
        >
          {[-34, -18, -4, 12, 26, 38].map((offset, idx) => (
            <span
              key={idx}
              className="absolute w-[2px] h-3 rounded-full mj-cloud-burst-drop"
              style={{
                left: offset,
                backgroundColor: idx % 2 === 0 ? 'var(--mj-secondary)' : 'var(--mj-primary)',
                animationDelay: `${idx * 35}ms`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

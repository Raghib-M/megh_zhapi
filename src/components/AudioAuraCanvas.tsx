import React, { useEffect, useRef } from 'react';
import { monsoonAudio } from '../utils/monsoonAudio';
import { readCurrentPaletteTokens, prefersReducedMotion } from '../utils/threeRuntime';

interface AudioAuraCanvasProps {
  playing: boolean;
}

/**
 * Zero-overhead 2D Canvas radial aurora spectrum driven directly by
 * monsoonAudio's real Web Audio AnalyserNode (zero React re-renders per frame).
 */
export const AudioAuraCanvas: React.FC<AudioAuraCanvasProps> = ({ playing }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    let frameId = 0;
    let smoothed = new Float32Array(32);

    const draw = (ts: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 300;
      const h = canvas.clientHeight || 116;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const tokens = readCurrentPaletteTokens();
      const t = ts * 0.001;
      const bins = playingRef.current ? monsoonAudio.getSpectrum() : null;
      const cx = w / 2;
      const cy = h / 2;
      const barCount = 32;

      // Ambient breathing core aura
      const energy = bins ? monsoonAudio.getEnergyLevel() : 0.14 + Math.sin(t * 1.4) * 0.06;
      const auraR = Math.min(w, h) * (0.36 + energy * 0.22);
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR * 1.7);
      grad.addColorStop(0, `${tokens.secondary}${playingRef.current ? '44' : '22'}`);
      grad.addColorStop(0.55, `${tokens.primary}1a`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR * 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Symmetric luminous horizon spectrum bars
      const totalW = Math.min(w - 24, 290);
      const gap = 3;
      const barW = Math.max(2.5, (totalW - gap * (barCount - 1)) / barCount);
      const startX = cx - totalW / 2;

      for (let i = 0; i < barCount; i++) {
        // Mirror around center for calm symmetrical balance
        const mirrorIdx = Math.abs(i - (barCount - 1) / 2);
        const binIdx = Math.min(
          bins ? bins.length - 1 : 0,
          Math.floor((mirrorIdx / (barCount / 2)) * (bins ? bins.length * 0.65 : 1))
        );
        const raw = bins
          ? bins[binIdx] / 255
          : reduced
            ? 0.14
            : 0.12 + 0.08 * Math.sin(t * 1.9 + i * 0.38);
        smoothed[i] += (raw - smoothed[i]) * 0.22;

        const barH = Math.max(5, smoothed[i] * (h * 0.72));
        const x = startX + i * (barW + gap);
        const y = cy - barH / 2;

        const barGrad = ctx.createLinearGradient(0, y, 0, y + barH);
        barGrad.addColorStop(0, tokens.secondary);
        barGrad.addColorStop(0.5, tokens.primary);
        barGrad.addColorStop(1, tokens.accent);
        ctx.fillStyle = barGrad;
        ctx.globalAlpha = playingRef.current ? 0.92 : 0.42;

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reduced) {
        frameId = requestAnimationFrame(draw);
      }
    };

    frameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="অডিও-সক্রিয় বর্ষার তরঙ্গ"
      className="w-full h-[96px] rounded-xl border border-[var(--mj-border)]/55 bg-[var(--mj-bg)]/55"
    />
  );
};

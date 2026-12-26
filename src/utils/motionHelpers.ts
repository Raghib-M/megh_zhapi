/**
 * Pure helpers for time-of-day Bengali greetings, easing curves,
 * staggered reveal timing, and deterministic ambient particle specs.
 */

export function getBengaliGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'শুভ সকাল';
  if (hour >= 12 && hour < 15) return 'শুভ দুপুর';
  if (hour >= 15 && hour < 18) return 'শুভ বিকাল';
  if (hour >= 18 && hour < 21) return 'শুভ সন্ধ্যা';
  return 'শুভ রাত্রি';
}

export function getBengaliSkyMood(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return 'ভোরের শান্ত মেঘলা আকাশ';
  if (hour >= 10 && hour < 15) return 'দিনের উজ্জ্বল ঝাঁপি খোলা রয়েছে';
  if (hour >= 15 && hour < 18) return 'বিকালের স্নিগ্ধ বাতাস ও আলো';
  if (hour >= 18 && hour < 21) return 'সন্ধ্যার মেঘরাত নেমে এসেছে';
  return 'নীরব রাতের নিরাপদ ক্লাউড ভান্ডার';
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function getStaggerDelayMs(index: number, stepMs = 45, maxMs = 420): number {
  if (index <= 0) return 0;
  return Math.min(maxMs, Math.round(index * stepMs));
}

export function interpolateValue(from: number, to: number, progress: number): number {
  return from + (to - from) * easeOutCubic(progress);
}

export interface RainDropSpec {
  id: number;
  leftPct: number;
  heightPx: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
}

export interface AmbientMoteSpec {
  id: number;
  leftPct: number;
  topPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  driftX: number;
  driftY: number;
}

function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createRainDrops(count = 26): RainDropSpec[] {
  return Array.from({ length: count }, (_, i) => {
    const r1 = pseudoRandom(i * 3 + 1);
    const r2 = pseudoRandom(i * 3 + 2);
    const r3 = pseudoRandom(i * 3 + 3);
    return {
      id: i,
      leftPct: Number((r1 * 108 - 4).toFixed(2)),
      heightPx: Math.round(28 + r2 * 44),
      durationSec: Number((0.95 + r3 * 0.95).toFixed(2)),
      delaySec: Number((-r2 * 2.4).toFixed(2)),
      opacity: Number((0.14 + r3 * 0.24).toFixed(2)),
    };
  });
}

export function createAmbientMotes(count = 18): AmbientMoteSpec[] {
  return Array.from({ length: count }, (_, i) => {
    const r1 = pseudoRandom(i * 5 + 11);
    const r2 = pseudoRandom(i * 5 + 13);
    const r3 = pseudoRandom(i * 5 + 17);
    const r4 = pseudoRandom(i * 5 + 19);
    return {
      id: i,
      leftPct: Number((r1 * 96 + 2).toFixed(2)),
      topPct: Number((r2 * 92 + 4).toFixed(2)),
      sizePx: Math.round(2 + r3 * 4),
      durationSec: Number((5.5 + r4 * 6.5).toFixed(2)),
      delaySec: Number((-r1 * 8).toFixed(2)),
      driftX: Math.round((r2 - 0.5) * 34),
      driftY: Math.round(-16 - r3 * 28),
    };
  });
}

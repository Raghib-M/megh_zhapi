import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CloudLightning,
  CloudRain,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { monsoonAudio, type MonsoonMix } from '../utils/monsoonAudio';
import {
  formatTimerClockBn,
  getBreathPhase,
  SKY_SEASON_PRESETS,
  type SkySeason,
} from '../utils/gardenHelpers';
import { formatNumberBn } from '../utils/formatBn';
import { AudioAuraCanvas } from './AudioAuraCanvas';

interface MonsoonStudioDrawerProps {
  open: boolean;
  onClose: () => void;
  skySeason: SkySeason;
  onChangeSkySeason: (season: SkySeason) => void;
  onRandomWalk?: () => void;
  fileCount: number;
  soundPlaying: boolean;
  onToggleSound: () => void;
  mix: MonsoonMix;
  onChangeMix: (next: MonsoonMix) => void;
}

const TIMER_PRESETS = [
  { minutes: 25, label: '২৫ মি' },
  { minutes: 15, label: '১৫ মি' },
  { minutes: 5, label: '৫ মি' },
];

export const MonsoonStudioDrawer: React.FC<MonsoonStudioDrawerProps> = ({
  open,
  onClose,
  skySeason,
  onChangeSkySeason,
  onRandomWalk,
  fileCount,
  soundPlaying,
  onToggleSound,
  mix,
  onChangeMix,
}) => {
  // Timestamp-anchored Zen Focus Timer (zero background-tab drift)
  const [selectedMinutes, setSelectedMinutes] = useState(25);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const endTimeRef = useRef<number | null>(null);

  // 4-7-8 calm breathing pacer
  const [breathActive, setBreathActive] = useState(false);
  const [breathElapsed, setBreathElapsed] = useState(0);

  useEffect(() => {
    if (!timerRunning) return;
    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + remainingSeconds * 1000;
    }
    const id = window.setInterval(() => {
      if (!endTimeRef.current) return;
      const left = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0) {
        setTimerRunning(false);
        endTimeRef.current = null;
        monsoonAudio.playChime();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!breathActive) return;
    const start = Date.now() - breathElapsed * 1000;
    const id = window.setInterval(() => {
      setBreathElapsed((Date.now() - start) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [breathActive]);

  const totalTimerSec = selectedMinutes * 60;
  const timerProgress = Math.max(0, Math.min(1, 1 - remainingSeconds / Math.max(1, totalTimerSec)));
  const ringR = 52;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - timerProgress);

  const breath = useMemo(() => getBreathPhase(breathElapsed), [breathElapsed]);

  if (!open) return null;

  const handleSelectPreset = (minutes: number) => {
    setTimerRunning(false);
    endTimeRef.current = null;
    setSelectedMinutes(minutes);
    setRemainingSeconds(minutes * 60);
  };

  const handleToggleTimer = () => {
    if (timerRunning) {
      setTimerRunning(false);
      endTimeRef.current = null;
    } else {
      const startFrom = remainingSeconds <= 0 ? selectedMinutes * 60 : remainingSeconds;
      if (remainingSeconds <= 0) setRemainingSeconds(startFrom);
      endTimeRef.current = Date.now() + startFrom * 1000;
      setTimerRunning(true);
    }
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    endTimeRef.current = null;
    setRemainingSeconds(selectedMinutes * 60);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/55 mj-backdrop-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="বর্ষা স্টুডিও ও মনোযোগ কক্ষ"
        className="relative z-10 w-full max-w-[360px] h-full border-l border-[var(--mj-border)]/85 bg-[var(--mj-surface)] p-5 sm:p-6 overflow-y-auto space-y-6 shadow-2xl mj-toast-slide"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--mj-border)]/60">
          <div>
            <h2 className="mj-font-display text-xl leading-tight">বর্ষা স্টুডিও</h2>
            <p className="text-[11px] text-[var(--mj-text-muted)] mt-0.5">
              শান্ত ধ্বনি · মনোযোগ ঘড়ি · আকাশের আবহ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Zero-Asset Procedural Monsoon Soundscape */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {soundPlaying ? (
                <Volume2 className="w-4 h-4 text-[var(--mj-secondary)]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--mj-text-muted)]" />
              )}
              <span>বর্ষার ধ্বনি (অফলাইন সিন্থ)</span>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                soundPlaying
                  ? 'border-[var(--mj-secondary)]/55 bg-[var(--mj-secondary)]/15 text-[var(--mj-secondary)]'
                  : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/60 text-[var(--mj-text)] hover:border-[var(--mj-primary)]/45'
              }`}
            >
              {soundPlaying ? 'বন্ধ করুন' : 'শুরু করুন'}
            </button>
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--mj-border)]/65 bg-[var(--mj-bg)]/45 p-4">
            <AudioAuraCanvas playing={soundPlaying} />
            {[
              {
                key: 'rain' as const,
                label: 'হালকা বৃষ্টি',
                icon: CloudRain,
                color: '#4FD1B8',
              },
              {
                key: 'wind' as const,
                label: 'রাতের বাতাস',
                icon: Wind,
                color: '#7FA5F8',
              },
              {
                key: 'thunder' as const,
                label: 'দূরবর্তী গর্জন',
                icon: CloudLightning,
                color: '#E6C17A',
              },
            ].map((ch) => {
              const Icon = ch.icon;
              const val = Math.round(mix[ch.key] * 100);
              return (
                <label key={ch.key} className="block space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--mj-text)]">
                      <Icon className="w-3.5 h-3.5" style={{ color: ch.color }} />
                      <span>{ch.label}</span>
                    </span>
                    <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                      {formatNumberBn(val)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) =>
                      onChangeMix({ ...mix, [ch.key]: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-[var(--mj-secondary)] cursor-pointer h-1.5 rounded-full"
                  />
                </label>
              );
            })}
            <button
              type="button"
              onClick={() => monsoonAudio.playChime()}
              className="w-full inline-flex items-center justify-center gap-1.5 pt-2 text-[11px] text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] transition cursor-pointer"
            >
              <Bell className="w-3 h-3" />
              <span>মৃদু ঘণ্টাধ্বনি পরীক্ষা করুন</span>
            </button>
          </div>
        </section>

        {/* 2. Timestamp-anchored Zen Focus Timer */}
        <section className="space-y-3 pt-2 border-t border-[var(--mj-border)]/50">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">মনোযোগ ঘড়ি</h3>
            <div className="inline-flex gap-1 rounded-lg border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/50 p-0.5 text-[11px]">
              {TIMER_PRESETS.map((p) => (
                <button
                  key={p.minutes}
                  type="button"
                  onClick={() => handleSelectPreset(p.minutes)}
                  className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                    selectedMinutes === p.minutes
                      ? 'bg-[var(--mj-elevated)] text-[var(--mj-text)] font-medium'
                      : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--mj-border)]/65 bg-[var(--mj-bg)]/45 p-4">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={ringR}
                  fill="none"
                  stroke="var(--mj-border)"
                  strokeWidth="6"
                  opacity="0.4"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={ringR}
                  fill="none"
                  stroke="var(--mj-secondary)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                  style={{ transition: 'stroke-dashoffset 260ms linear' }}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-xl font-semibold tabular-nums">
                {formatTimerClockBn(remainingSeconds)}
              </div>
            </div>

            <div className="flex-1 space-y-2">
              <button
                type="button"
                onClick={handleToggleTimer}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{timerRunning ? 'বিরতি' : 'শুরু'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetTimer}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--mj-border)] text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>রিসেট</span>
              </button>
            </div>
          </div>
        </section>

        {/* 3. Calm 4-7-8 Breathing Pacer */}
        <section className="space-y-3 pt-2 border-t border-[var(--mj-border)]/50">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">৪-৭-৮ শ্বাস-ছন্দ</h3>
            <button
              type="button"
              onClick={() => {
                setBreathActive((v) => !v);
                if (!breathActive) setBreathElapsed(0);
              }}
              className="text-xs text-[var(--mj-secondary)] hover:underline cursor-pointer"
            >
              {breathActive ? 'থামান' : 'অনুশীলন করুন'}
            </button>
          </div>
          {breathActive ? (
            <div className="rounded-2xl border border-[var(--mj-secondary)]/35 bg-[var(--mj-secondary)]/8 p-4 flex items-center gap-4">
              <span
                aria-hidden="true"
                className="w-11 h-11 rounded-full bg-[var(--mj-secondary)]/35 border border-[var(--mj-secondary)]/60 shrink-0 transition-transform duration-700 ease-in-out"
                style={{
                  transform:
                    breath.phase === 'inhale'
                      ? 'scale(1.18)'
                      : breath.phase === 'hold'
                        ? 'scale(1.12)'
                        : 'scale(0.76)',
                }}
              />
              <div>
                <div className="text-sm font-medium">{breath.label}</div>
                <div className="text-xs text-[var(--mj-text-muted)] tabular-nums mt-0.5">
                  আর {formatTimerClockBn(breath.remaining).slice(3)} সেকেন্ড
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
              কাজের মাঝে চোখ জুড়িয়ে নিতে ৪ সেকেন্ড শ্বাস, ৭ সেকেন্ড বিরতি ও ৮ সেকেন্ড নিঃশ্বাসের শান্ত ছন্দ।
            </p>
          )}
        </section>

        {/* 4. Seasonal Sky Hue */}
        <section className="space-y-3 pt-2 border-t border-[var(--mj-border)]/50">
          <h3 className="text-xs font-semibold">মৌসুমি আকাশের আবহ</h3>
          <div className="grid grid-cols-2 gap-2">
            {SKY_SEASON_PRESETS.map((season) => {
              const active = skySeason === season.id;
              return (
                <button
                  key={season.id}
                  type="button"
                  onClick={() => onChangeSkySeason(season.id)}
                  className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                    active
                      ? 'border-[var(--mj-secondary)]/65 bg-[var(--mj-elevated)]'
                      : 'border-[var(--mj-border)]/65 bg-[var(--mj-bg)]/40 hover:bg-[var(--mj-elevated)]/60'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-medium">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: season.swatch }}
                    />
                    <span>{season.label}</span>
                  </div>
                  <div className="text-[10px] text-[var(--mj-text-muted)] mt-1 line-clamp-1">
                    {season.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Serendipitous Random Walk */}
        {onRandomWalk && (
          <section className="pt-2 border-t border-[var(--mj-border)]/50">
            <button
              type="button"
              onClick={() => {
                onRandomWalk();
                onClose();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 text-xs font-medium hover:border-[var(--mj-accent)]/55 hover:text-[var(--mj-accent)] transition cursor-pointer"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>
                {fileCount > 0 ? 'হঠাৎ ভ্রমণ — যেকোনো ফাইল দেখুন' : 'হঠাৎ ভ্রমণ (ফাইল যোগ করুন)'}
              </span>
            </button>
          </section>
        )}
      </aside>
    </div>
  );
};

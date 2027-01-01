import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FileItem } from '../types/cloud';
import { formatNumberBn } from '../utils/formatBn';

interface VideoPlayerStageProps {
  file: FileItem;
  src: string;
  onDownload: (file: FileItem) => Promise<void>;
  onRefreshUrl: () => Promise<string | null>;
  onPlayingChange?: (playing: boolean) => void;
  onToggleInspector?: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const RESUME_KEY_PREFIX = 'mj_vid_pos_v1:';
const CONTROLS_HIDE_DELAY_MS = 2600;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function readSavedPosition(fileId: string): number {
  try {
    const raw = localStorage.getItem(`${RESUME_KEY_PREFIX}${fileId}`);
    if (!raw) return 0;
    const val = Number(raw);
    return Number.isFinite(val) && val > 5 ? val : 0;
  } catch {
    return 0;
  }
}

function writeSavedPosition(fileId: string, time: number, duration: number): void {
  try {
    if (!Number.isFinite(duration) || duration < 30 || time < 5 || duration - time < 8) {
      localStorage.removeItem(`${RESUME_KEY_PREFIX}${fileId}`);
      return;
    }
    localStorage.setItem(`${RESUME_KEY_PREFIX}${fileId}`, String(Math.floor(time)));
  } catch {
    // ignore quota errors
  }
}

export const VideoPlayerStage: React.FC<VideoPlayerStageProps> = ({
  file,
  src,
  onDownload,
  onRefreshUrl,
  onPlayingChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const skipFlashTimerRef = useRef<number | null>(null);
  const refreshedOnceRef = useRef(false);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const lastSavedAtRef = useRef(0);
  const clickTimerRef = useRef<number | null>(null);

  const [activeSrc, setActiveSrc] = useState(src);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [resumedBanner, setResumedBanner] = useState<number | null>(null);
  const [skipFlash, setSkipFlash] = useState<{ dir: 'back' | 'fwd'; secs: number } | null>(null);
  const [playbackError, setPlaybackError] = useState<{ kind: 'codec' | 'network'; message: string } | null>(null);

  // Sync incoming src on file change
  useEffect(() => {
    setActiveSrc(src);
    setPlaying(false);
    setBuffering(true);
    setDuration(0);
    setCurrentTime(0);
    setBufferedEnd(0);
    setPlaybackError(null);
    setShowSpeedMenu(false);
    setShowControls(true);
    setResumedBanner(null);
    refreshedOnceRef.current = false;
    pendingResumeTimeRef.current = readSavedPosition(file.id) || null;
  }, [file.id, src]);

  useEffect(() => {
    setPipSupported(
      typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document &&
        Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled)
    );
  }, []);

  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (!playing || scrubbing || showSpeedMenu) {
      setShowControls(true);
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setShowControls(false);
    }, CONTROLS_HIDE_DELAY_MS);
  }, [playing, scrubbing, showSpeedMenu]);

  useEffect(() => {
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [scheduleHideControls]);

  const revealControls = useCallback(() => {
    setShowControls(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  const togglePlay = useCallback(async () => {
    const v = videoRef.current;
    if (!v || playbackError) return;
    revealControls();
    if (v.paused || v.ended) {
      try {
        await v.play();
      } catch {
        // autoplay or codec blocked
      }
    } else {
      v.pause();
    }
  }, [playbackError, revealControls]);

  const flashSkip = useCallback((dir: 'back' | 'fwd', secs = 10) => {
    setSkipFlash({ dir, secs });
    if (skipFlashTimerRef.current) window.clearTimeout(skipFlashTimerRef.current);
    skipFlashTimerRef.current = window.setTimeout(() => setSkipFlash(null), 650);
  }, []);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      const target = Math.max(0, Math.min(v.duration, v.currentTime + deltaSec));
      v.currentTime = target;
      setCurrentTime(target);
      flashSkip(deltaSec < 0 ? 'back' : 'fwd', Math.abs(deltaSec));
      revealControls();
    },
    [flashSkip, revealControls]
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) {
        v.volume = 0.8;
        setVolume(0.8);
      }
      setMuted(false);
    } else {
      v.muted = true;
      setMuted(true);
    }
    revealControls();
  }, [revealControls]);

  const handleVolumeChange = (next: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(1, next));
    v.volume = clamped;
    v.muted = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);
  };

  const handleRateChange = (nextRate: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = nextRate;
    setRate(nextRate);
    setShowSpeedMenu(false);
    revealControls();
  };

  const toggleLoop = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !loop;
    v.loop = next;
    setLoop(next);
    revealControls();
  };

  const togglePip = useCallback(async () => {
    const v = videoRef.current as (HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<unknown>;
    }) | null;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (v.requestPictureInPicture) {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore PiP denial
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // ignore fullscreen denial
    }
  }, []);

  // Video keyboard shortcuts (ignore when typing or Shift+arrow for prev/next file)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;

      const lower = e.key.toLowerCase();
      if (e.key === ' ' || lower === 'k') {
        e.preventDefault();
        e.stopPropagation();
        void togglePlay();
      } else if (e.key === 'ArrowLeft' || lower === 'j') {
        e.preventDefault();
        e.stopPropagation();
        seekBy(-10);
      } else if (e.key === 'ArrowRight' || lower === 'l') {
        e.preventDefault();
        e.stopPropagation();
        seekBy(10);
      } else if (lower === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (lower === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (lower === 'p' && pipSupported) {
        e.preventDefault();
        void togglePip();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleVolumeChange(volume + 0.1);
        revealControls();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleVolumeChange(volume - 0.1);
        revealControls();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pipSupported, revealControls, seekBy, toggleFullscreen, toggleMute, togglePip, togglePlay, volume]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (skipFlashTimerRef.current) window.clearTimeout(skipFlashTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    };
  }, []);

  const updateBuffered = () => {
    const v = videoRef.current;
    if (!v || v.buffered.length === 0) return;
    let maxEnd = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime + 1 && v.buffered.end(i) > maxEnd) {
        maxEnd = v.buffered.end(i);
      }
    }
    setBufferedEnd(maxEnd || v.buffered.end(v.buffered.length - 1));
  };

  const handleVideoError = async () => {
    const v = videoRef.current;
    const code = v?.error?.code;
    // Try refreshing signed stream URL once if network/fetch error occurred
    if (!refreshedOnceRef.current && (code === 2 || code === 4 || !code)) {
      refreshedOnceRef.current = true;
      const resumeAt = v?.currentTime || pendingResumeTimeRef.current || 0;
      try {
        const nextUrl = await onRefreshUrl();
        if (nextUrl && nextUrl !== activeSrc) {
          pendingResumeTimeRef.current = resumeAt > 1 ? resumeAt : null;
          setBuffering(true);
          setActiveSrc(nextUrl);
          return;
        }
      } catch {
        // fall through to user-facing error
      }
    }

    setBuffering(false);
    setPlaying(false);
    const ext = file.extension.toLowerCase();
    const likelyCodec = code === 3 || code === 4 || ['mkv', 'avi', 'flv', 'wmv', 'mov'].includes(ext);
    setPlaybackError({
      kind: likelyCodec ? 'codec' : 'network',
      message: likelyCodec
        ? `এই ব্রাউজারটি "${ext.toUpperCase()}" ভিডিও কোডেকটি সরাসরি চালাতে পারছে না। নিচের বোতামে মূল ফাইলটি নামিয়ে যেকোনো প্লেয়ারে (যেমন VLC) চালাতে পারবেন।`
        : 'ভিডিও স্ট্রিম লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন অথবা সরাসরি নামিয়ে নিন।',
    });
  };

  const seekToClientX = useCallback((clientX: number) => {
    const bar = timelineRef.current;
    const v = videoRef.current;
    if (!bar || !v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextTime = ratio * v.duration;
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  }, []);

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    setShowControls(true);
    seekToClientX(e.clientX);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const bar = timelineRef.current;
    if (bar) {
      const rect = bar.getBoundingClientRect();
      setHoverRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
    }
    if (scrubbing) {
      seekToClientX(e.clientX);
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubbing) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setScrubbing(false);
      scheduleHideControls();
    }
  };

  // Single tap toggles play (or shows controls on touch); double tap left/right seeks ±10s
  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, [data-controls]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);

    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      if (relX < 0.35) {
        seekBy(-10);
      } else if (relX > 0.65) {
        seekBy(10);
      } else {
        void toggleFullscreen();
      }
      return;
    }

    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      void togglePlay();
    }, 220);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const hoverTime = hoverRatio !== null && duration > 0 ? hoverRatio * duration : null;

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      onMouseLeave={() => playing && !showSpeedMenu && setShowControls(false)}
      className={`relative flex items-center justify-center bg-black overflow-hidden select-none shadow-2xl border border-white/12 ${
        isFullscreen
          ? 'w-screen h-screen rounded-none border-0'
          : 'w-full max-w-5xl rounded-2xl max-h-[72vh] aspect-video'
      }`}
    >
      <video
        ref={videoRef}
        src={activeSrc}
        poster={file.thumbDataUrl || undefined}
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
        className="w-full h-full object-contain bg-black"
        onLoadedMetadata={() => {
          const v = videoRef.current;
          if (!v) return;
          setDuration(v.duration || 0);
          v.playbackRate = rate;
          v.volume = volume;
          v.muted = muted;
          v.loop = loop;
          const saved = pendingResumeTimeRef.current;
          if (saved && v.duration > 30 && saved < v.duration - 8) {
            v.currentTime = saved;
            setCurrentTime(saved);
            setResumedBanner(saved);
          }
          pendingResumeTimeRef.current = null;
          setBuffering(false);
          updateBuffered();
        }}
        onDurationChange={() => {
          const v = videoRef.current;
          if (v && Number.isFinite(v.duration)) setDuration(v.duration);
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v || scrubbing) return;
          setCurrentTime(v.currentTime);
          updateBuffered();
          const now = Date.now();
          if (now - lastSavedAtRef.current > 4000) {
            lastSavedAtRef.current = now;
            writeSavedPosition(file.id, v.currentTime, v.duration);
          }
        }}
        onProgress={updateBuffered}
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
          setPlaybackError(null);
        }}
        onPause={() => {
          setPlaying(false);
          setShowControls(true);
          const v = videoRef.current;
          if (v) writeSavedPosition(file.id, v.currentTime, v.duration);
        }}
        onEnded={() => {
          setPlaying(false);
          setShowControls(true);
          writeSavedPosition(file.id, 0, 0);
        }}
        onWaiting={() => setBuffering(true)}
        onSeeking={() => setBuffering(true)}
        onSeeked={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
        onError={() => void handleVideoError()}
      />

      {/* Interactive gesture surface */}
      {!playbackError && (
        <div
          onClick={handleVideoSurfaceClick}
          className="absolute inset-0 z-10 cursor-pointer"
          aria-hidden="true"
        />
      )}

      {/* Subtle Resume toast */}
      {resumedBanner !== null && !playbackError && (
        <div
          data-controls
          className="absolute top-3 left-3 z-20 flex items-center gap-2 rounded-lg bg-[#0B1220]/85 border border-white/15 backdrop-blur-md px-3 py-1.5 text-xs text-slate-100 shadow-lg"
        >
          <span>{formatClock(resumedBanner)} থেকে চলছে</span>
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              if (v) {
                v.currentTime = 0;
                setCurrentTime(0);
              }
              writeSavedPosition(file.id, 0, 0);
              setResumedBanner(null);
            }}
            className="text-[#91A8FF] hover:underline font-medium cursor-pointer"
          >
            শুরু থেকে
          </button>
          <button
            type="button"
            onClick={() => setResumedBanner(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            ×
          </button>
        </div>
      )}

      {/* Double-tap ±10s skip indicator */}
      {skipFlash && (
        <div
          aria-live="polite"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 rounded-full bg-black/55 backdrop-blur-md px-4 py-3 text-white ${
            skipFlash.dir === 'back' ? 'left-10' : 'right-10'
          }`}
        >
          {skipFlash.dir === 'back' ? (
            <RotateCcw className="w-6 h-6" />
          ) : (
            <RotateCw className="w-6 h-6" />
          )}
          <span className="text-[11px] font-semibold tabular-nums">
            {skipFlash.dir === 'back' ? '-' : '+'}
            {formatNumberBn(skipFlash.secs)}s
          </span>
        </div>
      )}

      {/* Buffering spinner */}
      {buffering && !playbackError && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-full bg-black/55 backdrop-blur-md p-3.5 border border-white/10">
            <Loader2 className="w-7 h-7 text-[#91A8FF] animate-spin" />
          </div>
        </div>
      )}

      {/* Center Play trigger when paused */}
      {!playing && !buffering && !playbackError && (
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label="ভিডিও চালান"
          className="absolute z-20 w-16 h-16 rounded-full bg-[#0C1220]/70 hover:bg-[#91A8FF] text-white hover:text-[#0C1220] border border-white/25 backdrop-blur-md flex items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer shadow-2xl"
        >
          <Play className="w-7 h-7 translate-x-0.5 fill-current" />
        </button>
      )}

      {/* Playback error / Codec fallback */}
      {playbackError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080D18]/92 backdrop-blur-md p-6">
          <div className="max-w-md text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-[#EBC77C] mx-auto" />
            <p className="text-sm text-slate-200 leading-relaxed">{playbackError.message}</p>
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              {playbackError.kind === 'network' && (
                <button
                  type="button"
                  onClick={async () => {
                    setPlaybackError(null);
                    setBuffering(true);
                    refreshedOnceRef.current = false;
                    const nextUrl = await onRefreshUrl().catch(() => null);
                    if (nextUrl) setActiveSrc(nextUrl);
                    else videoRef.current?.load();
                  }}
                  className="px-4 py-2 rounded-lg border border-white/20 bg-white/10 hover:bg-white/18 text-xs font-medium text-white cursor-pointer"
                >
                  আবার চেষ্টা করুন
                </button>
              )}
              <button
                type="button"
                onClick={() => void onDownload(file)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#91A8FF] text-[#0C1220] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                মূল ফাইল নামিয়ে নিন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom cinema control bar */}
      {!playbackError && (
        <div
          data-controls
          className={`absolute inset-x-0 bottom-0 z-20 px-3 sm:px-4 pt-8 pb-2.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 ${
            showControls || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Timeline scrubber */}
          <div
            ref={timelineRef}
            onPointerDown={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerUp={handleTimelinePointerUp}
            onPointerLeave={() => setHoverRatio(null)}
            role="slider"
            aria-label="ভিডিও টাইমলাইন"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            className="group relative h-5 flex items-center cursor-pointer touch-none"
          >
            {hoverTime !== null && (
              <div
                style={{ left: `${Math.max(4, Math.min(96, (hoverRatio || 0) * 100))}%` }}
                className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded bg-[#0C1220]/95 border border-white/15 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-white shadow"
              >
                {formatClock(hoverTime)}
              </div>
            )}
            <div className="relative w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-white/22 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#91A8FF] to-[#62D6C5] rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute w-3.5 h-3.5 -ml-[7px] rounded-full bg-white shadow-md scale-0 group-hover:scale-100 transition-transform"
              style={{ left: `${progressPct}%` }}
            />
          </div>

          {/* Buttons row */}
          <div className="flex items-center justify-between gap-2 mt-1">
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => void togglePlay()}
                aria-label={playing ? 'বিরতি দিন' : 'চালান'}
                title={playing ? 'বিরতি (Space / K)' : 'চালান (Space / K)'}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
              >
                {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="১০ সেকেন্ড পেছনে"
                title="-১০ সেকেন্ড (← / J)"
                className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="১০ সেকেন্ড সামনে"
                title="+১০ সেকেন্ড (→ / L)"
                className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 group/vol">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'শব্দ চালু করুন' : 'নিঃশব্দ করুন'}
                  title="নিঃশব্দ (M)"
                  className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-300" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="ভলিউম"
                  className="hidden sm:block w-16 h-1 accent-[#91A8FF] cursor-pointer"
                />
              </div>

              <span className="ml-1 text-[11px] font-mono tabular-nums text-slate-200 whitespace-nowrap">
                {formatClock(currentTime)}
                <span className="mx-1 text-slate-500">/</span>
                <span className="text-slate-400">{formatClock(duration)}</span>
              </span>
            </div>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {/* Speed selector */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSpeedMenu((v) => !v)}
                  aria-label="গতি বদলান"
                  className="px-2 py-1 rounded-lg hover:bg-white/15 text-[11px] font-mono tabular-nums text-slate-200 cursor-pointer"
                >
                  {rate}×
                </button>
                {showSpeedMenu && (
                  <div className="absolute right-0 bottom-full mb-2 w-20 rounded-xl border border-white/15 bg-[#0C1220]/95 backdrop-blur-md p-1 shadow-2xl">
                    {SPEED_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleRateChange(opt)}
                        className={`w-full px-2 py-1 rounded-md text-left text-[11px] font-mono tabular-nums cursor-pointer ${
                          rate === opt
                            ? 'bg-[#91A8FF] text-[#0C1220] font-semibold'
                            : 'text-slate-200 hover:bg-white/12'
                        }`}
                      >
                        {opt}×
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleLoop}
                aria-label="পুনরাবৃত্তি চালু বা বন্ধ"
                title="লুপ"
                className={`p-1.5 rounded-lg cursor-pointer transition ${
                  loop ? 'bg-[#62D6C5]/22 text-[#62D6C5]' : 'hover:bg-white/15 text-slate-200'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>

              {pipSupported && (
                <button
                  type="button"
                  onClick={() => void togglePip()}
                  aria-label="পিকচার-ইন-পিকচার"
                  title="PiP (P)"
                  className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'ফুলস্ক্রিন বন্ধ করুন' : 'ফুলস্ক্রিন'}
                title="ফুলস্ক্রিন (F)"
                className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

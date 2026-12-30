import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UploadTask } from '../types/cloud';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { computeBandwidthSnapshot, formatSpeedBn } from '../utils/spatialHelpers';
import { RaindropUploadStage } from './RaindropUploadStage';

interface UploadQueueDrawerProps {
  tasks: UploadTask[];
  minimized: boolean;
  onToggleMinimize: () => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onClearFinished: () => void;
  onClose: () => void;
}

export const UploadQueueDrawer: React.FC<UploadQueueDrawerProps> = ({
  tasks,
  minimized,
  onToggleMinimize,
  onCancel,
  onRetry,
  onClearFinished,
  onClose,
}) => {
  const prevSampleRef = useRef<{ bytes: number; ts: number } | null>(null);
  const [speedHistory, setSpeedHistory] = useState<number[]>([]);
  const [liveSpeed, setLiveSpeed] = useState(0);
  const [liveEta, setLiveEta] = useState<number | null>(null);

  const activeCount = tasks.filter((t) => t.status === 'uploading' || t.status === 'queued').length;
  const doneCount = tasks.filter((t) => t.status === 'completed').length;
  const errorCount = tasks.filter((t) => t.status === 'error').length;

  useEffect(() => {
    if (activeCount === 0) {
      prevSampleRef.current = null;
      setLiveSpeed(0);
      setLiveEta(null);
      return;
    }
    const now = Date.now();
    const snap = computeBandwidthSnapshot(tasks, prevSampleRef.current, now);
    if (snap.bytesPerSec > 0) {
      setLiveSpeed(snap.bytesPerSec);
      setLiveEta(snap.etaSeconds);
      setSpeedHistory((prev) => [...prev.slice(-15), snap.bytesPerSec]);
    }
    if (!prevSampleRef.current || now - prevSampleRef.current.ts >= 250) {
      prevSampleRef.current = { bytes: snap.bytesTransferred, ts: now };
    }
  }, [tasks, activeCount]);

  if (tasks.length === 0) return null;

  const maxSpeed = Math.max(1, ...speedHistory);
  const sparkPoints =
    speedHistory.length > 1
      ? speedHistory
          .map((val, idx) => {
            const x = (idx / Math.max(1, speedHistory.length - 1)) * 100;
            const y = 26 - (val / maxSpeed) * 22;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <aside
      aria-label="আপলোডের তালিকা"
      className="fixed bottom-24 md:bottom-5 right-3 md:right-6 z-40 w-[calc(100vw-1.5rem)] max-w-sm rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/94 backdrop-blur-xl shadow-[0_24px_60px_-18px_rgba(0,0,0,0.65)] overflow-hidden mj-slide-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--mj-border)] bg-[var(--mj-panel)]/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <Upload
            className={`w-4 h-4 text-[var(--mj-primary)] shrink-0 ${
              activeCount > 0 ? 'mj-icon-bob' : ''
            }`}
          />
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">
              {activeCount > 0
                ? `${formatNumberBn(activeCount)} টি ফাইল আপলোড হচ্ছে`
                : errorCount > 0
                ? `${formatNumberBn(errorCount)} টি ফাইল ব্যর্থ হয়েছে`
                : `${formatNumberBn(doneCount)} টি ফাইল সম্পন্ন`}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {doneCount > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              aria-label="সম্পন্ন তালিকা মুছুন"
              className="p-1.5 rounded-md text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-surface)] cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label={minimized ? 'বড় করুন' : 'ছোট করুন'}
            className="p-1.5 rounded-md text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-surface)] cursor-pointer transition"
          >
            {minimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {activeCount === 0 && (
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="p-1.5 rounded-md text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-surface)] cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Signature moment: thumbnail raindrops falling into rising-water ঝাঁপি */}
      {!minimized && activeCount > 0 && <RaindropUploadStage tasks={tasks} />}

      {/* Real-time bandwidth & velocity visualizer (only shown when uploading) */}
      {!minimized && activeCount > 0 && (
        <div className="px-4 py-2.5 border-b border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/55 flex items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs tabular-nums min-w-0">
            <div className="inline-flex items-center gap-1.5 font-medium text-[var(--mj-secondary)]">
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>{formatSpeedBn(liveSpeed)}</span>
            </div>
            <div className="text-[10px] text-[var(--mj-text-muted)]">
              {liveEta !== null ? `আনুমানিক বাকি ${formatNumberBn(liveEta)} সেকেন্ড` : 'গতি পরিমাপ হচ্ছে…'}
            </div>
          </div>
          <svg
            viewBox="0 0 100 30"
            className="w-28 h-8 shrink-0 overflow-visible"
            aria-hidden="true"
          >
            {sparkPoints ? (
              <polyline
                fill="none"
                stroke="var(--mj-secondary)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            ) : (
              <line
                x1="0"
                y1="24"
                x2="100"
                y2="24"
                stroke="var(--mj-border)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            )}
          </svg>
        </div>
      )}

      {/* Queue list */}
      {!minimized && (
        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--mj-border)]/70">
          {tasks.map((task, idx) => (
            <div
              key={task.id}
              className="px-4 py-3 space-y-2 mj-stagger-item"
              style={{ '--mj-delay': `${Math.min(200, idx * 40)}ms` } as React.CSSProperties}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate" title={task.resolvedName}>
                    {task.resolvedName}
                  </div>
                  <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                    {formatBytesBn(task.bytesTransferred)} / {formatBytesBn(task.totalBytes)}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {task.status === 'uploading' && `${formatNumberBn(task.progress)}%`}
                    {task.status === 'queued' && 'অপেক্ষমাণ'}
                    {task.status === 'completed' && 'সম্পন্ন'}
                    {task.status === 'cancelled' && 'বাতিল'}
                    {task.status === 'error' && 'ব্যর্থ'}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {task.status === 'completed' && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--mj-secondary)] mj-check-pop" />
                  )}
                  {(task.status === 'uploading' || task.status === 'queued') && (
                    <button
                      type="button"
                      onClick={() => onCancel(task.id)}
                      aria-label={`${task.resolvedName} আপলোড বাতিল করুন`}
                      className="p-1 rounded hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(task.status === 'error' || task.status === 'cancelled') && (
                    <button
                      type="button"
                      onClick={() => onRetry(task.id)}
                      aria-label={`${task.resolvedName} আবার চেষ্টা করুন`}
                      className="p-1 rounded hover:bg-[var(--mj-elevated)] text-[var(--mj-primary)] cursor-pointer transition hover:-rotate-45"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {(task.status === 'uploading' || task.status === 'queued') && (
                <div className="h-1.5 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--mj-primary)] to-[var(--mj-secondary)] mj-progress-shimmer transition-all duration-150"
                    style={{ width: `${Math.max(4, task.progress)}%` }}
                  />
                </div>
              )}

              {task.status === 'error' && task.errorMessage && (
                <div className="flex items-start gap-1.5 text-xs text-[var(--mj-danger)] leading-relaxed">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{task.errorMessage}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};

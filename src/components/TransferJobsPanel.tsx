import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { FileItem, ToastNotice } from '../types/cloud';
import {
  cancelTransferJobApi,
  createTransferJobApi,
  fetchTransferJobs,
  pauseTransferJobApi,
  stepTransferJobApi,
  type StorageAccountItem,
  type TransferJobItem,
} from '../services/vaultApi';
import { formatBytesBn } from '../utils/formatBn';

interface TransferJobsPanelProps {
  token: string;
  accounts: StorageAccountItem[];
  files: FileItem[];
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
  onVaultChanged?: () => void;
}

const KIND_LABELS: Record<TransferJobItem['kind'], string> = {
  copy: 'কপি',
  move: 'সরানো (Move)',
  backup: 'ব্যাকআপ কপি',
};

const STATUS_LABELS: Record<TransferJobItem['status'], string> = {
  pending: 'অপেক্ষমাণ',
  running: 'চলমান',
  paused: 'বিরত',
  completed: 'সম্পন্ন ও যাচাইকৃত',
  failed: 'ব্যর্থ',
  cancelled: 'বাতিল',
};

export const TransferJobsPanel: React.FC<TransferJobsPanelProps> = ({
  token,
  accounts,
  files,
  onNotify,
  onError,
  onVaultChanged,
}) => {
  const [jobs, setJobs] = useState<TransferJobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fileId, setFileId] = useState('');
  const [targetStorageId, setTargetStorageId] = useState('');
  const [kind, setKind] = useState<'copy' | 'move' | 'backup'>('copy');
  const [creating, setCreating] = useState(false);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const pauseRequestedRef = useRef<Set<string>>(new Set());

  const activeFiles = files.filter((f) => !f.trashed);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const fileMap = new Map(files.map((f) => [f.id, f]));

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchTransferJobs(token);
      setJobs(list);
    } catch (err) {
      onError(err, 'ট্রান্সফার কাজের তালিকা লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const driveJobLoop = useCallback(
    async (jobId: string) => {
      pauseRequestedRef.current.delete(jobId);
      setRunningJobId(jobId);
      try {
        while (!pauseRequestedRef.current.has(jobId)) {
          const res = await stepTransferJobApi(token, jobId);
          setJobs((prev) => prev.map((j) => (j.id === res.job.id ? res.job : j)));
          if (res.done) {
            onNotify(
              res.warning
                ? res.warning
                : 'ফাইলটি খণ্ডে খণ্ডে স্থানান্তর ও সাইজ যাচাই করে সম্পন্ন হয়েছে।',
              res.warning ? 'warning' : 'success'
            );
            onVaultChanged?.();
            break;
          }
          if (res.job.status === 'paused' || res.job.status === 'failed' || res.job.status === 'cancelled') {
            break;
          }
        }
      } catch (err) {
        onError(err, 'ট্রান্সফার ধাপ চালাতে সমস্যা হয়েছে।');
        await loadJobs();
      } finally {
        setRunningJobId((prev) => (prev === jobId ? null : prev));
      }
    },
    [token, onNotify, onError, onVaultChanged, loadJobs]
  );

  const handleCreateAndStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileId || !targetStorageId) {
      onNotify('একটি ফাইল এবং গন্তব্য অ্যাকাউন্ট নির্বাচন করুন।', 'warning');
      return;
    }
    setCreating(true);
    try {
      const job = await createTransferJobApi(token, { kind, fileId, targetStorageId });
      setJobs((prev) => [job, ...prev]);
      onNotify('ট্রান্সফার কাজ শুরু হয়েছে (প্রতি রিকোয়েস্টে একটি খণ্ড)।', 'info');
      void driveJobLoop(job.id);
    } catch (err) {
      onError(err, 'ট্রান্সফার কাজ তৈরি করা যায়নি।');
    } finally {
      setCreating(false);
    }
  };

  const handlePause = async (jobId: string) => {
    pauseRequestedRef.current.add(jobId);
    try {
      const updated = await pauseTransferJobApi(token, jobId);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (err) {
      onError(err, 'বিরত করা যায়নি।');
    }
  };

  const handleCancel = async (jobId: string) => {
    pauseRequestedRef.current.add(jobId);
    try {
      const updated = await cancelTransferJobApi(token, jobId);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      onNotify('ট্রান্সফার কাজ বাতিল করা হয়েছে। মূল ফাইল নিরাপদ আছে।', 'info');
    } catch (err) {
      onError(err, 'বাতিল করা যায়নি।');
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="mj-font-display text-lg flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-[var(--mj-secondary)]" />
            <span>অ্যাকাউন্টের মধ্যে ফাইল কপি ও সরানো (Move / Copy)</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            প্রতি রিকোয়েস্টে একটি খণ্ড করে চলে। <strong>সরানোর (Move)</strong> ক্ষেত্রে কপির সাইজ হুবহু মিললেই কেবল মূল ফাইল মোছা হয়।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadJobs()}
          disabled={loading}
          aria-label="ট্রান্সফার তালিকা রিফ্রেশ করুন"
          className="min-h-[36px] p-2 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Create Transfer Form */}
      <form
        onSubmit={(e) => void handleCreateAndStart(e)}
        className="rounded-xl border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/50 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs items-end"
      >
        <label className="space-y-1">
          <span className="font-medium text-[var(--mj-text-muted)]">ফাইল নির্বাচন করুন</span>
          <select
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
            required
            className="w-full min-h-[38px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2.5"
          >
            <option value="">ফাইল বাছুন...</option>
            {activeFiles.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({formatBytesBn(f.size)})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-[var(--mj-text-muted)]">কাজের ধরন</span>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as 'copy' | 'move' | 'backup')}
            className="w-full min-h-[38px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2.5"
          >
            <option value="copy">কপি (উৎস অক্ষত থাকবে)</option>
            <option value="move">সরান (সাইজ মিললে উৎস মুছবে)</option>
            <option value="backup">ব্যাকআপ কপি</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-medium text-[var(--mj-text-muted)]">গন্তব্য অ্যাকাউন্ট</span>
          <select
            value={targetStorageId}
            onChange={(e) => setTargetStorageId(e.target.value)}
            required
            className="w-full min-h-[38px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2.5"
          >
            <option value="">গন্তব্য বাছুন...</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id} disabled={!a.enabled}>
                {a.name} {!a.enabled ? '(বিরত)' : ''}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          disabled={creating || accounts.length < 2 || activeFiles.length === 0}
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-[var(--mj-secondary)] text-[#0B1026] font-semibold cursor-pointer disabled:opacity-45"
        >
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>শুরু করুন</span>
        </button>
      </form>

      {/* Jobs list */}
      {jobs.length === 0 ? (
        <p className="text-xs text-[var(--mj-text-muted)] text-center py-4">
          এখনো কোনো ট্রান্সফার কাজ তৈরি হয়নি।
        </p>
      ) : (
        <div className="space-y-2.5">
          {jobs.map((job) => {
            const pct =
              job.totalSize > 0
                ? Math.min(100, Math.round((job.transferredBytes / job.totalSize) * 100))
                : job.status === 'completed'
                  ? 100
                  : 0;
            const fName = fileMap.get(job.fileId)?.name || job.fileId;
            const srcName = accountMap.get(job.sourceStorageId)?.name || job.sourceStorageId;
            const dstName = accountMap.get(job.targetStorageId)?.name || job.targetStorageId;
            const isActive = runningJobId === job.id;

            return (
              <div
                key={job.id}
                className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/45 p-3.5 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{fName}</div>
                    <div className="text-[11px] text-[var(--mj-text-muted)]">
                      {KIND_LABELS[job.kind]} · {srcName} → {dstName}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium shrink-0">
                    {job.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[#5FC9BC]" />}
                    {job.status === 'failed' && <XCircle className="w-3.5 h-3.5 text-[#F0803C]" />}
                    {job.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--mj-primary)]" />}
                    <span>{STATUS_LABELS[job.status]}</span>
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-[var(--mj-surface)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--mj-secondary)] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                  <span>
                    {formatBytesBn(job.transferredBytes)} / {formatBytesBn(job.totalSize)} ({pct}%)
                  </span>
                  <div className="flex items-center gap-2">
                    {job.status === 'completed' && (
                      <span className="inline-flex items-center gap-1 text-[#5FC9BC]">
                        <ShieldCheck className="w-3.5 h-3.5" /> সাইজ যাচাইকৃত
                      </span>
                    )}
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => void handlePause(job.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--mj-border)] hover:border-[var(--mj-accent)] cursor-pointer"
                      >
                        <Pause className="w-3 h-3" /> বিরত
                      </button>
                    )}
                    {!isActive && (job.status === 'pending' || job.status === 'paused' || job.status === 'failed') && (
                      <button
                        type="button"
                        onClick={() => void driveJobLoop(job.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--mj-secondary)]/50 text-[var(--mj-secondary)] cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> {job.status === 'failed' ? 'আবার চেষ্টা' : 'চালিয়ে যান'}
                      </button>
                    )}
                    {job.status !== 'completed' && job.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(job.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#F0803C]/40 text-[#F0803C] cursor-pointer"
                      >
                        বাতিল
                      </button>
                    )}
                  </div>
                </div>

                {job.errorMessage && (
                  <p className="text-[11px] text-[#F0803C] break-words">{job.errorMessage}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

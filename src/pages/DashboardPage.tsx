import React, { useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock,
  Database,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Network,
  Sparkles,
  StickyNote,
  Upload,
} from 'lucide-react';
import type { ActivityLog, FileCategory, FileItem, Folder, NavSection, QuickNote, StorageStats } from '../types/cloud';
import {
  ACTIVITY_LABELS_BN,
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatNumberBn,
  formatPercentBn,
  formatRelativeTimeBn,
  NOTE_ACCENTS,
} from '../utils/formatBn';
import { getBengaliGreeting, getBengaliSkyMood, getStaggerDelayMs } from '../utils/motionHelpers';
import { computeVaultInsights } from '../utils/previewHelpers';
import { computeUploadTimeline, computeVaultHealthScore } from '../utils/storageHubHelpers';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { AnimatedText } from '../components/AnimatedText';
import { LivelyStarButton } from '../components/LivelyStarButton';

interface DashboardPageProps {
  files: FileItem[];
  folders: Folder[];
  notes: QuickNote[];
  activities: ActivityLog[];
  stats: StorageStats;
  ownerDisplayName: string;
  onUploadFiles: (fileList: FileList | File[], targetFolderId?: string) => void;
  onTriggerFilePicker: () => void;
  onNewFolder: () => void;
  onNewTextFile: () => void;
  onCreateStarterFolders: () => Promise<void>;
  onNavigate: (section: NavSection, folderId?: string, category?: FileCategory) => void;
  onPreviewFile: (file: FileItem) => void;
  onToggleStar: (file: FileItem) => Promise<void>;
}

const CATEGORIES: FileCategory[] = ['image', 'video', 'document', 'audio', 'archive', 'other'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  files,
  folders,
  notes,
  activities,
  stats,
  ownerDisplayName,
  onUploadFiles,
  onTriggerFilePicker,
  onNewFolder,
  onNewTextFile,
  onCreateStarterFolders,
  onNavigate,
  onPreviewFile,
  onToggleStar,
}) => {
  const [dragging, setDragging] = useState(false);
  const [dropRippleKey, setDropRippleKey] = useState(0);
  const [hoveredCat, setHoveredCat] = useState<FileCategory | null>(null);
  const [creatingStarter, setCreatingStarter] = useState(false);

  const greeting = useMemo(() => getBengaliGreeting(), []);
  const skyMood = useMemo(() => getBengaliSkyMood(), []);

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const insights = useMemo(() => computeVaultInsights(files), [files]);
  const health = useMemo(() => computeVaultHealthScore(files, folders, stats), [files, folders, stats]);
  const sparkline7 = useMemo(() => computeUploadTimeline(files, 7), [files]);

  const recentFiles = activeFiles.slice(0, 6);
  const recentImages = activeFiles
    .filter((f) => f.category === 'image' && f.extension.toLowerCase() !== 'svg' && isSafeDownloadUrl(f.downloadUrl))
    .slice(0, 4);
  const favFiles = activeFiles.filter((f) => f.starred).slice(0, 4);
  const recentFolders = folders.filter((f) => !f.trashed).slice(0, 4);
  const recentNotes = [...notes]
    .sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt.getTime() - a.updatedAt.getTime()))
    .slice(0, 3);
  const recentActivities = activities.slice(0, 5);

  const last7Uploads = useMemo(() => sparkline7.reduce((sum, p) => sum + p.count, 0), [sparkline7]);

  const outerR = 54;
  const innerR = 41;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;
  const outerPct = Math.min(100, Math.max(stats.usedBytes > 0 ? 3 : 0, stats.usagePercent));
  const outerOffset = outerC * (1 - outerPct / 100);
  const innerOffset = innerC * (1 - health.score / 100);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    setDropRippleKey((k) => k + 1);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, '');
    }
  };

  const handleStarterClick = async () => {
    setCreatingStarter(true);
    try {
      await onCreateStarterFolders();
    } finally {
      setCreatingStarter(false);
    }
  };

  return (
    <div className="space-y-7 mj-page-enter">
      {/* Command Center Hero Banner */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`relative overflow-hidden rounded-2xl border p-6 sm:p-8 transition-all duration-200 mj-canvas-texture ${
          dragging
            ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/12 scale-[1.005] shadow-xl'
            : 'border-[var(--mj-border)] bg-[var(--mj-surface)]/95'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-25"
          style={{ background: 'radial-gradient(circle, #91A8FF 0%, #62D6C5 55%, transparent 75%)' }}
        />
        {dropRippleKey > 0 && (
          <span
            key={dropRippleKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-[var(--mj-primary)] mj-dropzone-ripple"
          />
        )}

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[var(--mj-secondary)] flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-[var(--mj-secondary)]" />
                <AnimatedText mode="glow" text={skyMood} />
              </div>
              <h1 className="mj-font-display text-3xl sm:text-4xl leading-tight text-balance">
                <AnimatedText
                  mode="ink"
                  text={`${greeting}${ownerDisplayName ? `, ${ownerDisplayName}` : ''}!`}
                  staggerMs={75}
                />
              </h1>
              <div className="text-sm sm:text-base text-[var(--mj-text-muted)] min-h-[1.6rem]">
                <AnimatedText
                  mode="rotate"
                  phrases={[
                    dragging
                      ? 'এখনই ফাইল ছেড়ে দিন — সাথে সাথে আপলোড শুরু হবে।'
                      : 'আপনার ব্যক্তিগত ক্লাউড কমান্ড সেন্টার প্রস্তুত আছে।',
                    'ট্রি-ম্যাপ, হিটম্যাপ ও মাল্টি-ক্লাউড টপোলজি মানচিত্র চালু হয়েছে।',
                    'সিকিউরিটি পিন সুরক্ষায় নিরাপদ আপনার প্রতিটি ফাইল ও নোট।',
                    'যেকোনো ফাইল এখানে টেনে এনে ছেড়ে দিলেই সরাসরি ভল্টে যাবে।',
                  ]}
                  pauseMs={3600}
                />
              </div>
            </div>

            {activeFiles.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap text-xs text-[var(--mj-text-muted)] tabular-nums">
                <span>প্রিয়: {formatNumberBn(insights.starredCount)}</span>
                <span aria-hidden="true">·</span>
                <span>ট্যাগযুক্ত: {formatNumberBn(insights.taggedCount)}</span>
                <span aria-hidden="true">·</span>
                <span>খোপছাড়া: {formatNumberBn(insights.uncategorizedCount)}</span>
                {insights.largestFile && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onPreviewFile(insights.largestFile!)}
                      className="text-[var(--mj-primary)] hover:underline cursor-pointer truncate max-w-[230px]"
                    >
                      বড় ফাইল: {insights.largestFile.name} ({formatBytesBn(insights.largestFile.size)})
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onTriggerFilePicker}
                className="mj-btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>ফাইল যোগ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('storage')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm font-medium hover:border-[var(--mj-secondary)] transition cursor-pointer whitespace-nowrap"
              >
                <BarChart3 className="w-4 h-4 shrink-0 text-[var(--mj-secondary)]" />
                <span>ভিজ্যুয়াল বিশ্লেষণ</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('storage-pools')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm font-medium hover:border-[var(--mj-accent)] transition cursor-pointer whitespace-nowrap"
              >
                <Network className="w-4 h-4 shrink-0 text-[var(--mj-accent)]" />
                <span>ক্লাউড টপোলজি</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[var(--mj-border)]/80 bg-[var(--mj-bg)]/70 p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-5">
            <div className="relative w-32 h-32 shrink-0">
              <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle cx="66" cy="66" r={outerR} fill="none" stroke="var(--mj-surface)" strokeWidth="9" />
                <circle
                  cx="66"
                  cy="66"
                  r={outerR}
                  fill="none"
                  stroke="#91A8FF"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={outerC}
                  strokeDashoffset={outerOffset}
                  className="transition-all duration-700 ease-out"
                />
                <circle cx="66" cy="66" r={innerR} fill="none" stroke="var(--mj-surface)" strokeWidth="7" />
                <circle
                  cx="66"
                  cy="66"
                  r={innerR}
                  fill="none"
                  stroke="#62D6C5"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={innerC}
                  strokeDashoffset={innerOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold tabular-nums leading-none text-[var(--mj-secondary)]">
                  {formatNumberBn(health.score)}
                </span>
                <span className="text-[10px] text-[var(--mj-text-muted)] mt-1">স্বাস্থ্য</span>
              </div>
            </div>

            <div className="flex-1 min-w-0 w-full space-y-3">
              <div className="space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--mj-text-muted)]">
                    <span className="w-2 h-2 rounded-full bg-[#91A8FF]" />
                    <span>ব্যবহৃত জায়গা</span>
                  </span>
                  <span className="font-semibold text-[var(--mj-primary)]">
                    {formatPercentBn(stats.usagePercent)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--mj-text-muted)]">
                    <span className="w-2 h-2 rounded-full bg-[#62D6C5]" />
                    <span>ভল্ট স্বাস্থ্য</span>
                  </span>
                  <span className="font-semibold text-[var(--mj-secondary)]">{health.gradeBn}</span>
                </div>
              </div>

              <div className="pt-1 border-t border-[var(--mj-border)]/60">
                <div className="flex items-center justify-between text-[10px] text-[var(--mj-text-muted)] mb-1 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Activity className="w-3 h-3 text-[var(--mj-primary)]" />
                    <span>গত ৭ দিন</span>
                  </span>
                  <span>{formatNumberBn(last7Uploads)} আপলোড</span>
                </div>
                <div className="h-12 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={sparkline7} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
                      <defs>
                        <linearGradient id="mjDashSpark" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#62D6C5" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#62D6C5" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Tooltip
                        formatter={(value) => [`${formatNumberBn(Number(value || 0))} টি`, 'আপলোড']}
                        contentStyle={{
                          backgroundColor: 'var(--mj-elevated)',
                          borderColor: 'var(--mj-border)',
                          borderRadius: '8px',
                          color: 'var(--mj-text)',
                          fontSize: '11px',
                          padding: '4px 8px',
                        }}
                      />
                      <Area type="monotone" dataKey="count" stroke="#62D6C5" strokeWidth={2} fill="url(#mjDashSpark)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Tactile Studio Quick-Action Tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onTriggerFilePicker}
          className="group mj-card-lively text-left rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-primary)]/70 p-4 space-y-2.5 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[#91A8FF]/15 border border-[#91A8FF]/30 flex items-center justify-center text-[#91A8FF] transition-transform group-hover:scale-110">
            <Upload className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">দ্রুত ফাইল আপলোড</div>
            <div className="text-xs text-[var(--mj-text-muted)]">ছবি, ভিডিও, PDF বা ZIP</div>
          </div>
        </button>

        <button
          type="button"
          disabled={creatingStarter}
          onClick={() => void handleStarterClick()}
          className="group mj-card-lively text-left rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-secondary)]/70 p-4 space-y-2.5 cursor-pointer disabled:opacity-60"
        >
          <div className="w-9 h-9 rounded-lg bg-[#62D6C5]/15 border border-[#62D6C5]/30 flex items-center justify-center text-[#62D6C5] transition-transform group-hover:scale-110">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">{creatingStarter ? 'সাজানো হচ্ছে…' : 'নমুনা খোপ সাজান'}</div>
            <div className="text-xs text-[var(--mj-text-muted)]">এক ক্লিকে স্মার্ট কাঠামো</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onNewTextFile}
          className="group mj-card-lively text-left rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-accent)]/70 p-4 space-y-2.5 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[#EBC77C]/15 border border-[#EBC77C]/30 flex items-center justify-center text-[#EBC77C] transition-transform group-hover:scale-110">
            <FilePlus2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">নতুন টেক্সট / নোট</div>
            <div className="text-xs text-[var(--mj-text-muted)]">সরাসরি ক্লাউডে লিখুন</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('storage-pools')}
          className="group mj-card-lively text-left rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[#C084FC]/70 p-4 space-y-2.5 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[#C084FC]/15 border border-[#C084FC]/30 flex items-center justify-center text-[#C084FC] transition-transform group-hover:scale-110">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">স্টোরেজ পুল যুক্ত করুন</div>
            <div className="text-xs text-[var(--mj-text-muted)]">B2, Drive, MEGA ও R2</div>
          </div>
        </button>
      </section>

      {/* 4 Animated KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1"
          style={{ '--mj-delay': `${getStaggerDelayMs(1)}ms` } as React.CSSProperties}
        >
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
            <span>মোট ফাইল</span>
            <FolderOpen className="w-3.5 h-3.5 text-[var(--mj-primary)] opacity-75" />
          </div>
          <div className="text-2xl font-semibold tabular-nums">
            <AnimatedCounter value={stats.totalFiles} format={formatNumberBn} />
          </div>
        </div>

        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1"
          style={{ '--mj-delay': `${getStaggerDelayMs(2)}ms` } as React.CSSProperties}
        >
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
            <span>ব্যবহৃত জায়গা</span>
            <HardDrive className="w-3.5 h-3.5 text-[var(--mj-primary)] opacity-75" />
          </div>
          <div className="text-2xl font-semibold tabular-nums text-[var(--mj-primary)]">
            <AnimatedCounter value={stats.usedBytes} format={formatBytesBn} />
          </div>
        </div>

        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1"
          style={{ '--mj-delay': `${getStaggerDelayMs(3)}ms` } as React.CSSProperties}
        >
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
            <span>খালি জায়গা</span>
            <Sparkles className="w-3.5 h-3.5 text-[var(--mj-secondary)] opacity-75" />
          </div>
          <div className="text-2xl font-semibold tabular-nums text-[var(--mj-secondary)]">
            <AnimatedCounter value={stats.availableBytes} format={formatBytesBn} />
          </div>
        </div>

        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1"
          style={{ '--mj-delay': `${getStaggerDelayMs(4)}ms` } as React.CSSProperties}
        >
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
            <span>মোট খোপ</span>
            <FolderPlus className="w-3.5 h-3.5 text-[var(--mj-accent)] opacity-80" />
          </div>
          <div className="text-2xl font-semibold tabular-nums">
            <AnimatedCounter value={stats.totalFolders} format={formatNumberBn} />
          </div>
        </div>
      </div>

      {/* Main content + side analytics column */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-8">
          {recentImages.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="mj-font-display text-lg">সাম্প্রতিক ছবির গ্যালারি</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('files', '', 'image')}
                  className="group inline-flex items-center gap-1 text-xs text-[var(--mj-primary)] hover:underline cursor-pointer whitespace-nowrap"
                >
                  <span>সব ছবি দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {recentImages.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onPreviewFile(img)}
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 45, 220)}ms` } as React.CSSProperties}
                    className="group mj-stagger-item relative aspect-[4/3] rounded-xl overflow-hidden border border-[var(--mj-border)] bg-[var(--mj-surface)] cursor-pointer"
                  >
                    <img
                      src={img.downloadUrl}
                      alt={img.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/75 via-black/30 to-transparent text-left">
                      <div className="text-[11px] font-medium text-white truncate">{img.name}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="mj-font-display text-lg">সম্প্রতি যোগ করা</h2>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="group inline-flex items-center gap-1 text-xs text-[var(--mj-primary)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>সব ফাইল দেখুন</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </div>

            {recentFiles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)]/85 p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--mj-primary)]/12 border border-[var(--mj-primary)]/25 flex items-center justify-center text-[var(--mj-primary)] mx-auto">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="text-sm font-medium">আপনার মেঘঝাঁপি এখনও খালি রয়েছে</p>
                  <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
                    প্রথম ফাইল যোগ করে শুরু করুন, অথবা বিশ্লেষণ পাতায় গিয়ে ডেমো প্রিভিউ চালু করে ট্রি-ম্যাপ, হিটম্যাপ ও রেডার চার্ট ঘুরে দেখুন।
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={onTriggerFilePicker}
                    className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>প্রথম ফাইল যোগ করুন</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('storage')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-medium hover:border-[var(--mj-secondary)] transition cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                    <span>চার্ট ও ট্রি-ম্যাপ দেখুন</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 divide-y divide-[var(--mj-border)]/70 overflow-hidden">
                {recentFiles.map((file, idx) => (
                  <div
                    key={file.id}
                    className="mj-stagger-item flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--mj-elevated)]/70 transition-colors"
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 40, 240)}ms` } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewFile(file)}
                      className="group flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="transition-transform duration-200 group-hover:scale-110">
                        <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate group-hover:text-[var(--mj-primary)] transition-colors">
                          {file.name}
                        </div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {CATEGORY_LABELS_BN[file.category]}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatBytesBn(file.size)}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatRelativeTimeBn(file.createdAt)}
                        </div>
                      </div>
                    </button>
                    <LivelyStarButton
                      starred={file.starred}
                      label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                      onToggle={() => onToggleStar(file)}
                      className="p-2 rounded-lg hover:bg-[var(--mj-surface)] shrink-0"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="mj-font-display text-lg">সাম্প্রতিক খোপ</h2>
              <button
                type="button"
                onClick={() => onNavigate('folders')}
                className="group inline-flex items-center gap-1 text-xs text-[var(--mj-primary)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>সব খোপ</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
            {recentFolders.length === 0 ? (
              <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-6 flex items-center justify-between gap-4 flex-wrap">
                <p className="text-sm text-[var(--mj-text-muted)]">
                  ফাইল সুন্দরভাবে গুছিয়ে রাখতে খোপ তৈরি করুন অথবা এক ক্লিকে নমুনা খোপ সাজিয়ে নিন।
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={creatingStarter}
                    onClick={() => void handleStarterClick()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--mj-secondary)]/12 border border-[var(--mj-secondary)]/35 text-sm text-[var(--mj-secondary)] hover:bg-[var(--mj-secondary)]/20 transition cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{creatingStarter ? 'সাজানো হচ্ছে…' : 'নমুনা খোপ সাজান'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onNewFolder}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] text-sm hover:border-[var(--mj-primary)] transition cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)]" />
                    <span>নতুন খোপ</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recentFolders.map((folder, idx) => {
                  const count = activeFiles.filter((f) => f.folderId === folder.id).length;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => onNavigate('files', folder.id)}
                      className="group mj-card-lively mj-stagger-item flex items-center gap-3.5 p-4 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-primary)]/60 hover:bg-[var(--mj-elevated)]/60 text-left cursor-pointer"
                      style={{ '--mj-delay': `${getStaggerDelayMs(idx, 50, 260)}ms` } as React.CSSProperties}
                    >
                      <FolderGlyph color={folder.color} icon={folder.icon} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{folder.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {formatNumberBn(count)} টি ফাইল
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {favFiles.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">প্রিয় ফাইল</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('favourites')}
                  className="group inline-flex items-center gap-1 text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
                >
                  <span>সব প্রিয়</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {favFiles.map((file, idx) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => onPreviewFile(file)}
                    className="group mj-card-lively mj-stagger-item flex items-center gap-3 p-3.5 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-accent)]/60 text-left cursor-pointer"
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 50, 260)}ms` } as React.CSSProperties}
                  >
                    <div className="transition-transform duration-200 group-hover:scale-110">
                      <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{file.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                        {formatBytesBn(file.size)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="xl:col-span-4 space-y-6">
          <section
            className="mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4"
            style={{ '--mj-delay': '180ms' } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--mj-primary)]" />
                <h2 className="text-sm font-semibold">জায়গার হিসাব</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('storage')}
                className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
              >
                বিস্তারিত
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-sm tabular-nums">
                <span className="font-semibold">
                  <AnimatedCounter value={stats.usedBytes} format={formatBytesBn} />
                </span>
                <span className="text-xs text-[var(--mj-text-muted)]">মোট {formatBytesBn(stats.quotaBytes)}</span>
              </div>
              <div className="h-3 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden flex gap-[1px]">
                {stats.usedBytes > 0 ? (
                  CATEGORIES.map((cat) => {
                    const bytes = stats.byCategory[cat].bytes;
                    if (bytes <= 0) return null;
                    const widthPct = Math.max(2.5, (bytes / stats.quotaBytes) * 100);
                    const isActive = hoveredCat === null || hoveredCat === cat;
                    return (
                      <div
                        key={cat}
                        onMouseEnter={() => setHoveredCat(cat)}
                        onMouseLeave={() => setHoveredCat(null)}
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: CATEGORY_ACCENTS[cat].hex,
                          opacity: isActive ? 1 : 0.35,
                        }}
                        className="h-full transition-all duration-300 mj-progress-shimmer"
                        title={`${CATEGORY_LABELS_BN[cat]}: ${formatBytesBn(bytes)}`}
                      />
                    );
                  })
                ) : (
                  <div className="h-full w-0" />
                )}
              </div>
              <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                {formatPercentBn(stats.usagePercent)} ব্যবহৃত · {formatBytesBn(stats.availableBytes)} খালি আছে
              </div>
            </div>

            <div className="divide-y divide-[var(--mj-border)]/60 pt-1">
              {CATEGORIES.map((cat) => {
                const entry = stats.byCategory[cat];
                const isHovered = hoveredCat === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onNavigate('files', '', cat)}
                    onMouseEnter={() => setHoveredCat(cat)}
                    onMouseLeave={() => setHoveredCat(null)}
                    className={`w-full flex items-center justify-between py-2 px-1.5 -mx-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                      isHovered ? 'bg-[var(--mj-elevated)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm shrink-0 transition-transform ${
                          isHovered ? 'scale-125' : ''
                        }`}
                        style={{ backgroundColor: CATEGORY_ACCENTS[cat].hex }}
                      />
                      <span>{CATEGORY_LABELS_BN[cat]}</span>
                      <span className="text-[var(--mj-text-muted)] tabular-nums">
                        ({formatNumberBn(entry.count)})
                      </span>
                    </div>
                    <span className="text-[var(--mj-text-muted)] tabular-nums">{formatBytesBn(entry.bytes)}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[var(--mj-border)]/60 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('storage-pools')}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--mj-primary)]/12 border border-[var(--mj-primary)]/30 text-xs font-medium text-[var(--mj-primary)] hover:bg-[var(--mj-primary)]/20 transition cursor-pointer whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span>স্টোরেজ পুল</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('storage')}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)]/60 text-xs font-medium hover:border-[var(--mj-secondary)]/60 transition cursor-pointer whitespace-nowrap"
              >
                <span>বিশ্লেষণ</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </button>
            </div>
          </section>

          <section
            className="mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-3.5"
            style={{ '--mj-delay': '210ms' } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-[var(--mj-accent)]" />
                <h2 className="text-sm font-semibold">দ্রুত নোট</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
              >
                সব নোট
              </button>
            </div>
            {recentNotes.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-1.5">
                এখনও কোনো নোট নেই। জরুরি তথ্য বা তালিকা এখানে সংরক্ষণ করুন।
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentNotes.map((note) => {
                  const accent = NOTE_ACCENTS[note.color] || NOTE_ACCENTS.indigo;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => onNavigate('notes')}
                      className={`w-full text-left rounded-lg border ${accent.border} bg-[var(--mj-elevated)]/60 p-3 hover:border-[var(--mj-primary)]/50 transition cursor-pointer space-y-0.5`}
                    >
                      <div className="text-xs font-semibold truncate">{note.title}</div>
                      {note.content && (
                        <div className="text-[11px] text-[var(--mj-text-muted)] truncate">{note.content}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section
            className="mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-3.5"
            style={{ '--mj-delay': '240ms' } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--mj-secondary)]" />
                <h2 className="text-sm font-semibold">সাম্প্রতিক কাজের ইতিহাস</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
              >
                সব
              </button>
            </div>

            {recentActivities.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-3">
                কোনো সাম্প্রতিক কাজ নেই। ফাইল যোগ বা খোপ তৈরি করলে এখানে তালিকা দেখা যাবে।
              </p>
            ) : (
              <div className="space-y-3">
                {recentActivities.map((act, idx) => (
                  <div
                    key={act.id}
                    className="mj-stagger-item space-y-0.5 text-xs"
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 45, 220)}ms` } as React.CSSProperties}
                  >
                    <div className="font-medium truncate">{act.targetName}</div>
                    <div className="text-[var(--mj-text-muted)]">
                      {ACTIVITY_LABELS_BN[act.action] || act.action}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {formatRelativeTimeBn(act.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

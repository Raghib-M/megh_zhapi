import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock,
  Compass,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Send,
  Star,
  StickyNote,
  Upload,
} from 'lucide-react';
import type {
  ActivityLog,
  FileCategory,
  FileItem,
  Folder,
  NavSection,
  QuickNote,
  StorageStats,
} from '../types/cloud';
import {
  ACTIVITY_LABELS_BN,
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatFullDateBn,
  formatNumberBn,
  formatPercentBn,
  formatRelativeTimeBn,
  NOTE_ACCENTS,
} from '../utils/formatBn';
import { getBengaliGreeting, getBengaliSkyMood, getStaggerDelayMs } from '../utils/motionHelpers';
import { computeUploadTimeline } from '../utils/storageHubHelpers';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { AnimatedText } from '../components/AnimatedText';
import { LivelyStarButton } from '../components/LivelyStarButton';
import { JhanpiBox3D } from '../components/JhanpiBox3D';
import type { SkySeason } from '../utils/gardenHelpers';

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
  onRandomWalk?: () => void;
  skySeason?: SkySeason;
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
  onRandomWalk,
}) => {
  const [dragging, setDragging] = useState(false);
  const [dropRippleKey, setDropRippleKey] = useState(0);
  const [creatingStarter, setCreatingStarter] = useState(false);

  const greeting = useMemo(() => getBengaliGreeting(), []);
  const skyMood = useMemo(() => getBengaliSkyMood(), []);
  const todayLabel = useMemo(() => formatFullDateBn(new Date()), []);

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const activeFolders = useMemo(() => folders.filter((f) => !f.trashed), [folders]);
  const starredFiles = useMemo(() => activeFiles.filter((f) => f.starred).slice(0, 5), [activeFiles]);
  const recentFiles = activeFiles.slice(0, 6);
  const recentImages = activeFiles
    .filter(
      (f) =>
        f.category === 'image' &&
        f.extension.toLowerCase() !== 'svg' &&
        isSafeDownloadUrl(f.downloadUrl)
    )
    .slice(0, 4);
  const recentFolders = activeFolders.slice(0, 4);
  const recentNotes = useMemo(
    () =>
      [...notes]
        .sort((a, b) =>
          a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt.getTime() - a.updatedAt.getTime()
        )
        .slice(0, 3),
    [notes]
  );
  const recentActivities = activities.slice(0, 5);
  const sparkline7 = useMemo(() => computeUploadTimeline(files, 7), [files]);
  const last7Uploads = useMemo(() => sparkline7.reduce((sum, p) => sum + p.count, 0), [sparkline7]);

  const categoryRows = useMemo(() => {
    const total = Math.max(1, stats.usedBytes);
    return CATEGORIES.map((category) => {
      const entry = stats.byCategory[category] || { bytes: 0, count: 0 };
      return {
        category,
        label: CATEGORY_LABELS_BN[category],
        bytes: entry.bytes,
        count: entry.count,
        percent: stats.usedBytes > 0 ? Math.round((entry.bytes / total) * 100) : 0,
        hex: CATEGORY_ACCENTS[category].hex,
      };
    }).filter((row) => row.count > 0 || row.category === 'image' || row.category === 'document');
  }, [stats.byCategory, stats.usedBytes]);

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
    <div className="space-y-8">
      {/* Editorial Greeting Header */}
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1"
      >
        <div className="space-y-2">
          <p className="text-xs text-[var(--mj-text-muted)] tracking-wide">{todayLabel}</p>
          <h1 className="mj-font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.15] tracking-tight text-balance">
            <AnimatedText mode="ink" text="আবার স্বাগতম!" staggerMs={95} />
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--mj-text-muted)] max-w-xl leading-relaxed">
            {activeFiles.length === 0
              ? `${greeting}${ownerDisplayName ? `, ${ownerDisplayName}` : ''} — আপনার আকাশ আজ শান্ত ও ফাঁকা, প্রথম ফাইলটি রেখে শুরু করুন।`
              : `${skyMood} · আজ আপনার ঝাঁপিতে ${formatNumberBn(stats.totalFiles)} টি ফাইল ও ${formatNumberBn(stats.totalFolders)} টি খোপ নিরাপদে আছে।`}
          </p>
        </div>

        {onRandomWalk && activeFiles.length > 0 && (
          <button
            type="button"
            onClick={onRandomWalk}
            className="self-start sm:self-end inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs font-medium text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] hover:border-[var(--mj-secondary)]/45 transition cursor-pointer whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
            <span>হঠাৎ ভ্রমণ</span>
          </button>
        )}
      </motion.header>

      {/* Hero Upload Portal with Pure CSS 3D Jhanpi Box */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={handleDrop}
        className={`relative rounded-[28px] border-2 border-dashed overflow-hidden transition-colors duration-300 ${
          dragging
            ? 'mj-rain-dash-active border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/8'
            : 'border-[var(--mj-border)] bg-[var(--mj-panel)]'
        }`}
      >
        {/* Faint drifting cloud silhouettes inside hero */}
        <svg
          aria-hidden="true"
          viewBox="0 0 180 60"
          className="pointer-events-none absolute top-6 left-8 w-28 sm:w-36 text-[var(--mj-primary)]/8 mj-float-slow"
        >
          <path
            d="M36 48H146C160 48 168 38 164 26C161 17 151 12 141 14C135 5 123 1 112 5C101 8 94 16 92 24C84 19 72 19 64 26C56 20 42 22 36 31C26 31 19 48 36 48Z"
            fill="currentColor"
          />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 160 52"
          className="pointer-events-none hidden sm:block absolute bottom-7 right-10 w-28 text-[var(--mj-secondary)]/8 mj-float-slow"
          style={{ animationDelay: '2.2s' }}
        >
          <path
            d="M28 42H132C146 42 150 31 143 22C138 16 128 15 121 18C115 8 101 4 89 9C78 14 73 22 72 28C63 23 50 24 44 31C32 30 22 42 28 42Z"
            fill="currentColor"
          />
        </svg>

        {/* Subtle paper plane accent */}
        <Send
          aria-hidden="true"
          className="pointer-events-none hidden md:block absolute top-10 right-14 w-5 h-5 text-[var(--mj-primary)]/30 -rotate-12 mj-icon-bob"
        />

        {/* Soft bottom glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 opacity-40"
          style={{
            background:
              'radial-gradient(60% 100% at 50% 100%, color-mix(in srgb, var(--mj-primary) 24%, transparent), transparent 72%)',
          }}
        />

        {dropRippleKey > 0 && (
          <span
            key={dropRippleKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[28px] border-2 border-[var(--mj-secondary)] mj-dropzone-ripple"
          />
        )}

        <div className="relative z-10 px-6 py-10 sm:py-12 flex flex-col items-center text-center gap-6">
          <div className="flex flex-col items-center">
            <JhanpiBox3D size="md" lidOpen={dragging} draggable lightSpill />
          </div>

          <div className="space-y-1.5 max-w-md">
            <h2 className="mj-font-display text-2xl sm:text-[1.75rem] font-bold text-[var(--mj-text)]">
              {dragging ? 'ছেড়ে দিন, ঝাঁপিতে রাখছি!' : 'ফাইল এখানে ছেড়ে দিন'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--mj-text-muted)]">
              বাক্সটি ঘুরিয়ে দেখতে পারেন — অথবা সরাসরি ফাইল টেনে এনে এর ওপর ছাড়ুন
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <motion.button
              type="button"
              whileHover={{ y: -1, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 460, damping: 24 }}
              onClick={onTriggerFilePicker}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap hover:bg-[var(--mj-primary-hover)] transition-colors"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>ফাইল যোগ করুন</span>
            </motion.button>

            <button
              type="button"
              onClick={onNewFolder}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm font-medium text-[var(--mj-text)] hover:border-[var(--mj-secondary)]/55 hover:bg-[var(--mj-elevated)] transition cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
              <span>নতুন খোপ তৈরি করুন</span>
            </button>

            <button
              type="button"
              onClick={onNewTextFile}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-medium text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/60 transition cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
              <span>নতুন টেক্সট ফাইল</span>
            </button>
          </div>
        </div>
      </section>

      {/* Stat Strip — Bangla Numerals */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.05 }}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-1.5">
          <div className="text-xs text-[var(--mj-text-muted)]">মোট ফাইল</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[var(--mj-text)]">
            <AnimatedCounter value={stats.totalFiles} format={formatNumberBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(starredFiles.length)} টি প্রিয়
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-1.5">
          <div className="text-xs text-[var(--mj-text-muted)]">ব্যবহৃত জায়গা</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[var(--mj-primary)]">
            {formatBytesBn(stats.usedBytes)}
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            মোট {formatPercentBn(stats.usagePercent)} পূর্ণ
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-1.5">
          <div className="text-xs text-[var(--mj-text-muted)]">খালি জায়গা</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[var(--mj-secondary)]">
            {formatBytesBn(stats.availableBytes)}
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            কোটা {formatBytesBn(stats.quotaBytes)}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-1.5">
          <div className="text-xs text-[var(--mj-text-muted)]">মোট খোপ</div>
          <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[var(--mj-accent)]">
            <AnimatedCounter value={stats.totalFolders} format={formatNumberBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(notes.length)} টি দ্রুত নোট
          </div>
        </div>
      </motion.section>

      {/* Editorial Bento Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Primary Column */}
        <div className="xl:col-span-8 space-y-6">
          {/* সম্প্রতি যোগ করা */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="mj-font-display text-lg font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>সম্প্রতি যোগ করা</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('recent')}
                className="inline-flex items-center gap-1 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer whitespace-nowrap"
              >
                <span>সব দেখুন</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentFiles.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-3 rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-panel)]/50">
                {/* Small animated SVG illustration */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 120 64"
                  className="w-24 h-14 mx-auto text-[var(--mj-primary)] mj-float-slow"
                >
                  <path
                    d="M26 46H92C102 46 108 38 104 29C101 22 94 18 86 20C82 12 72 8 63 12C55 15 51 22 49 27C42 23 32 25 27 32C19 32 16 46 26 46Z"
                    fill="currentColor"
                    fillOpacity="0.16"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <line x1="44" y1="53" x2="41" y2="60" stroke="var(--mj-secondary)" strokeWidth="2" strokeLinecap="round" />
                  <line x1="60" y1="53" x2="57" y2="60" stroke="var(--mj-secondary)" strokeWidth="2" strokeLinecap="round" />
                  <line x1="76" y1="53" x2="73" y2="60" stroke="var(--mj-secondary)" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <p className="text-sm font-semibold text-[var(--mj-text)]">
                  এখনো কোনো ফাইল যোগ করা হয়নি
                </p>
                <p className="text-xs text-[var(--mj-text-muted)] max-w-sm mx-auto">
                  উপরের ঝাঁপিতে ফাইল ছেড়ে দিন বা আপলোড বোতাম চাপুন — সবকিছু এখানে সাজিয়ে দেখানো হবে।
                </p>
                {activeFolders.length === 0 && (
                  <button
                    type="button"
                    disabled={creatingStarter}
                    onClick={() => void handleStarterClick()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs font-medium text-[var(--mj-text)] hover:border-[var(--mj-secondary)]/55 transition cursor-pointer disabled:opacity-60"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                    <span>{creatingStarter ? 'তৈরি হচ্ছে…' : 'প্রাথমিক খোপ তৈরি করুন'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--mj-border)]/50">
                {recentFiles.map((file, idx) => (
                  <div
                    key={file.id}
                    className="mj-stagger-item group flex items-center gap-3.5 py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--mj-elevated)]/65 transition-colors cursor-pointer"
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 35)}ms` } as React.CSSProperties}
                    onClick={() => onPreviewFile(file)}
                  >
                    <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate group-hover:text-[var(--mj-primary)] transition-colors">
                        {file.name}
                      </div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums truncate">
                        {CATEGORY_LABELS_BN[file.category]}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatBytesBn(file.size)}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatRelativeTimeBn(file.updatedAt)}
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                      <LivelyStarButton
                        starred={file.starred}
                        label={`${file.name} ${file.starred ? 'প্রিয় থেকে সরান' : 'প্রিয় করুন'}`}
                        onToggle={() => void onToggleStar(file)}
                        size="sm"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* প্রিয় ফাইল + সাম্প্রতিক ছবি */}
          {recentImages.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="mj-font-display text-lg font-bold">সাম্প্রতিক ছবি</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('files', '', 'image')}
                  className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] transition cursor-pointer"
                >
                  সব ছবি দেখুন
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {recentImages.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onPreviewFile(img)}
                    className="group relative rounded-2xl p-2 pb-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:border-[var(--mj-primary)]/45 transition cursor-pointer text-left"
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-[var(--mj-panel)]">
                      <img
                        src={img.downloadUrl}
                        alt={img.name}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="mt-2 px-0.5 text-[11px] font-medium truncate text-[var(--mj-text)]">
                      {img.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* প্রিয় ফাইল */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="mj-font-display text-lg font-bold flex items-center gap-2">
                <Star className="w-4 h-4 text-[var(--mj-accent)] fill-[var(--mj-accent)]/25" />
                <span>প্রিয় ফাইল</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('favourites')}
                className="inline-flex items-center gap-1 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] transition cursor-pointer whitespace-nowrap"
              >
                <span>প্রিয় সংগ্রহ</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {starredFiles.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-4">
                গুরুত্বপূর্ণ ফাইলে তারা চিহ্ন দিলে সেগুলো এখানে দ্রুত পাওয়া যাবে।
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {starredFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => onPreviewFile(file)}
                    className="group flex items-center gap-3 p-3 rounded-2xl border border-[var(--mj-border)]/80 bg-[var(--mj-panel)]/70 hover:border-[var(--mj-accent)]/45 text-left transition cursor-pointer"
                  >
                    <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate group-hover:text-[var(--mj-accent)] transition-colors">
                        {file.name}
                      </div>
                      <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                        {formatBytesBn(file.size)}
                      </div>
                    </div>
                    <Star className="w-3.5 h-3.5 text-[var(--mj-accent)] fill-[var(--mj-accent)] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* সাম্প্রতিক খোপ */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="mj-font-display text-lg font-bold flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[var(--mj-secondary)]" />
                <span>সাম্প্রতিক খোপ</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('folders')}
                className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] transition cursor-pointer"
              >
                সব খোপ
              </button>
            </div>
            {recentFolders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 text-center space-y-2">
                <p className="text-xs text-[var(--mj-text-muted)]">
                  এখনো কোনো খোপ তৈরি করা হয়নি।
                </p>
                <button
                  type="button"
                  onClick={onNewFolder}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--mj-primary)] hover:underline cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>প্রথম খোপ তৈরি করুন</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {recentFolders.map((folder) => {
                  const count = activeFiles.filter((f) => f.folderId === folder.id).length;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => onNavigate('files', folder.id)}
                      className="group mj-folder-flap-host flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:border-[var(--mj-primary)]/45 text-left cursor-pointer transition"
                    >
                      <FolderGlyph icon={folder.icon} color={folder.color} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{folder.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums mt-0.5">
                          {formatNumberBn(count)} টি ফাইল
                          {folder.description ? ` · ${folder.description}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Secondary Column */}
        <aside className="xl:col-span-4 space-y-6">
          {/* ফাইলের বিভাজন (Category breakdown) */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="mj-font-display text-base font-bold flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>ফাইলের বিভাজন</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('storage')}
                className="text-[11px] text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer"
              >
                জায়গার হিসাব
              </button>
            </div>

            <div className="space-y-3">
              {categoryRows.map((row) => (
                <button
                  key={row.category}
                  type="button"
                  onClick={() => onNavigate('files', '', row.category)}
                  className="w-full text-left space-y-1.5 group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--mj-text)] group-hover:text-[var(--mj-primary)] transition-colors">
                      {row.label}
                    </span>
                    <span className="text-[var(--mj-text-muted)] tabular-nums">
                      {formatNumberBn(row.count)} টি · {formatBytesBn(row.bytes)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--mj-panel)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${row.bytes > 0 ? Math.max(4, row.percent) : 0}%`,
                        backgroundColor: row.hex,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* সাপ্তাহিক ছন্দ */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="mj-font-display text-base font-bold">সাপ্তাহিক ছন্দ</h2>
              <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                ৭ দিনে {formatNumberBn(last7Uploads)} টি
              </span>
            </div>
            <div className="h-[124px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sparkline7} margin={{ top: 8, right: 6, left: 6, bottom: 2 }}>
                  <defs>
                    <linearGradient id="mjDashSpark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--mj-secondary)" stopOpacity="0.42" />
                      <stop offset="100%" stopColor="var(--mj-secondary)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <Tooltip
                    cursor={{ stroke: 'var(--mj-secondary)', strokeWidth: 1, strokeDasharray: '3 3' }}
                    contentStyle={{
                      backgroundColor: 'var(--mj-elevated)',
                      border: '1px solid var(--mj-border)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--mj-text)',
                    }}
                    itemStyle={{ color: 'var(--mj-text)' }}
                    labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                    formatter={(val) => [`${formatNumberBn(Number(val) || 0)} টি আপলোড`, '']}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="var(--mj-secondary)"
                    strokeWidth={2}
                    fill="url(#mjDashSpark)"
                    activeDot={{ r: 4, fill: 'var(--mj-secondary)', stroke: 'var(--mj-bg)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* দ্রুত নোট */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="mj-font-display text-base font-bold flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-[var(--mj-accent)]" />
                <span>দ্রুত নোট</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] transition cursor-pointer"
              >
                সব নোট
              </button>
            </div>
            {recentNotes.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-2">
                কোনো নোট এখনো লেখা হয়নি।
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
                      className={`w-full text-left rounded-2xl border ${accent.border} bg-[var(--mj-panel)]/70 p-3.5 hover:bg-[var(--mj-elevated)]/70 transition cursor-pointer`}
                    >
                      <div className="text-xs font-semibold truncate">{note.title || 'শিরোনামহীন নোট'}</div>
                      <p className="text-xs text-[var(--mj-text-muted)] line-clamp-2 mt-1 leading-relaxed">
                        {note.content}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* সাম্প্রতিক কাজ */}
          <section className="rounded-3xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="mj-font-display text-base font-bold flex items-center gap-2">
                <Activity className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>কাজের ইতিহাস</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer"
              >
                সব দেখুন
              </button>
            </div>
            {recentActivities.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-2">
                সাম্প্রতিক কোনো কার্যকলাপ নেই।
              </p>
            ) : (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {recentActivities.map((act) => (
                  <div key={act.id} className="py-2.5 space-y-0.5">
                    <div className="text-xs font-medium truncate">
                      {ACTIVITY_LABELS_BN[act.action] || act.action}
                    </div>
                    <div className="text-[11px] text-[var(--mj-text-muted)] truncate tabular-nums">
                      {act.targetName}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {formatRelativeTimeBn(act.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

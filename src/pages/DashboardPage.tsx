import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock,
  Compass,
  Database,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Network,
  Sprout,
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
import { VaultAuraVisualizer } from '../components/VaultAuraVisualizer';
import {
  SKY_SEASON_PRESETS,
  summarizeGarden,
  type SkySeason,
} from '../utils/gardenHelpers';

const VaultCore3D = React.lazy(() =>
  import('../components/three/VaultCore3D').then((m) => ({ default: m.VaultCore3D }))
);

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
  skySeason = 'monsoon',
}) => {
  const [dragging, setDragging] = useState(false);
  const [dropRippleKey, setDropRippleKey] = useState(0);
  const [creatingStarter, setCreatingStarter] = useState(false);

  const greeting = useMemo(() => getBengaliGreeting(), []);
  const skyMood = useMemo(() => getBengaliSkyMood(), []);
  const seasonMeta = useMemo(
    () => SKY_SEASON_PRESETS.find((p) => p.id === skySeason),
    [skySeason]
  );

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const garden = useMemo(() => summarizeGarden(files), [files]);
  const insights = useMemo(() => computeVaultInsights(files), [files]);
  const health = useMemo(
    () => computeVaultHealthScore(files, folders, stats),
    [files, folders, stats]
  );
  const sparkline7 = useMemo(() => computeUploadTimeline(files, 7), [files]);

  const recentFiles = activeFiles.slice(0, 6);
  const recentImages = activeFiles
    .filter(
      (f) =>
        f.category === 'image' &&
        f.extension.toLowerCase() !== 'svg' &&
        isSafeDownloadUrl(f.downloadUrl)
    )
    .slice(0, 4);
  const recentFolders = folders.filter((f) => !f.trashed).slice(0, 4);
  const recentNotes = [...notes]
    .sort((a, b) =>
      a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt.getTime() - a.updatedAt.getTime()
    )
    .slice(0, 3);
  const recentActivities = activities.slice(0, 5);
  const last7Uploads = useMemo(() => sparkline7.reduce((sum, p) => sum + p.count, 0), [sparkline7]);

  const auraSegments = useMemo(
    () =>
      CATEGORIES.map((category) => ({
        category,
        label: CATEGORY_LABELS_BN[category],
        bytes: stats.byCategory[category]?.bytes || 0,
        count: stats.byCategory[category]?.count || 0,
        color: CATEGORY_ACCENTS[category].hex,
      })),
    [stats.byCategory]
  );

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
    <div
      className="space-y-8"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Single serene focal hero with live celestial visualizer */}
      <section
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
        }}
        className={`mj-spotlight relative rounded-3xl border overflow-hidden transition-colors duration-300 ${
          dragging
            ? 'border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/8'
            : 'border-[var(--mj-border)]/75 bg-gradient-to-br from-[var(--mj-surface)]/95 via-[var(--mj-bg)]/85 to-[var(--mj-surface)]/80'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full opacity-30 blur-3xl mj-aura-breathe"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--mj-secondary) 45%, transparent) 0%, transparent 70%)',
          }}
        />
        {dropRippleKey > 0 && (
          <span
            key={dropRippleKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-3xl border-2 border-[var(--mj-secondary)] mj-dropzone-ripple"
          />
        )}

        <div className="relative z-10 p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-8 lg:gap-12 items-center">
          <div className="space-y-6">
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-[var(--mj-secondary)] flex flex-wrap items-center gap-2">
                <span>{skyMood}</span>
                {skySeason !== 'monsoon' && seasonMeta && (
                  <span className="text-[var(--mj-text-muted)] font-normal">
                    · {seasonMeta.label} আবহ
                  </span>
                )}
              </div>
              <h1 className="mj-font-display text-3xl sm:text-4xl lg:text-[2.6rem] leading-[1.28] text-balance">
                <AnimatedText mode="ink" text={`${greeting},`} staggerMs={90} />{' '}
                <span className="text-[var(--mj-primary)]">
                  {ownerDisplayName || 'মেঘঝাঁপি'}
                </span>
              </h1>
              <p className="text-sm sm:text-[15px] text-[var(--mj-text-muted)] max-w-xl leading-relaxed">
                {activeFiles.length === 0
                  ? 'আপনার ব্যক্তিগত আকাশ এখন পরিষ্কার ও প্রস্তুত — যেকোনো ফাইল এখানে ছেড়ে দিন অথবা আপলোড করুন।'
                  : `${formatNumberBn(stats.totalFiles)} টি ফাইল ও ${formatNumberBn(stats.totalFolders)} টি খোপ সাজানো · ${formatBytesBn(stats.availableBytes)} ফাঁকা আছে।`}
              </p>
            </div>

            {/* Clean single primary CTA + two quiet links */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onTriggerFilePicker}
                className="mj-btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>ফাইল আপলোড</span>
              </button>
              <button
                type="button"
                onClick={onNewFolder}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--mj-border)]/85 bg-[var(--mj-bg)]/55 text-sm text-[var(--mj-text)] hover:border-[var(--mj-primary)]/45 hover:bg-[var(--mj-elevated)] transition cursor-pointer whitespace-nowrap"
              >
                <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
                <span>নতুন খোপ</span>
              </button>
              <button
                type="button"
                onClick={onNewTextFile}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-transparent text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/65 transition cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span>টেক্সট ফাইল</span>
              </button>
            </div>

            {/* Minimal hairline quick-navigation links */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 border-t border-[var(--mj-border)]/50 text-xs text-[var(--mj-text-muted)]">
              <button
                type="button"
                onClick={() => onNavigate('storage')}
                className="inline-flex items-center gap-1.5 hover:text-[var(--mj-secondary)] transition cursor-pointer whitespace-nowrap"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>জায়গার বিশ্লেষণ</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('storage-pools')}
                className="inline-flex items-center gap-1.5 hover:text-[var(--mj-primary)] transition cursor-pointer whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>স্টোরেজ পুল</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-1.5 hover:text-[var(--mj-accent)] transition cursor-pointer whitespace-nowrap"
              >
                <Network className="w-3.5 h-3.5" />
                <span>ফাইলের মানচিত্র</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="inline-flex items-center gap-1.5 hover:text-[var(--mj-text)] transition cursor-pointer whitespace-nowrap"
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>দ্রুত নোট</span>
              </button>
              {onRandomWalk && (
                <button
                  type="button"
                  onClick={onRandomWalk}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--mj-accent)] transition cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>হঠাৎ ভ্রমণ</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center">
            <React.Suspense
              fallback={
                <VaultAuraVisualizer
                  segments={auraSegments}
                  usedBytes={stats.usedBytes}
                  quotaBytes={stats.quotaBytes}
                  healthScore={health.score}
                  fileCount={stats.totalFiles}
                  mode="hero"
                  onSelectCategory={(cat) => onNavigate('files', '', cat)}
                />
              }
            >
              <VaultCore3D
                segments={auraSegments}
                usedBytes={stats.usedBytes}
                quotaBytes={stats.quotaBytes}
                healthScore={health.score}
                fileCount={stats.totalFiles}
                onSelectCategory={(cat) => onNavigate('files', '', cat)}
              />
            </React.Suspense>
          </div>
        </div>
      </section>

      {/* Clean hairline 4-metric Bento command strip with spring reveal */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28, delay: 0.06 }}
        className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--mj-border)]/70 divide-y lg:divide-y-0 lg:divide-x divide-[var(--mj-border)]/60 rounded-2xl bg-[var(--mj-surface)]/35"
      >
        <div className="py-5 px-4 sm:px-6 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">মোট ফাইল</div>
          <div className="text-2xl sm:text-3xl font-semibold tabular-nums">
            <AnimatedCounter value={stats.totalFiles} format={formatNumberBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(insights.starredCount)} টি প্রিয় · {formatNumberBn(insights.taggedCount)} টি ট্যাগযুক্ত
          </div>
        </div>

        <div className="py-5 px-4 sm:px-6 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">ব্যবহৃত জায়গা</div>
          <div className="text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--mj-primary)]">
            {formatPercentBn(stats.usagePercent)}
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatBytesBn(stats.usedBytes)} / {formatBytesBn(stats.quotaBytes)}
          </div>
        </div>

        <div className="py-5 px-4 sm:px-6 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">ভল্ট স্বাস্থ্য</div>
          <div className="text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--mj-secondary)]">
            <AnimatedCounter value={health.score} format={formatNumberBn} />
            <span className="text-sm font-normal text-[var(--mj-text-muted)]">/১০০</span>
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)]">{health.gradeBn}</div>
        </div>

        <div className="py-5 px-4 sm:px-6 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">গত ৭ দিনে আপলোড</div>
          <div className="text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--mj-accent)]">
            <AnimatedCounter value={last7Uploads} format={formatNumberBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(notes.length)} টি নোট সংরক্ষিত
          </div>
        </div>
      </motion.section>

      {garden.totalActive > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 px-4 rounded-2xl border border-[var(--mj-border)]/55 bg-[var(--mj-surface)]/45 text-xs">
          <div className="inline-flex items-center gap-2 font-medium text-[var(--mj-text)]">
            <Sprout className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
            <span>ডিজিটাল বাগান</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[var(--mj-text-muted)] tabular-nums">
            <span>
              বীজ <strong className="text-[var(--mj-text)] font-medium">{formatNumberBn(garden.seed)}</strong>
            </span>
            <span>
              অঙ্কুর <strong className="text-[var(--mj-text)] font-medium">{formatNumberBn(garden.sprout)}</strong>
            </span>
            <span>
              চারা <strong className="text-[var(--mj-secondary)] font-medium">{formatNumberBn(garden.sapling)}</strong>
            </span>
            <span>
              মহীরুহ <strong className="text-[var(--mj-accent)] font-medium">{formatNumberBn(garden.evergreen)}</strong>
            </span>
          </div>
        </section>
      )}

      {/* Main two-column minimalist workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Left: Recent Files + Folders + Image strip */}
        <div className="xl:col-span-8 space-y-8">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--mj-border)]/60">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>সাম্প্রতিক ফাইল</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="inline-flex items-center gap-1 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer whitespace-nowrap"
              >
                <span>সব দেখুন</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentFiles.length === 0 ? (
              <div className="py-10 text-center space-y-3 rounded-2xl border border-dashed border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/45 px-6">
                <p className="text-sm font-medium">এখনো কোনো ফাইল আপলোড করা হয়নি</p>
                <p className="text-xs text-[var(--mj-text-muted)]">
                  উপরের আপলোড বোতামে ক্লিক করুন অথবা ফাইল টেনে এনে এখানে ছাড়ুন।
                </p>
                {folders.length === 0 && (
                  <button
                    type="button"
                    disabled={creatingStarter}
                    onClick={() => void handleStarterClick()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text)] hover:border-[var(--mj-secondary)]/55 transition cursor-pointer disabled:opacity-60"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                    <span>{creatingStarter ? 'তৈরি হচ্ছে…' : 'প্রাথমিক খোপ তৈরি করুন'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {recentFiles.map((file, idx) => (
                  <div
                    key={file.id}
                    className="mj-stagger-item group flex items-center gap-3.5 py-3 px-2 rounded-xl hover:bg-[var(--mj-surface)]/80 transition-colors cursor-pointer"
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

          {recentImages.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--mj-border)]/60">
                <h2 className="text-sm font-semibold">সাম্প্রতিক ছবি</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('files', '', 'image')}
                  className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] transition cursor-pointer"
                >
                  ছবির ঝাঁপি
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {recentImages.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onPreviewFile(img)}
                    className="group relative aspect-square rounded-2xl overflow-hidden border border-[var(--mj-border)]/70 bg-[var(--mj-surface)] cursor-pointer mj-soft-glow-hover"
                  >
                    <img
                      src={img.downloadUrl}
                      alt={img.name}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/70 via-black/25 to-transparent text-left">
                      <div className="text-[11px] font-medium text-white truncate">{img.name}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {recentFolders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--mj-border)]/60">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[var(--mj-secondary)]" />
                  <span>খোপসমূহ</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('folders')}
                  className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] transition cursor-pointer"
                >
                  সব খোপ
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recentFolders.map((folder) => {
                  const count = activeFiles.filter((f) => f.folderId === folder.id).length;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => onNavigate('files', folder.id)}
                      className="group flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 hover:border-[var(--mj-primary)]/40 text-left cursor-pointer mj-soft-glow-hover"
                    >
                      <FolderGlyph icon={folder.icon} color={folder.color} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{folder.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums mt-0.5">
                          {formatNumberBn(count)} টি ফাইল
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right: 7-day smooth rhythm, quick notes & quiet activity */}
        <aside className="xl:col-span-4 space-y-8">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between pb-2 border-b border-[var(--mj-border)]/60">
              <h2 className="text-sm font-semibold">সাপ্তাহিক ছন্দ</h2>
              <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                ৭ দিনে {formatNumberBn(last7Uploads)} টি
              </span>
            </div>
            <div className="h-[132px] w-full rounded-2xl border border-[var(--mj-border)]/65 bg-[var(--mj-surface)]/70 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sparkline7} margin={{ top: 8, right: 6, left: 6, bottom: 2 }}>
                  <defs>
                    <linearGradient id="mjDashSpark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--mj-secondary)" stopOpacity="0.4" />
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

          <section className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--mj-border)]/60">
              <h2 className="text-sm font-semibold flex items-center gap-2">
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
              <p className="text-xs text-[var(--mj-text-muted)] py-3">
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
                      className={`w-full text-left rounded-xl border ${accent.border} bg-[var(--mj-surface)]/75 p-3.5 hover:bg-[var(--mj-surface)] transition cursor-pointer`}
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

          <section className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--mj-border)]/60">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Activity className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>সাম্প্রতিক কাজ</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer"
              >
                ইতিহাস
              </button>
            </div>
            {recentActivities.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-3">
                সাম্প্রতিক কোনো কার্যকলাপ নেই।
              </p>
            ) : (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {recentActivities.map((act) => (
                  <div key={act.id} className="py-2.5 space-y-0.5">
                    <div className="text-xs font-medium truncate">
                      {ACTIVITY_LABELS_BN[act.action] || act.action}
                    </div>
                    <div className="text-[11px] text-[var(--mj-text-muted)] truncate">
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

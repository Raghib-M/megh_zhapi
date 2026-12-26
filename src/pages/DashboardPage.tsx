import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  HardDrive,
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

  const activeFiles = files.filter((f) => !f.trashed);
  const insights = useMemo(() => computeVaultInsights(files), [files]);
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

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    setDropRippleKey((k) => k + 1);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, '');
    }
  };

  return (
    <div className="space-y-8 mj-page-enter">
      {/* Greeting + Upload Hero */}
      <section className="space-y-5">
        <div
          className="space-y-1 mj-stagger-item"
          style={{ '--mj-delay': '30ms' } as React.CSSProperties}
        >
          <div className="text-xs font-medium text-[var(--mj-secondary)]">
            <AnimatedText mode="glow" text={skyMood} />
          </div>
          <h1 className="mj-font-display text-3xl sm:text-4xl leading-tight text-balance">
            <AnimatedText
              mode="ink"
              text={`${greeting}${ownerDisplayName ? `, ${ownerDisplayName}` : ''}!`}
              staggerMs={80}
            />
          </h1>
          <div className="text-sm sm:text-base text-[var(--mj-text-muted)] min-h-[1.6rem]">
            <AnimatedText
              mode="rotate"
              phrases={[
                'আপনার সব ফাইল এক জায়গায়, সব ডিভাইসের জন্য।',
                'সিকিউরিটি পিন সুরক্ষায় নিরাপদ আপনার ব্যক্তিগত আকাশ।',
                'ফাইল মোজাইক ভিউ, ছবি ফিল্টার ও সাহিত্যিক পাঠ্য প্রিভিউ চালু আছে।',
                'দ্রুত নোট লিখুন বা সরাসরি নতুন টেক্সট ফাইল তৈরি করুন।',
              ]}
              pauseMs={3400}
            />
          </div>
          {activeFiles.length > 0 && (
            <div className="pt-1 flex items-center gap-2 flex-wrap text-xs text-[var(--mj-text-muted)] tabular-nums">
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
                    className="text-[var(--mj-primary)] hover:underline cursor-pointer truncate max-w-[240px]"
                  >
                    সবচেয়ে বড়: {insights.largestFile.name} ({formatBytesBn(insights.largestFile.size)})
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Alive drag & drop upload hero */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`group relative overflow-hidden rounded-xl border border-dashed p-7 sm:p-10 transition-all duration-200 mj-canvas-texture mj-stagger-item ${
            dragging
              ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/12 scale-[1.01] shadow-lg'
              : 'border-[var(--mj-border)] bg-[var(--mj-surface)]/92 backdrop-blur-sm hover:border-[var(--mj-primary)]/60'
          }`}
          style={{ '--mj-delay': '80ms' } as React.CSSProperties}
        >
          {dropRippleKey > 0 && (
            <span
              key={dropRippleKey}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[var(--mj-primary)] mj-dropzone-ripple"
            />
          )}

          <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-start gap-4 max-w-xl">
              <div
                className={`relative w-12 h-12 rounded-xl bg-[var(--mj-primary)]/15 border border-[var(--mj-primary)]/30 flex items-center justify-center text-[var(--mj-primary)] shrink-0 transition-transform duration-300 ${
                  dragging ? 'scale-115 -translate-y-1' : 'group-hover:scale-105'
                }`}
              >
                <Upload className={`w-6 h-6 ${dragging ? 'mj-icon-bob' : 'mj-float-slow'}`} />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-semibold">
                  {dragging ? 'এখনই ফাইল ছেড়ে দিন' : 'ফাইল এখানে ছেড়ে দিন'}
                </h2>
                <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
                  অথবা ডিভাইস থেকে ফাইল বেছে নিন। ছবি, ভিডিও, PDF, অডিও বা যেকোনো আর্কাইভ সরাসরি আপনার ব্যক্তিগত ক্লাউডে যুক্ত হবে।
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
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
                onClick={onNewFolder}
                className="group/btn inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm font-medium hover:border-[var(--mj-primary)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <FolderPlus className="w-4 h-4 shrink-0 text-[var(--mj-secondary)] transition-transform group-hover/btn:scale-110" />
                <span>নতুন খোপ</span>
              </button>
              <button
                type="button"
                onClick={onNewTextFile}
                className="group/btn inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm font-medium hover:border-[var(--mj-accent)] hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-4 h-4 shrink-0 text-[var(--mj-accent)] transition-transform group-hover/btn:scale-110" />
                <span>টেক্সট ফাইল</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 compact animated count-up stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div
            className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1"
            style={{ '--mj-delay': `${getStaggerDelayMs(2)}ms` } as React.CSSProperties}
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
            style={{ '--mj-delay': `${getStaggerDelayMs(3)}ms` } as React.CSSProperties}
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
            style={{ '--mj-delay': `${getStaggerDelayMs(4)}ms` } as React.CSSProperties}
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
            style={{ '--mj-delay': `${getStaggerDelayMs(5)}ms` } as React.CSSProperties}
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
      </section>

      {/* Main content + side analytics column */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-8">
          {/* Aesthetic recent image gallery strip (shown when photos exist) */}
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

          {/* Recently added files */}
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
              <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-8 text-center space-y-3">
                <p className="text-sm text-[var(--mj-text-muted)]">
                  আপনার মেঘঝাঁপি এখনও খালি রয়েছে। প্রথম ফাইলটি যোগ করে ব্যক্তিগত ক্লাউড শুরু করুন।
                </p>
                <button
                  type="button"
                  onClick={onTriggerFilePicker}
                  className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-sm hover:border-[var(--mj-primary)] cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[var(--mj-primary)]" />
                  <span>প্রথম ফাইল যোগ করুন</span>
                </button>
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

          {/* Recent folders */}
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
                    onClick={async () => {
                      setCreatingStarter(true);
                      try {
                        await onCreateStarterFolders();
                      } finally {
                        setCreatingStarter(false);
                      }
                    }}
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

          {/* Favourite files */}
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

        {/* Right summary column */}
        <div className="xl:col-span-4 space-y-6">
          {/* Storage visualization */}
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
                <span className="text-xs text-[var(--mj-text-muted)]">
                  মোট {formatBytesBn(stats.quotaBytes)}
                </span>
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

            {/* Category breakdown (click to filter files) */}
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
                    <span className="text-[var(--mj-text-muted)] tabular-nums">
                      {formatBytesBn(entry.bytes)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Quick Notes summary */}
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

          {/* Recent activity */}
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

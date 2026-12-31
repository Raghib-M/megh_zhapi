import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Search,
  Sparkles,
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
  ThemeMode,
} from '../types/cloud';
import {
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatFullDateBn,
  formatNumberBn,
  formatPercentBn,
  formatRelativeTimeBn,
} from '../utils/formatBn';
import {
  getJhanpiFillLevels,
  getSkyPhase,
  pickOnThisDayMemory,
} from '../utils/skyTheme';
import { isSafeDownloadUrl } from '../utils/fileHelpers';
import { FileTypeIcon } from '../components/FileTypeIcon';
import { AlpanaCover } from '../components/AlpanaCover';
import { generateFolderAlpana } from '../utils/alpanaGenerator';
import { JhanpiVessel } from '../components/JhanpiVessel';
import { LivelyStarButton } from '../components/LivelyStarButton';
import type { SkySeason } from '../utils/gardenHelpers';

interface DashboardPageProps {
  files: FileItem[];
  folders: Folder[];
  notes: QuickNote[];
  activities: ActivityLog[];
  stats: StorageStats;
  ownerDisplayName: string;
  theme?: ThemeMode;
  onUploadFiles: (fileList: FileList | File[], targetFolderId?: string) => void;
  onTriggerFilePicker: () => void;
  onNewFolder: () => void;
  onNewTextFile: () => void;
  onCreateStarterFolders: () => Promise<void>;
  onNavigate: (section: NavSection, folderId?: string, category?: FileCategory) => void;
  onPreviewFile: (file: FileItem) => void;
  onToggleStar: (file: FileItem) => Promise<void>;
  onOpenSearch?: () => void;
  onRandomWalk?: () => void;
  skySeason?: SkySeason;
}

/**
 * নিজের আকাশ — Hybrid A + B Home:
 * - Calm airy canvas & time-of-day sky horizon band
 * - Single dominant focal point: generous search bar
 * - Recent thumbnails strip (real files only)
 * - Split calm row: one "এই দিনে" memory card + layered-water ঝাঁপি vessel
 * - Tactile woven folders strip
 */
export const DashboardPage: React.FC<DashboardPageProps> = ({
  files,
  folders,
  stats,
  ownerDisplayName,
  theme = 'dark',
  onUploadFiles,
  onTriggerFilePicker,
  onNewFolder,
  onNewTextFile,
  onCreateStarterFolders,
  onNavigate,
  onPreviewFile,
  onToggleStar,
  onOpenSearch,
  onRandomWalk,
}) => {
  const [dragging, setDragging] = useState(false);
  const [creatingStarter, setCreatingStarter] = useState(false);

  const skyPhase = useMemo(() => getSkyPhase(new Date().getHours()), []);
  const todayLabel = useMemo(() => formatFullDateBn(new Date()), []);

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const activeFolders = useMemo(() => folders.filter((f) => !f.trashed), [folders]);
  const recentFiles = useMemo(
    () =>
      [...activeFiles]
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, 6),
    [activeFiles]
  );
  const memory = useMemo(() => pickOnThisDayMemory(files), [files]);
  const waterLayers = useMemo(() => getJhanpiFillLevels(stats), [stats]);
  const previewFolders = activeFolders.slice(0, 4);

  const horizonGradient =
    theme === 'dark' ? skyPhase.darkHorizonGradient : skyPhase.lightHorizonGradient;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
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

  const renderThumb = (file: FileItem, aspectClass: string) => {
    const thumbSrc =
      file.thumbDataUrl ||
      (file.category === 'image' &&
      file.extension.toLowerCase() !== 'svg' &&
      isSafeDownloadUrl(file.downloadUrl)
        ? file.downloadUrl
        : null);
    return (
      <div
        className={`${aspectClass} w-full rounded-[10px] overflow-hidden border border-[var(--mj-border)] bg-[var(--mj-panel)] flex items-center justify-center`}
      >
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={file.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
        )}
      </div>
    );
  };

  return (
    <div
      className="relative space-y-8"
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Subtle time-of-day horizon sky wash */}
      <div
        className="-mx-4 md:-mx-7 -mt-6 px-4 md:px-7 pt-6 pb-8"
        style={{ background: horizonGradient }}
      >
        {/* Quiet greeting header + single focal search bar */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl mx-auto text-center space-y-4 pt-3 sm:pt-6 pb-2"
        >
          <p className="text-[13px] text-[var(--mj-text-muted)] tracking-wide">
            {todayLabel}
            <span className="mx-2" aria-hidden="true">·</span>
            {skyPhase.labelBn}
          </p>

          <h1 className="mj-font-display text-3xl sm:text-5xl font-semibold leading-[1.18] tracking-tight text-balance text-[var(--mj-text)]">
            {skyPhase.greetingBn}
            {ownerDisplayName ? `, ${ownerDisplayName}` : ''}
          </h1>

          <p className="text-[15px] text-[var(--mj-text-muted)] max-w-xl mx-auto leading-relaxed">
            {activeFiles.length === 0
              ? skyPhase.subtitleBn
              : `আপনার ঝাঁপিতে ${formatNumberBn(stats.totalFiles)} টি ফাইল ও ${formatNumberBn(stats.totalFolders)} টি খোপ নিরাপদে আছে।`}
          </p>

          {/* Single dominant focal point: generous calm search bar */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => (onOpenSearch ? onOpenSearch() : onNavigate('files'))}
              className="group w-full min-h-[54px] px-5 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-left flex items-center gap-3 hover:border-[var(--mj-primary)]/50 transition-colors duration-150 cursor-pointer"
              style={{ boxShadow: 'var(--mj-elev-2)' }}
              aria-label="ফাইল, খোপ বা তারিখ খুঁজুন"
            >
              <Search className="w-5 h-5 text-[var(--mj-primary)] shrink-0" />
              <span className="flex-1 text-[15px] text-[var(--mj-text-muted)] truncate">
                ফাইল, খোপ বা তারিখ খুঁজুন…
              </span>
              <kbd className="hidden sm:inline font-mono text-[11px] text-[var(--mj-text-muted)]/80 border border-[var(--mj-border)] px-2 py-0.5 rounded-[6px]">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Quiet secondary actions row (single primary upload CTA stays in top bar / mobile dock) */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onNewFolder}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm font-medium text-[var(--mj-text)] hover:border-[var(--mj-secondary)]/50 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
              <span>নতুন খোপ</span>
            </button>
            <button
              type="button"
              onClick={onNewTextFile}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)]/80 text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>নোট বা লেখা</span>
            </button>
            {onRandomWalk && activeFiles.length > 0 && (
              <button
                type="button"
                onClick={onRandomWalk}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] hover:bg-[var(--mj-surface)]/70 transition-colors duration-150 cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>হঠাৎ ভ্রমণ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent('meghjhanpi:open-prototype', { detail: 'sky' }))
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[#C9A45C]/45 text-sm text-[#C9A45C] hover:bg-[#C9A45C]/10 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <span>জামদানি ও কাঁথা প্রোটোটাইপ</span>
            </button>
          </div>
        </motion.section>
      </div>

      {/* Subtle drag-drop cue */}
      {dragging && (
        <div className="rounded-[18px] border-2 border-dashed border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/10 px-6 py-4 text-center text-sm font-medium text-[var(--mj-secondary)]">
          ছেড়ে দিন, ফাইলগুলো আপনার ঝাঁপিতে নিরাপদে রাখা হবে
        </div>
      )}

      {/* Recent thumbnails strip (only rendered when real files exist) */}
      {recentFiles.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="mj-font-display text-xl sm:text-2xl font-semibold text-[var(--mj-text)]">
              সাম্প্রতিক
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('recent')}
              className="inline-flex items-center gap-1 text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>সব দেখুন</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {recentFiles.map((file) => (
              <div key={file.id} className="group relative flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onPreviewFile(file)}
                  className="text-left space-y-2 cursor-pointer focus-visible:outline-none"
                >
                  {renderThumb(file, 'aspect-[4/3]')}
                  <div className="px-0.5 space-y-0.5">
                    <div className="text-sm font-medium truncate text-[var(--mj-text)] group-hover:text-[var(--mj-primary)] transition-colors">
                      {file.name}
                    </div>
                    <div className="text-xs text-[var(--mj-text-muted)] tabular-nums truncate">
                      {formatBytesBn(file.size)} · {formatRelativeTimeBn(file.updatedAt)}
                    </div>
                  </div>
                </button>
                <div className="absolute top-2 right-2 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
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
        </section>
      )}

      {/* Calm Split Row: Memory Card + Layered-Water ঝাঁপি Vessel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: One "এই দিনে" memory card (or serene empty welcome) */}
        <div
          className="lg:col-span-7 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 flex flex-col justify-between gap-5"
          style={{ boxShadow: 'var(--mj-elev-1)' }}
        >
          {memory ? (
            <button
              type="button"
              onClick={() => onPreviewFile(memory.file)}
              className="group text-left flex flex-col sm:flex-row gap-5 items-stretch h-full cursor-pointer"
            >
              <div className="sm:w-52 shrink-0">
                {renderThumb(memory.file, 'aspect-[4/3] sm:aspect-square')}
              </div>
              <div className="flex flex-col justify-between gap-3 min-w-0 flex-1 py-0.5">
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mj-accent)]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{memory.labelBn}</span>
                  </span>
                  <h2 className="mj-font-display text-2xl font-semibold text-[var(--mj-text)] leading-snug group-hover:text-[var(--mj-primary)] transition-colors break-words">
                    {memory.file.name}
                  </h2>
                  <p className="text-sm text-[var(--mj-text-muted)] tabular-nums">
                    {CATEGORY_LABELS_BN[memory.file.category]}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {formatFullDateBn(memory.file.capturedAt || memory.file.createdAt)}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {formatBytesBn(memory.file.size)}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mj-primary)]">
                  <span>স্মৃতিটি খুলুন</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </button>
          ) : (
            <div className="flex flex-col justify-between gap-5 h-full">
              <div className="space-y-2">
                <span className="text-xs font-medium text-[var(--mj-accent)]">
                  আপনার ব্যক্তিগত আকাশ
                </span>
                <h2 className="mj-font-display text-2xl font-semibold text-[var(--mj-text)] leading-snug">
                  এখনো কোনো ফাইল রাখা হয়নি
                </h2>
                <p className="text-[15px] text-[var(--mj-text-muted)] leading-relaxed max-w-lg">
                  ছবি, ভিডিও বা দরকারি নথি আপলোড করুন — অথবা যেকোনো ফাইল সরাসরি এই পর্দায় টেনে এনে ছেড়ে দিন।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onTriggerFilePicker}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border border-[var(--mj-primary)]/45 text-sm font-medium text-[var(--mj-primary)] hover:bg-[var(--mj-primary)]/10 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>প্রথম ফাইল যোগ করুন</span>
                </button>
                {activeFolders.length === 0 && (
                  <button
                    type="button"
                    disabled={creatingStarter}
                    onClick={() => void handleStarterClick()}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border border-[var(--mj-border)] text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-secondary)]/45 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
                    <span>{creatingStarter ? 'তৈরি হচ্ছে…' : 'প্রাথমিক খোপ তৈরি করুন'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Small translucent layered-water ঝাঁপি showing space used */}
        <button
          type="button"
          onClick={() => onNavigate('storage')}
          className="lg:col-span-5 group rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 flex items-center gap-5 text-left hover:border-[var(--mj-secondary)]/50 transition-colors duration-150 cursor-pointer"
          style={{ boxShadow: 'var(--mj-elev-1)' }}
        >
          <div className="shrink-0">
            <JhanpiVessel
              size={104}
              lidProgress={0.18}
              layers={waterLayers}
              glow={stats.usedBytes > 0}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <div className="text-xs text-[var(--mj-text-muted)]">জায়গার হিসাব</div>
              <div className="text-2xl font-semibold tabular-nums text-[var(--mj-text)] mt-0.5">
                {formatBytesBn(stats.usedBytes)}
              </div>
              <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                কোটা {formatBytesBn(stats.quotaBytes)} · {formatPercentBn(stats.usagePercent)}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[var(--mj-text-muted)]">
                  <span className="w-2 h-2 rounded-full bg-[#62D6C5] shrink-0" />
                  ছবি
                </span>
                <span className="tabular-nums text-[var(--mj-text)]">
                  {formatBytesBn(waterLayers.imageBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[var(--mj-text-muted)]">
                  <span className="w-2 h-2 rounded-full bg-[#8C9EFF] shrink-0" />
                  ভিডিও ও অডিও
                </span>
                <span className="tabular-nums text-[var(--mj-text)]">
                  {formatBytesBn(waterLayers.mediaBytes)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[var(--mj-text-muted)]">
                  <span className="w-2 h-2 rounded-full bg-[#EBC77C] shrink-0" />
                  নথি ও অন্যান্য
                </span>
                <span className="tabular-nums text-[var(--mj-text)]">
                  {formatBytesBn(waterLayers.otherBytes)}
                </span>
              </div>
            </div>
          </div>
        </button>
      </section>

      {/* Tactile woven folder strip (only when folders exist) */}
      {previewFolders.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="mj-font-display text-xl sm:text-2xl font-semibold flex items-center gap-2 text-[var(--mj-text)]">
              <FolderOpen className="w-5 h-5 text-[var(--mj-secondary)]" />
              <span>খোপ</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('folders')}
              className="inline-flex items-center gap-1 text-sm text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>সব খোপ</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {previewFolders.map((folder) => {
              const folderFiles = activeFiles.filter((f) => f.folderId === folder.id);
              const alpana = generateFolderAlpana(folder.id, folderFiles);
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => onNavigate('files', folder.id)}
                  className="group rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] overflow-hidden text-left hover:border-[var(--mj-accent)]/55 transition-colors duration-150 cursor-pointer"
                  style={{ boxShadow: 'var(--mj-elev-1)' }}
                >
                  <div className="h-1 w-full bg-[var(--mj-accent)]/25" aria-hidden="true" />
                  <div className="p-4 flex items-center gap-3.5">
                    <AlpanaCover spec={alpana} size={48} dayMode={theme === 'light'} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold truncate text-[var(--mj-text)] group-hover:text-[var(--mj-accent)] transition-colors">
                        {folder.name}
                      </div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums mt-0.5 truncate">
                        {formatNumberBn(folderFiles.length)} টি ফাইল · {alpana.ageLabelBn}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

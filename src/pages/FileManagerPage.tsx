import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FilePlus2,
  FolderInput,
  FolderPlus,
  Grid,
  Home,
  List,
  MoreVertical,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  FileCategory,
  FileItem,
  Folder,
  SortDirection,
  SortField,
  ViewMode,
} from '../types/cloud';
import {
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatDateBn,
  formatNumberBn,
} from '../utils/formatBn';
import { getFolderBreadcrumbs, isSafeDownloadUrl } from '../utils/fileHelpers';
import { filterFilesBySmartCriteria, parseSmartQuery, sortFiles } from '../utils/smartSearch';
import { FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { LivelyStarButton } from '../components/LivelyStarButton';
import { getStaggerDelayMs } from '../utils/motionHelpers';

interface FileManagerPageProps {
  mode: 'files' | 'folders' | 'recent' | 'favourites';
  currentFolderId: string;
  viewMode: ViewMode;
  files: FileItem[];
  folders: Folder[];
  onChangeViewMode: (mode: ViewMode) => void;
  onSelectFolder: (folderId: string) => void;
  onUploadFiles: (fileList: FileList | File[], targetFolderId?: string) => void;
  onTriggerFilePicker: () => void;
  onNewFolder: () => void;
  onNewTextFile?: () => void;
  onCreateStarterFolders?: () => Promise<void>;
  initialCategory?: FileCategory | 'all';
  onEditFolder: (folder: Folder) => void;
  onToggleFolderStar: (folder: Folder) => Promise<void>;
  onTrashFolder: (folder: Folder) => Promise<void>;
  onPreviewFile: (file: FileItem, contextList: FileItem[]) => void;
  onDownloadFile: (file: FileItem) => Promise<void>;
  onRenameFile: (file: FileItem, newName: string) => Promise<void>;
  onToggleFileStar: (file: FileItem) => Promise<void>;
  onMoveFiles: (fileIds: string[], targetFolderId: string) => Promise<void>;
  onTrashFiles: (fileIds: string[]) => Promise<void>;
  onCopyLink: (file: FileItem) => Promise<void>;
}

const CATEGORY_FILTERS: Array<{ value: FileCategory | 'all'; label: string }> = [
  { value: 'all', label: 'সব ধরন' },
  { value: 'image', label: 'ছবি' },
  { value: 'video', label: 'ভিডিও' },
  { value: 'document', label: 'ডকুমেন্ট' },
  { value: 'audio', label: 'অডিও' },
  { value: 'archive', label: 'আর্কাইভ' },
  { value: 'other', label: 'অন্যান্য' },
];

export const FileManagerPage: React.FC<FileManagerPageProps> = ({
  mode,
  currentFolderId,
  viewMode,
  files,
  folders,
  onChangeViewMode,
  onSelectFolder,
  onUploadFiles,
  onTriggerFilePicker,
  onNewFolder,
  onNewTextFile,
  onCreateStarterFolders,
  initialCategory = 'all',
  onEditFolder,
  onToggleFolderStar,
  onTrashFolder,
  onPreviewFile,
  onDownloadFile,
  onRenameFile,
  onToggleFileStar,
  onMoveFiles,
  onTrashFiles,
  onCopyLink,
}) => {
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FileCategory | 'all'>(initialCategory);
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  React.useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [moveTargets, setMoveTargets] = useState<string[] | null>(null);
  const [moveDestFolder, setMoveDestFolder] = useState('');
  const [draggingOver, setDraggingOver] = useState(false);

  const activeFolders = useMemo(() => folders.filter((f) => !f.trashed), [folders]);
  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);

  const breadcrumbs = useMemo(
    () => (mode === 'files' && currentFolderId ? getFolderBreadcrumbs(currentFolderId, activeFolders) : []),
    [mode, currentFolderId, activeFolders]
  );

  const visibleFolders = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (mode === 'favourites') {
      return activeFolders.filter((f) => f.starred && (!q || f.name.toLowerCase().includes(q)));
    }
    if (mode === 'recent') return [];
    if (mode === 'folders') {
      return activeFolders.filter((f) => !q || f.name.toLowerCase().includes(q));
    }
    return activeFolders.filter(
      (f) => f.parentId === currentFolderId && (!q || f.name.toLowerCase().includes(q))
    );
  }, [activeFolders, currentFolderId, mode, searchText]);

  const visibleFiles = useMemo(() => {
    if (mode === 'folders') return [];
    const parsed = parseSmartQuery(searchText);
    const mergedCriteria = {
      ...parsed,
      categories: categoryFilter !== 'all' ? [categoryFilter] : parsed.categories,
      starredOnly: mode === 'favourites' ? true : parsed.starredOnly,
      folderId: mode === 'files' && !searchText.trim() ? currentFolderId : undefined,
    };
    const filtered = filterFilesBySmartCriteria(activeFiles, activeFolders, mergedCriteria);
    const sorted = sortFiles(filtered, sortField, sortDirection);
    return mode === 'recent' ? sorted.slice(0, 40) : sorted;
  }, [activeFiles, activeFolders, categoryFilter, currentFolderId, mode, searchText, sortDirection, sortField]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    if (selectedIds.size === visibleFiles.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleFiles.map((f) => f.id)));
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameDraft.trim()) return;
    await onRenameFile(renameTarget, renameDraft.trim());
    setRenameTarget(null);
  };

  const handleConfirmMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargets || moveTargets.length === 0) return;
    await onMoveFiles(moveTargets, moveDestFolder);
    setMoveTargets(null);
    setSelectedIds(new Set());
  };

  const handleBulkDownload = async () => {
    const targets = visibleFiles.filter((f) => selectedIds.has(f.id));
    for (const file of targets) {
      await onDownloadFile(file);
    }
  };

  const titleBn =
    mode === 'folders'
      ? 'খোপ'
      : mode === 'recent'
      ? 'সাম্প্রতিক ফাইল'
      : mode === 'favourites'
      ? 'প্রিয় তালিকা'
      : 'আমার ঝাঁপি';

  return (
    <div
      className={`space-y-5 mj-fade-in min-h-[70vh] rounded-xl transition ${
        draggingOver ? 'ring-2 ring-[var(--mj-primary)] bg-[var(--mj-primary)]/5 p-2 -m-2' : ''
      }`}
      onDragOver={(e) => {
        if (mode === 'folders') return;
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        if (mode === 'folders') return;
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer.files?.length > 0) {
          onUploadFiles(e.dataTransfer.files, mode === 'files' ? currentFolderId : '');
        }
      }}
      onClick={() => openMenuId && setOpenMenuId(null)}
    >
      {/* Header + Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {mode === 'files' ? (
              <nav aria-label="খোপের পথ" className="flex items-center gap-1.5 text-sm flex-wrap">
                <button
                  type="button"
                  onClick={() => onSelectFolder('')}
                  className={`inline-flex items-center gap-1.5 hover:text-[var(--mj-primary)] transition cursor-pointer ${
                    !currentFolderId ? 'text-xl font-semibold text-[var(--mj-text)]' : 'text-[var(--mj-text-muted)]'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>আমার ঝাঁপি</span>
                </button>
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    <ChevronRight className="w-4 h-4 text-[var(--mj-text-muted)]" />
                    <button
                      type="button"
                      onClick={() => onSelectFolder(crumb.id)}
                      className={`hover:text-[var(--mj-primary)] transition cursor-pointer ${
                        idx === breadcrumbs.length - 1
                          ? 'text-xl font-semibold text-[var(--mj-text)]'
                          : 'text-[var(--mj-text-muted)]'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </nav>
            ) : (
              <h1 className="text-xl sm:text-2xl font-semibold">{titleBn}</h1>
            )}
          </div>
          <p className="text-xs text-[var(--mj-text-muted)] tabular-nums">
            {mode === 'folders'
              ? `${formatNumberBn(visibleFolders.length)} টি খোপ`
              : `${formatNumberBn(visibleFolders.length)} টি খোপ · ${formatNumberBn(visibleFiles.length)} টি ফাইল`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onNewTextFile && mode !== 'folders' && (
            <button
              type="button"
              onClick={onNewTextFile}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm hover:border-[var(--mj-accent)] transition cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4 text-[var(--mj-accent)]" />
              <span>টেক্সট ফাইল</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewFolder}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm hover:border-[var(--mj-primary)] transition cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)]" />
            <span>নতুন খোপ</span>
          </button>
          {mode !== 'folders' && (
            <button
              type="button"
              onClick={onTriggerFilePicker}
              className="mj-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:opacity-90 transition cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>ফাইল যোগ করুন</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter / Search / Sort / View toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--mj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="এই তালিকায় খুঁজুন (যেমন: PDF, ছবি)…"
            aria-label="তালিকায় খুঁজুন"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-primary)] transition"
          />
        </div>

        {mode !== 'folders' && (
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="ফাইলের ধরন ফিল্টার"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as FileCategory | 'all')}
              className="rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-3 py-2 text-xs outline-none focus:border-[var(--mj-primary)]"
            >
              {CATEGORY_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>

            <select
              aria-label="সাজানোর ধরন"
              value={`${sortField}:${sortDirection}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(':') as [SortField, SortDirection];
                setSortField(field);
                setSortDirection(dir);
              }}
              className="rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-3 py-2 text-xs outline-none focus:border-[var(--mj-primary)]"
            >
              <option value="createdAt:desc">নতুন আগে</option>
              <option value="createdAt:asc">পুরনো আগে</option>
              <option value="name:asc">নাম (ক–হ / A–Z)</option>
              <option value="size:desc">আকার (বড় আগে)</option>
              <option value="size:asc">আকার (ছোট আগে)</option>
              <option value="extension:asc">এক্সটেনশন অনুযায়ী</option>
            </select>

            <div className="inline-flex items-center p-1 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)]">
              <button
                type="button"
                onClick={() => onChangeViewMode('grid')}
                aria-label="গ্রিড ভিউ"
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)]'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                <Grid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('list')}
                aria-label="লিস্ট ভিউ"
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)]'
                    : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Category quick filter tabs */}
      {mode !== 'folders' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORY_FILTERS.map((item) => {
            const active = categoryFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setCategoryFilter(item.value)}
                className={`px-3 py-1.5 rounded-lg border text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/14 text-[var(--mj-primary)] font-medium'
                    : 'border-[var(--mj-border)] bg-[var(--mj-surface)]/80 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Multi-select bulk actions bar */}
      {selectedIds.size > 0 && (
        <div className="mj-slide-up flex items-center justify-between gap-3 flex-wrap px-4 py-2.5 rounded-xl border border-[var(--mj-primary)]/40 bg-[var(--mj-primary)]/10 text-sm">
          <div className="flex items-center gap-3">
            <span className="font-medium tabular-nums">
              {formatNumberBn(selectedIds.size)} টি ফাইল নির্বাচিত
            </span>
            <button
              type="button"
              onClick={selectAllVisible}
              className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
            >
              {selectedIds.size === visibleFiles.length ? 'নির্বাচন বাতিল' : 'সবগুলো নির্বাচন'}
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void handleBulkDownload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>নামিয়ে নিন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMoveTargets(Array.from(selectedIds));
                setMoveDestFolder(currentFolderId);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>অন্য খোপে নিন</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await onTrashFiles(Array.from(selectedIds));
                setSelectedIds(new Set());
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 text-[var(--mj-danger)] text-xs cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ফেলে রাখুন</span>
            </button>
          </div>
        </div>
      )}

      {/* Folders section */}
      {visibleFolders.length > 0 && (
        <section className="space-y-2.5">
          {mode !== 'folders' && (
            <h2 className="text-xs font-medium text-[var(--mj-text-muted)]">খোপসমূহ</h2>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {visibleFolders.map((folder, idx) => {
              const count = activeFiles.filter((f) => f.folderId === folder.id).length;
              return (
                <div
                  key={folder.id}
                  className="group mj-card-lively mj-stagger-item relative flex items-center justify-between gap-2 p-3.5 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-primary)]/50"
                  style={{ '--mj-delay': `${getStaggerDelayMs(idx, 40, 280)}ms` } as React.CSSProperties}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <FolderGlyph color={folder.color} icon={folder.icon} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{folder.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                        {formatNumberBn(count)} টি ফাইল
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <LivelyStarButton
                      starred={folder.starred}
                      size="sm"
                      label={folder.starred ? `${folder.name} প্রিয় থেকে সরান` : `${folder.name} প্রিয় করুন`}
                      onToggle={() => onToggleFolderStar(folder)}
                      className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)]"
                    />
                    <button
                      type="button"
                      onClick={() => onEditFolder(folder)}
                      aria-label={`${folder.name} সম্পাদনা করুন`}
                      className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTrashFolder(folder)}
                      aria-label={`${folder.name} ফেলে রাখুন`}
                      className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Files section */}
      {mode !== 'folders' && (
        <section className="space-y-2.5">
          {visibleFiles.length > 0 && visibleFolders.length > 0 && (
            <h2 className="text-xs font-medium text-[var(--mj-text-muted)]">ফাইলসমূহ</h2>
          )}

          {visibleFiles.length === 0 ? (
            visibleFolders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-4">
                <p className="text-sm text-[var(--mj-text-muted)]">
                  {searchText.trim()
                    ? 'এই খোঁজের সাথে মেলে এমন কোনো ফাইল পাওয়া যায়নি।'
                    : mode === 'favourites'
                    ? 'এখনও কোনো ফাইল বা খোপ প্রিয় তালিকায় যোগ করা হয়নি।'
                    : 'এই খোপে এখনও কোনো ফাইল নেই। ফাইল টেনে এনে ছেড়ে দিন অথবা নিচের বোতামে ক্লিক করুন।'}
                </p>
                {!searchText.trim() && mode !== 'favourites' && (
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>ফাইল যোগ করুন</span>
                    </button>
                    {onNewTextFile && (
                      <button
                        type="button"
                        onClick={onNewTextFile}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm hover:border-[var(--mj-accent)] cursor-pointer"
                      >
                        <FilePlus2 className="w-4 h-4 text-[var(--mj-accent)]" />
                        <span>টেক্সট ফাইল</span>
                      </button>
                    )}
                    {onCreateStarterFolders && activeFolders.length === 0 && (
                      <button
                        type="button"
                        onClick={() => void onCreateStarterFolders()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-secondary)]/35 bg-[var(--mj-secondary)]/10 text-sm text-[var(--mj-secondary)] cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>নমুনা খোপ সাজান</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : null
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {visibleFiles.map((file, idx) => {
                const isSelected = selectedIds.has(file.id);
                const showThumb =
                  file.category === 'image' &&
                  file.extension.toLowerCase() !== 'svg' &&
                  isSafeDownloadUrl(file.downloadUrl);

                return (
                  <div
                    key={file.id}
                    className={`group mj-card-lively mj-stagger-item relative rounded-xl border bg-[var(--mj-surface)]/95 overflow-hidden ${
                      isSelected
                        ? 'border-[var(--mj-primary)] ring-1 ring-[var(--mj-primary)]/40'
                        : 'border-[var(--mj-border)] hover:border-[var(--mj-primary)]/50'
                    }`}
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 35, 320)}ms` } as React.CSSProperties}
                  >
                    {/* Thumbnail / icon stage */}
                    <button
                      type="button"
                      onClick={() => onPreviewFile(file, visibleFiles)}
                      className="w-full aspect-[4/3] bg-[var(--mj-bg)] flex items-center justify-center overflow-hidden cursor-pointer relative"
                    >
                      {showThumb ? (
                        <img
                          src={file.downloadUrl}
                          alt={file.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-2">
                          <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                        </div>
                      )}
                    </button>

                    {/* Selection checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(file.id);
                      }}
                      aria-label={`${file.name} নির্বাচন করুন`}
                      className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[#0C1220]'
                          : 'bg-[var(--mj-surface)]/85 border-[var(--mj-border)] opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </button>

                    {/* Star indicator */}
                    <LivelyStarButton
                      starred={file.starred}
                      size="sm"
                      label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                      onToggle={() => onToggleFileStar(file)}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-md bg-[var(--mj-surface)]/85 border border-[var(--mj-border)]/70 hover:bg-[var(--mj-elevated)] backdrop-blur-sm"
                    />

                    {/* Meta + context menu */}
                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewFile(file, visibleFiles)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="text-sm font-medium truncate" title={file.name}>
                          {file.name}
                        </div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {formatBytesBn(file.size)}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {file.extension ? file.extension.toUpperCase() : CATEGORY_LABELS_BN[file.category]}
                        </div>
                        {file.tags.length > 0 && (
                          <div className="text-[11px] text-[var(--mj-secondary)] truncate mt-0.5">
                            {file.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                          </div>
                        )}
                      </button>

                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label={`${file.name} মেনু`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(openMenuId === file.id ? null : file.id);
                          }}
                          className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {openMenuId === file.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mj-menu-pop absolute right-0 bottom-9 z-30 w-44 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] shadow-xl py-1 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onDownloadFile(file);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--mj-elevated)] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>নামিয়ে নিন</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenameTarget(file);
                                setRenameDraft(file.name);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--mj-elevated)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>নাম বদলান</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setMoveTargets([file.id]);
                                setMoveDestFolder(file.folderId);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--mj-elevated)] cursor-pointer"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                              <span>অন্য খোপে নিন</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onCopyLink(file);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--mj-elevated)] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>লিংক কপি করুন</span>
                            </button>
                            <div className="my-1 border-t border-[var(--mj-border)]" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onTrashFiles([file.id]);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ফেলে রাখুন</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* List view */
            <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[var(--mj-border)] text-xs text-[var(--mj-text-muted)]">
                    <th className="w-10 px-3 py-3 text-left">
                      <button
                        type="button"
                        onClick={selectAllVisible}
                        aria-label="সবগুলো নির্বাচন করুন"
                        className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                          selectedIds.size === visibleFiles.length && visibleFiles.length > 0
                            ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[#0C1220]'
                            : 'border-[var(--mj-border)]'
                        }`}
                      >
                        {selectedIds.size === visibleFiles.length && visibleFiles.length > 0 && (
                          <Check className="w-3 h-3" />
                        )}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-left font-medium">ফাইলের নাম</th>
                    <th className="px-3 py-3 text-left font-medium">ধরন</th>
                    <th className="px-3 py-3 text-right font-medium">আকার</th>
                    <th className="px-3 py-3 text-left font-medium">আপলোডের তারিখ</th>
                    <th className="px-3 py-3 text-right font-medium">কাজ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mj-border)]/70">
                  {visibleFiles.map((file) => {
                    const isSelected = selectedIds.has(file.id);
                    return (
                      <tr
                        key={file.id}
                        className={`hover:bg-[var(--mj-elevated)]/55 transition ${
                          isSelected ? 'bg-[var(--mj-primary)]/8' : ''
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleSelect(file.id)}
                            aria-label={`${file.name} নির্বাচন করুন`}
                            className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[#0C1220]'
                                : 'border-[var(--mj-border)]'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" />}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file, visibleFiles)}
                            className="flex items-center gap-3 text-left max-w-[320px] cursor-pointer"
                          >
                            <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                            <span className="font-medium truncate">{file.name}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[var(--mj-text-muted)]">
                          {CATEGORY_LABELS_BN[file.category]}
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--mj-text-muted)]">
                          {formatBytesBn(file.size)}
                        </td>
                        <td className="px-3 py-2.5 text-xs tabular-nums text-[var(--mj-text-muted)]">
                          {formatDateBn(file.createdAt)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => void onToggleFileStar(file)}
                              aria-label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                              className="p-1.5 rounded hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] cursor-pointer"
                            >
                              <Star className={`w-3.5 h-3.5 ${file.starred ? 'fill-[var(--mj-accent)] text-[var(--mj-accent)]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDownloadFile(file)}
                              aria-label={`${file.name} নামিয়ে নিন`}
                              className="p-1.5 rounded hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(file);
                                setRenameDraft(file.name);
                              }}
                              aria-label={`${file.name} নাম বদলান`}
                              className="p-1.5 rounded hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onTrashFiles([file.id])}
                              aria-label={`${file.name} ফেলে রাখুন`}
                              className="p-1.5 rounded hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 mj-backdrop-in">
          <form
            onSubmit={(e) => void handleConfirmRename(e)}
            className="mj-modal-in w-full max-w-sm rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-semibold">ফাইলের নাম পরিবর্তন করুন</h3>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={255}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Move Modal */}
      {moveTargets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 mj-backdrop-in">
          <form
            onSubmit={(e) => void handleConfirmMove(e)}
            className="mj-modal-in w-full max-w-sm rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-semibold">
              {formatNumberBn(moveTargets.length)} টি ফাইল কোন খোপে নেবেন?
            </h3>
            <select
              value={moveDestFolder}
              onChange={(e) => setMoveDestFolder(e.target.value)}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            >
              <option value="">মূল ঝাঁপি (সর্বোচ্চ স্তর)</option>
              {activeFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveTargets(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
              >
                এখানে সরান
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

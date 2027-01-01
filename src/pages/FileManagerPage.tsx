import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  Check,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FolderInput,
  FolderPlus,
  FolderUp,
  Grid,
  HardDriveDownload,
  Home,
  Info,
  LayoutDashboard,
  List,
  MoreVertical,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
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
  formatDateTimeBn,
  formatNumberBn,
} from '../utils/formatBn';
import type { StorageAccountItem } from '../services/vaultApi';
import { getFolderBreadcrumbs, isSafeDownloadUrl } from '../utils/fileHelpers';
import { filterFilesBySmartCriteria, parseSmartQuery, sortFiles } from '../utils/smartSearch';
import { extractTopTags, matchesSmartLens, type SmartLensId } from '../utils/previewHelpers';
import { FileTypeIcon } from '../components/FileTypeIcon';
import { AlpanaCover } from '../components/AlpanaCover';
import { describeAlpanaBn, generateFolderAlpana } from '../utils/alpanaGenerator';
import { FOLDER_COLOR_CLASSES } from '../components/FolderGlyph';
import { LivelyStarButton } from '../components/LivelyStarButton';
import { getStaggerDelayMs } from '../utils/motionHelpers';

interface FileManagerPageProps {
  mode: 'files' | 'folders' | 'recent' | 'favourites';
  currentFolderId: string;
  viewMode: ViewMode;
  files: FileItem[];
  folders: Folder[];
  storageAccounts?: StorageAccountItem[];
  dayMode?: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onSelectFolder: (folderId: string) => void;
  onUploadFiles: (fileList: FileList | File[], targetFolderId?: string) => void;
  onTriggerFilePicker: () => void;
  onTriggerFolderPicker?: () => void;
  onNewFolder: () => void;
  onNewTextFile?: () => void;
  onCreateStarterFolders?: () => Promise<void>;
  initialCategory?: FileCategory | 'all';
  onEditFolder: (folder: Folder) => void;
  onToggleFolderStar: (folder: Folder) => Promise<void>;
  onTrashFolder: (folder: Folder) => Promise<void>;
  onPreviewFile: (file: FileItem, contextList: FileItem[]) => void;
  onDownloadFile: (file: FileItem) => Promise<void>;
  onDownloadZip?: (files: FileItem[], zipName: string) => Promise<void>;
  onDownloadFolderZip?: (folder: Folder) => Promise<void>;
  onRenameFile: (file: FileItem, newName: string) => Promise<void>;
  onToggleFileStar: (file: FileItem) => Promise<void>;
  onToggleOfflinePin?: (file: FileItem) => Promise<void>;
  onPinAllFavouritesOffline?: () => Promise<void>;
  onMoveFiles: (fileIds: string[], targetFolderId: string) => Promise<void>;
  onTrashFiles: (fileIds: string[]) => Promise<void>;
  onCopyLink: (file: FileItem) => Promise<void>;
}

const CATEGORY_FILTERS: Array<{ value: FileCategory | 'all'; label: string }> = [
  { value: 'all', label: 'সব' },
  { value: 'image', label: 'ছবি' },
  { value: 'video', label: 'ভিডিও' },
  { value: 'document', label: 'ডকুমেন্ট' },
  { value: 'audio', label: 'অডিও' },
  { value: 'archive', label: 'আর্কাইভ' },
];

const SMART_LENSES: Array<{ value: SmartLensId; label: string }> = [
  { value: 'all', label: 'সব' },
  { value: 'starred', label: 'প্রিয়' },
  { value: 'recent7', label: 'গত ৭ দিন' },
  { value: 'large', label: 'বড় ফাইল' },
  { value: 'tagged', label: 'ট্যাগযুক্ত' },
];

const MOSAIC_SURFACE_GRADIENTS: Record<FileCategory, string> = {
  image: 'from-[#8EA2FF]/18 via-[#7EF0D4]/10 to-transparent',
  video: 'from-[#F2C66D]/18 via-[#E58A9E]/8 to-transparent',
  document: 'from-[#8EA2FF]/16 via-transparent to-[#7EF0D4]/10',
  audio: 'from-[#7EF0D4]/20 via-[#8EA2FF]/10 to-transparent',
  archive: 'from-[#F2C66D]/18 via-transparent to-[#94A3C4]/12',
  other: 'from-[#94A3C4]/16 via-transparent to-[#8EA2FF]/8',
};

export const FileManagerPage: React.FC<FileManagerPageProps> = ({
  mode,
  currentFolderId,
  viewMode,
  files,
  folders,
  storageAccounts = [],
  dayMode = false,
  onChangeViewMode,
  onSelectFolder,
  onUploadFiles,
  onTriggerFilePicker,
  onTriggerFolderPicker,
  onNewFolder,
  onNewTextFile,
  onCreateStarterFolders,
  initialCategory = 'all',
  onEditFolder,
  onToggleFolderStar,
  onTrashFolder,
  onPreviewFile,
  onDownloadFile,
  onDownloadZip,
  onDownloadFolderZip,
  onRenameFile,
  onToggleFileStar,
  onToggleOfflinePin,
  onPinAllFavouritesOffline,
  onMoveFiles,
  onTrashFiles,
  onCopyLink,
}) => {
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FileCategory | 'all'>(initialCategory);
  const [storageFilter, setStorageFilter] = useState<string>('all');
  const [smartLens, setSmartLens] = useState<SmartLensId>('all');
  const [activeTag, setActiveTag] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const storageAccountMap = useMemo(() => {
    const map = new Map<string, StorageAccountItem>();
    for (const a of storageAccounts) map.set(a.id, a);
    return map;
  }, [storageAccounts]);

  const getStorageBadgeLabel = (file: FileItem): string | null => {
    const sid = file.storageId || (file.storagePath.startsWith('gdrive:') ? '' : 'acct_primary_b2');
    const acct = sid ? storageAccountMap.get(sid) : undefined;
    if (acct) {
      switch (acct.provider) {
        case 'google_drive':
          return 'Drive';
        case 'cloudflare_r2':
          return 'R2';
        case 'mega_s4':
          return 'MEGA S4';
        case 'custom_s3':
          return 'S3';
        default:
          return 'B2';
      }
    }
    if (file.storagePath.startsWith('gdrive:')) return 'Drive';
    if (storageAccounts.length > 0) return 'B2';
    return null;
  };

  React.useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [sheetFile, setSheetFile] = useState<FileItem | null>(null);
  const [detailsFileId, setDetailsFileId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [moveTargets, setMoveTargets] = useState<string[] | null>(null);
  const [moveDestFolder, setMoveDestFolder] = useState('');
  const [draggingOver, setDraggingOver] = useState(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  const activeFolders = useMemo(() => folders.filter((f) => !f.trashed), [folders]);
  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);

  const filesByFolder = useMemo(() => {
    const map = new Map<string, FileItem[]>();
    for (const file of activeFiles) {
      if (!file.folderId) continue;
      const list = map.get(file.folderId);
      if (list) list.push(file);
      else map.set(file.folderId, [file]);
    }
    return map;
  }, [activeFiles]);

  const currentFolder = useMemo(
    () => (mode === 'files' && currentFolderId ? activeFolders.find((f) => f.id === currentFolderId) || null : null),
    [activeFolders, currentFolderId, mode]
  );

  const currentFolderAlpana = useMemo(
    () =>
      currentFolder
        ? generateFolderAlpana(currentFolder.id, filesByFolder.get(currentFolder.id) ?? [])
        : null,
    [currentFolder, filesByFolder]
  );

  const topTags = useMemo(() => extractTopTags(activeFiles, 10), [activeFiles]);
  const detailsFile = useMemo(
    () => (detailsFileId ? activeFiles.find((f) => f.id === detailsFileId) || null : null),
    [activeFiles, detailsFileId]
  );

  const getThumbSrc = (file: FileItem): string | null => {
    if (file.thumbDataUrl) return file.thumbDataUrl;
    if (
      file.category === 'image' &&
      file.extension.toLowerCase() !== 'svg' &&
      isSafeDownloadUrl(file.downloadUrl)
    ) {
      return file.downloadUrl || null;
    }
    return null;
  };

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
    const hasGlobalFilter = Boolean(searchText.trim() || activeTag || smartLens !== 'all');
    const mergedCriteria = {
      ...parsed,
      categories: categoryFilter !== 'all' ? [categoryFilter] : parsed.categories,
      starredOnly: mode === 'favourites' ? true : parsed.starredOnly,
      folderId: mode === 'files' && !hasGlobalFilter ? currentFolderId : undefined,
    };
    const nowMs = Date.now();
    const filtered = filterFilesBySmartCriteria(activeFiles, activeFolders, mergedCriteria).filter((f) => {
      if (!matchesSmartLens(f, smartLens, nowMs)) return false;
      if (activeTag && !(f.tags || []).includes(activeTag)) return false;
      if (storageFilter !== 'all') {
        const sid = f.storageId || 'acct_primary_b2';
        if (sid !== storageFilter) return false;
      }
      return true;
    });
    const sorted = sortFiles(filtered, sortField, sortDirection);
    return mode === 'recent' ? sorted.slice(0, 40) : sorted;
  }, [activeFiles, activeFolders, activeTag, categoryFilter, currentFolderId, mode, searchText, smartLens, sortDirection, sortField, storageFilter]);

  const hasAnyFilter = Boolean(searchText.trim() || categoryFilter !== 'all' || storageFilter !== 'all' || smartLens !== 'all' || activeTag);

  const resetAllFilters = () => {
    setSearchText('');
    setCategoryFilter('all');
    setStorageFilter('all');
    setSmartLens('all');
    setActiveTag('');
  };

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

  const toggleColumnSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' || field === 'extension' ? 'asc' : 'desc');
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

  const handleBulkStar = async () => {
    const targets = visibleFiles.filter((f) => selectedIds.has(f.id));
    const allStarred = targets.length > 0 && targets.every((f) => f.starred);
    for (const file of targets) {
      if (allStarred || !file.starred) {
        await onToggleFileStar(file);
      }
    }
    setSelectedIds(new Set());
  };

  const handleFolderDrop = async (e: React.DragEvent, folderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolderId(null);
    setDraggingOver(false);

    const draggedFileId = e.dataTransfer.getData('application/x-meghjhanpi-file');
    if (draggedFileId) {
      const ids = selectedIds.has(draggedFileId) ? Array.from(selectedIds) : [draggedFileId];
      await onMoveFiles(ids, folderId);
      setSelectedIds(new Set());
      return;
    }
    if (e.dataTransfer.files?.length > 0) {
      onUploadFiles(e.dataTransfer.files, folderId);
    }
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 5;
    const ry = (px - 0.5) * 6;
    e.currentTarget.style.setProperty('--mx', `${px * 100}%`);
    e.currentTarget.style.setProperty('--my', `${py * 100}%`);
    e.currentTarget.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
  };

  const handleCardMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.transform = '';
  };

  const titleBn =
    mode === 'folders'
      ? 'খোপসমূহ'
      : mode === 'recent'
      ? 'সাম্প্রতিক'
      : mode === 'favourites'
      ? 'প্রিয় সংগ্রহ'
      : 'আমার ঝাঁপি';

  const openFileMenu = (e: React.MouseEvent, file: FileItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.innerWidth < 640) {
      setSheetFile(file);
    } else {
      setOpenMenuId(openMenuId === file.id ? null : file.id);
    }
  };

  const renderContextMenu = (file: FileItem) => (
    <div
      onClick={(e) => e.stopPropagation()}
      className="mj-menu-pop absolute right-0 bottom-10 z-30 w-48 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl shadow-[0_24px_56px_-16px_rgba(0,0,0,0.6)] p-1.5 text-xs space-y-0.5"
    >
      <button
        type="button"
        onClick={() => {
          setOpenMenuId(null);
          onPreviewFile(file, visibleFiles);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] hover:bg-[var(--mj-elevated)] cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
        <span>প্রিভিউ দেখুন</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setOpenMenuId(null);
          setDetailsFileId(file.id);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] hover:bg-[var(--mj-elevated)] cursor-pointer"
      >
        <Info className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
        <span>তথ্য দেখুন</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setOpenMenuId(null);
          void onDownloadFile(file);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
        <span>নামিয়ে নিন</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setOpenMenuId(null);
          void onToggleFileStar(file);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
      >
        <Star className={`w-3.5 h-3.5 text-[var(--mj-accent)] ${file.starred ? 'fill-[var(--mj-accent)]' : ''}`} />
        <span>{file.starred ? 'প্রিয় থেকে সরান' : 'প্রিয় করুন'}</span>
      </button>
      {onToggleOfflinePin && (
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            void onToggleOfflinePin(file);
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
        >
          <HardDriveDownload
            className={`w-3.5 h-3.5 ${file.offlinePinned ? 'text-[var(--mj-secondary)]' : ''}`}
          />
          <span>{file.offlinePinned ? 'অফলাইনে সংরক্ষিত' : 'অফলাইনে রাখুন'}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setOpenMenuId(null);
          setRenameTarget(file);
          setRenameDraft(file.name);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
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
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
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
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--mj-elevated)] cursor-pointer"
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
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/12 cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>ফেলে রাখুন</span>
      </button>
    </div>
  );

  return (
    <div
      className={`space-y-6 min-h-[70vh] rounded-3xl transition ${
        draggingOver && !dragOverFolderId ? 'ring-2 ring-[var(--mj-secondary)] bg-[var(--mj-secondary)]/5 p-2 -m-2' : ''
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
        setDragOverFolderId(null);
        if (e.dataTransfer.files?.length > 0) {
          onUploadFiles(e.dataTransfer.files, mode === 'files' ? currentFolderId : '');
        }
      }}
      onClick={() => openMenuId && setOpenMenuId(null)}
    >
      {/* Editorial Header + Breadcrumbs + Open Folder আলপনা Medallion */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {currentFolderAlpana && (
            <AlpanaCover
              spec={currentFolderAlpana}
              size={64}
              dayMode={dayMode}
              className="hidden sm:block mt-0.5"
            />
          )}
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {mode === 'files' ? (
                <nav aria-label="খোপের পথ" className="flex items-center gap-1.5 text-sm flex-wrap">
                  <button
                    type="button"
                    onClick={() => onSelectFolder('')}
                    className={`inline-flex items-center gap-2 hover:text-[var(--mj-primary)] transition cursor-pointer ${
                      !currentFolderId
                        ? 'mj-font-display text-3xl sm:text-4xl font-bold text-[var(--mj-text)] leading-tight'
                        : 'text-[var(--mj-text-muted)]'
                    }`}
                  >
                    <Home className="w-4 h-4 shrink-0" />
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
                            ? 'mj-font-display text-2xl sm:text-3xl font-bold text-[var(--mj-text)] leading-tight'
                            : 'text-[var(--mj-text-muted)]'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))}
                </nav>
              ) : (
                <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">
                  {titleBn}
                </h1>
              )}
            </div>
            <p className="text-xs text-[var(--mj-text-muted)] tabular-nums">
              {mode === 'folders'
                ? `${formatNumberBn(visibleFolders.length)} টি খোপ`
                : `${formatNumberBn(visibleFolders.length)} টি খোপ · ${formatNumberBn(visibleFiles.length)} টি ফাইল`}
              {currentFolderAlpana && !currentFolderAlpana.isEmpty && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{describeAlpanaBn(currentFolderAlpana)}</span>
                </>
              )}
              {visibleFolders.length > 0 && mode !== 'folders' && (
                <>
                  <span className="mx-1.5 hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline">ফাইল টেনে খোপের ওপর ছেড়ে সরাতে পারবেন</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {mode === 'favourites' &&
            onPinAllFavouritesOffline &&
            activeFiles.some((f) => f.starred && !f.offlinePinned) && (
              <button
                type="button"
                onClick={() => void onPinAllFavouritesOffline()}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--mj-secondary)]/40 bg-[var(--mj-secondary)]/10 text-[var(--mj-secondary)] text-xs sm:text-sm font-medium hover:bg-[var(--mj-secondary)]/18 transition cursor-pointer whitespace-nowrap"
              >
                <HardDriveDownload className="w-4 h-4" />
                <span>সব প্রিয় অফলাইনে রাখুন</span>
              </button>
            )}
          {onNewTextFile && mode !== 'folders' && (
            <button
              type="button"
              onClick={onNewTextFile}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs sm:text-sm hover:border-[var(--mj-accent)]/55 transition cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4 text-[var(--mj-accent)]" />
              <span>টেক্সট ফাইল</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewFolder}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs sm:text-sm hover:border-[var(--mj-secondary)]/55 transition cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)]" />
            <span>নতুন খোপ</span>
          </button>
          {onTriggerFolderPicker && mode !== 'folders' && mode !== 'favourites' && (
            <button
              type="button"
              onClick={onTriggerFolderPicker}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs sm:text-sm hover:border-[var(--mj-primary)]/50 transition cursor-pointer whitespace-nowrap"
            >
              <FolderUp className="w-4 h-4 text-[var(--mj-primary)]" />
              <span>ফোল্ডার আপলোড</span>
            </button>
          )}
          {mode !== 'folders' && (
            <button
              type="button"
              onClick={onTriggerFilePicker}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] border border-[var(--mj-primary)]/45 bg-[var(--mj-primary)]/10 text-[var(--mj-primary)] text-xs sm:text-sm font-medium hover:bg-[var(--mj-primary)]/18 transition cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>ফাইল যোগ করুন</span>
            </button>
          )}
        </div>
      </div>

      {/* Sticky Glass Toolbar */}
      <div className="sticky top-[74px] z-20 rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/88 backdrop-blur-xl p-2.5 sm:p-3 space-y-2.5 shadow-[0_14px_34px_-22px_rgba(7,11,20,0.5)]">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--mj-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="খুঁজুন… (যেমন: PDF, প্রিয় ছবি, বড়)"
              aria-label="তালিকায় খুঁজুন"
              className="w-full min-h-[40px] pl-10 pr-3 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)]/85 text-sm outline-none focus:border-[var(--mj-primary)] transition"
            />
          </div>

          {mode !== 'folders' && (
            <div className="flex items-center gap-2 flex-wrap">
              {storageAccounts.length > 0 && (
                <select
                  aria-label="স্টোরেজ অ্যাকাউন্ট ফিল্টার"
                  value={storageFilter}
                  onChange={(e) => setStorageFilter(e.target.value)}
                  className="min-h-[40px] rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)]/85 px-3 py-2 text-xs outline-none focus:border-[var(--mj-primary)] cursor-pointer max-w-[180px]"
                >
                  <option value="all">সব স্টোরেজ</option>
                  {storageAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="সাজানোর ধরন"
                value={`${sortField}:${sortDirection}`}
                onChange={(e) => {
                  const [field, dir] = e.target.value.split(':') as [SortField, SortDirection];
                  setSortField(field);
                  setSortDirection(dir);
                }}
                className="min-h-[40px] rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)]/85 px-3.5 py-2 text-xs outline-none focus:border-[var(--mj-primary)] cursor-pointer"
              >
                <option value="createdAt:desc">নতুন আগে</option>
                <option value="createdAt:asc">পুরনো আগে</option>
                <option value="name:asc">নাম (ক–হ / A–Z)</option>
                <option value="size:desc">আকার (বড় আগে)</option>
                <option value="size:asc">আকার (ছোট আগে)</option>
                <option value="extension:asc">এক্সটেনশন অনুযায়ী</option>
              </select>

              {/* Animated Grid / Mosaic / List toggle */}
              <div
                role="group"
                aria-label="দেখার ধরন"
                className="inline-flex items-center p-1 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)]/80"
              >
                {([
                  { id: 'grid', label: 'গ্রিড ভিউ', Icon: Grid },
                  { id: 'mosaic', label: 'মোজাইক গ্যালারি', Icon: LayoutDashboard },
                  { id: 'list', label: 'লিস্ট ভিউ', Icon: List },
                ] as const).map(({ id, label, Icon }) => {
                  const active = viewMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeViewMode(id)}
                      aria-label={label}
                      title={label}
                      className={`relative min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[8px] transition cursor-pointer ${
                        active ? 'text-[var(--mj-primary)]' : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="mj-view-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                          className="absolute inset-0 rounded-[8px] bg-[var(--mj-primary)]/18 border border-[var(--mj-primary)]/30"
                        />
                      )}
                      <Icon className="relative z-10 w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Filter Chips */}
        {mode !== 'folders' && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_FILTERS.map((item) => {
                const active = categoryFilter === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setCategoryFilter(item.value)}
                    className={`min-h-[32px] px-3 rounded-[10px] text-xs transition cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-[var(--mj-primary)]/18 border-[var(--mj-primary)]/40 text-[var(--mj-primary)] font-semibold'
                        : 'border-transparent text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              <span className="h-4 w-px bg-[var(--mj-border)] mx-1 shrink-0" aria-hidden="true" />

              {SMART_LENSES.slice(1).map((lens) => {
                const active = smartLens === lens.value;
                return (
                  <button
                    key={lens.value}
                    type="button"
                    onClick={() => setSmartLens(active ? 'all' : lens.value)}
                    className={`min-h-[32px] px-3 rounded-[10px] text-xs transition cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-[var(--mj-secondary)]/16 border-[var(--mj-secondary)]/40 text-[var(--mj-secondary)] font-semibold'
                        : 'border-transparent text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/60'
                    }`}
                  >
                    {lens.label}
                  </button>
                );
              })}
            </div>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] transition cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ফিল্টার মুছুন</span>
              </button>
            )}
          </div>
        )}

        {mode !== 'folders' && topTags.length > 0 && (
          <div className="flex items-center gap-3 overflow-x-auto pt-1 border-t border-[var(--mj-border)]/50 text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--mj-text-muted)] shrink-0">
              <Tag className="w-3 h-3 text-[var(--mj-secondary)]" />
              <span>ট্যাগ:</span>
            </span>
            {topTags.map(({ tag, count }) => {
              const selected = activeTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(selected ? '' : tag)}
                  className={`transition cursor-pointer whitespace-nowrap shrink-0 ${
                    selected
                      ? 'text-[var(--mj-secondary)] font-semibold underline underline-offset-4'
                      : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  #{tag} ({formatNumberBn(count)})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Woven Folder Cards (খোপ) */}
      {visibleFolders.length > 0 && (
        <section className="space-y-3">
          {mode !== 'folders' && (
            <h2 className="text-xs font-medium text-[var(--mj-text-muted)] px-1">খোপসমূহ</h2>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {visibleFolders.map((folder, idx) => {
              const folderFiles = filesByFolder.get(folder.id) ?? [];
              const count = folderFiles.length;
              const alpana = generateFolderAlpana(folder.id, folderFiles);
              const isDropTarget = dragOverFolderId === folder.id;
              const palette = FOLDER_COLOR_CLASSES[folder.color] || FOLDER_COLOR_CLASSES.indigo;

              return (
                <div
                  key={folder.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverFolderId(folder.id);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    setDragOverFolderId((prev) => (prev === folder.id ? null : prev));
                  }}
                  onDrop={(e) => void handleFolderDrop(e, folder.id)}
                  className={`group mj-stagger-item relative flex flex-col justify-between gap-3 rounded-[18px] border overflow-hidden transition ${
                    isDropTarget
                      ? 'border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/12 ring-2 ring-[var(--mj-secondary)]/35 scale-[1.02]'
                      : 'border-[var(--mj-border)] bg-[var(--mj-surface)] hover:border-[var(--mj-accent)]/55'
                  }`}
                  style={{ '--mj-delay': `${getStaggerDelayMs(idx, 36, 260)}ms` } as React.CSSProperties}
                >
                  {/* Tactile woven band on top */}
                  <div className="h-1.5 w-full mj-weave-strip relative" aria-hidden="true">
                    <span
                      className="absolute inset-0 opacity-35"
                      style={{ backgroundColor: palette.hex }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className="flex items-start gap-3.5 min-w-0 w-full text-left cursor-pointer px-4 pt-1"
                  >
                    <AlpanaCover spec={alpana} size={48} dayMode={dayMode} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-sm font-semibold truncate">{folder.name}</div>
                      {folder.description && (
                        <p className="text-[11px] text-[var(--mj-text-muted)] line-clamp-1">
                          {folder.description}
                        </p>
                      )}
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums pt-0.5">
                        {isDropTarget
                          ? 'এখানে ছেড়ে দিন'
                          : `${formatNumberBn(count)} টি ফাইল · ${alpana.ageLabelBn}`}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center justify-end gap-0.5 px-4 py-2 border-t border-[var(--mj-border)]/45">
                    {onDownloadFolderZip && count > 0 && (
                      <button
                        type="button"
                        onClick={() => void onDownloadFolderZip(folder)}
                        aria-label={`${folder.name} ZIP নামিয়ে নিন`}
                        title="ZIP নামিয়ে নিন"
                        className="p-1.5 rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <LivelyStarButton
                      starred={folder.starred}
                      size="sm"
                      label={folder.starred ? `${folder.name} প্রিয় থেকে সরান` : `${folder.name} প্রিয় করুন`}
                      onToggle={() => onToggleFolderStar(folder)}
                      className="p-1.5 rounded-[10px] hover:bg-[var(--mj-elevated)]"
                    />
                    <button
                      type="button"
                      onClick={() => onEditFolder(folder)}
                      aria-label={`${folder.name} সম্পাদনা করুন`}
                      className="p-1.5 rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTrashFolder(folder)}
                      aria-label={`${folder.name} ফেলে রাখুন`}
                      className="p-1.5 rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer"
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
        <section className="space-y-3">
          {visibleFiles.length > 0 && visibleFolders.length > 0 && (
            <h2 className="text-xs font-medium text-[var(--mj-text-muted)] px-1">ফাইলসমূহ</h2>
          )}

          {visibleFiles.length === 0 ? (
            visibleFolders.length === 0 ? (
              <div className="rounded-[26px] border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-4">
                <p className="mj-font-display text-xl font-bold text-[var(--mj-text)]">
                  {hasAnyFilter
                    ? 'এই খোঁজের সাথে মেলে এমন কোনো ফাইল নেই'
                    : mode === 'favourites'
                    ? 'আপনার প্রিয় সংগ্রহ এখনো খালি'
                    : 'এই খোপে এখনো কোনো ফাইল জমা হয়নি'}
                </p>
                <p className="text-xs text-[var(--mj-text-muted)] max-w-md mx-auto">
                  {hasAnyFilter
                    ? 'ফিল্টারগুলো মুছে দেখুন অথবা অন্য কোনো শব্দ লিখে খুঁজুন।'
                    : 'যেকোনো ফাইল টেনে এনে ছেড়ে দিন অথবা নিচের বোতামে ক্লিক করে শুরু করুন।'}
                </p>
                {hasAnyFilter ? (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm hover:border-[var(--mj-primary)] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>সব ফিল্টার মুছুন</span>
                  </button>
                ) : mode !== 'favourites' ? (
                  <div className="flex items-center justify-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>ফাইল যোগ করুন</span>
                    </button>
                    {onNewTextFile && (
                      <button
                        type="button"
                        onClick={onNewTextFile}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm hover:border-[var(--mj-accent)] cursor-pointer"
                      >
                        <FilePlus2 className="w-4 h-4 text-[var(--mj-accent)]" />
                        <span>টেক্সট ফাইল</span>
                      </button>
                    )}
                    {onCreateStarterFolders && activeFolders.length === 0 && (
                      <button
                        type="button"
                        onClick={() => void onCreateStarterFolders()}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--mj-secondary)]/35 bg-[var(--mj-secondary)]/10 text-sm text-[var(--mj-secondary)] cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>নমুনা খোপ সাজান</span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null
          ) : viewMode === 'grid' ? (
            /* Photo-Print Grid with 3D Hover Tilt & Shine Sweep */
            <motion.div
              layout
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
            >
              {visibleFiles.map((file, idx) => {
                const isSelected = selectedIds.has(file.id);
                const thumbSrc = getThumbSrc(file);
                const showThumb = Boolean(thumbSrc);
                const isVideoThumb = showThumb && file.category === 'video';
                const isPdfThumb =
                  showThumb && (file.extension.toLowerCase() === 'pdf' || file.mimeType === 'application/pdf');

                return (
                  <motion.div
                    layout
                    key={file.id}
                    draggable
                    onMouseMove={handleCardMouseMove}
                    onMouseLeave={handleCardMouseLeave}
                    onContextMenu={(e) => openFileMenu(e, file)}
                    onDragStart={(e) => {
                      const dt = (e as unknown as React.DragEvent).dataTransfer;
                      if (dt) {
                        dt.setData('application/x-meghjhanpi-file', file.id);
                        dt.effectAllowed = 'move';
                      }
                    }}
                    className={`group mj-tilt-shine mj-stagger-item relative rounded-[18px] border bg-[var(--mj-surface)] transition-transform duration-200 ease-out will-change-transform ${
                      showThumb ? 'p-2.5 pb-3' : 'overflow-hidden'
                    } ${
                      isSelected
                        ? 'border-[var(--mj-primary)] ring-2 ring-[var(--mj-primary)]/35'
                        : 'border-[var(--mj-border)] hover:border-[var(--mj-primary)]/48'
                    }`}
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 30, 260)}ms` } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewFile(file, visibleFiles)}
                      className={`w-full aspect-[4/3] bg-gradient-to-br ${MOSAIC_SURFACE_GRADIENTS[file.category]} flex items-center justify-center overflow-hidden cursor-pointer relative ${
                        showThumb ? 'rounded-[10px]' : ''
                      }`}
                    >
                      {showThumb && thumbSrc ? (
                        <>
                          <img
                            src={thumbSrc}
                            alt={file.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          {isVideoThumb && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-2 left-2 w-7 h-7 rounded-[10px] bg-black/65 text-white flex items-center justify-center backdrop-blur-sm"
                            >
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </span>
                          )}
                          {isPdfThumb && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-[6px] bg-black/70 text-[10px] font-mono text-white tracking-wider"
                            >
                              PDF
                            </span>
                          )}
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-2 transition-transform duration-300 group-hover:scale-105">
                          <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                          {file.extension && (
                            <span className="font-mono text-[10px] tracking-widest text-[var(--mj-text-muted)] uppercase">
                              {file.extension}
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(file.id);
                      }}
                      aria-label={`${file.name} নির্বাচন করুন`}
                      className={`absolute top-3.5 left-3.5 w-6 h-6 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[var(--mj-primary-fg)] opacity-100'
                          : 'bg-[var(--mj-surface)]/90 border-[var(--mj-border)] opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <LivelyStarButton
                      starred={file.starred}
                      size="sm"
                      label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                      onToggle={() => onToggleFileStar(file)}
                      className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-[var(--mj-surface)]/90 border border-[var(--mj-border)]/70"
                    />

                    <div className={`${showThumb ? 'pt-3 px-1' : 'p-3.5'} flex items-center justify-between gap-2`}>
                      <button
                        type="button"
                        onClick={() => onPreviewFile(file, visibleFiles)}
                        className="min-w-0 flex-1 text-left cursor-pointer space-y-0.5"
                      >
                        <div className="text-sm font-semibold truncate" title={file.name}>
                          {file.name}
                        </div>
                        <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums truncate flex items-center gap-1.5">
                          {file.offlinePinned && (
                            <span
                              title="অফলাইনে সংরক্ষিত"
                              aria-label="অফলাইনে সংরক্ষিত"
                              className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--mj-secondary)] shrink-0"
                            />
                          )}
                          <span className="truncate">
                            {formatBytesBn(file.size)}
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {formatDateBn(file.capturedAt || file.createdAt)}
                          </span>
                          {getStorageBadgeLabel(file) && (
                            <span className="font-mono text-[9px] px-1 py-0.5 border border-[var(--mj-border)] rounded text-[var(--mj-text-muted)] shrink-0">
                              {getStorageBadgeLabel(file)}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="relative flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`${file.name} তথ্য দেখুন`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetailsFileId(file.id);
                          }}
                          className="min-h-[32px] min-w-[32px] hidden sm:flex items-center justify-center rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${file.name} মেনু`}
                          onClick={(e) => openFileMenu(e, file)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {openMenuId === file.id && renderContextMenu(file)}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : viewMode === 'mosaic' ? (
            /* Masonry / Mosaic Gallery */
            <div className="mj-mosaic-grid">
              {visibleFiles.map((file, idx) => {
                const isSelected = selectedIds.has(file.id);
                const thumbSrc = getThumbSrc(file);
                const showThumb = Boolean(thumbSrc);

                return (
                  <div
                    key={file.id}
                    draggable
                    onContextMenu={(e) => openFileMenu(e, file)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-meghjhanpi-file', file.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className={`group mj-mosaic-item mj-stagger-item relative rounded-[18px] border overflow-hidden bg-[var(--mj-surface)] ${
                      isSelected
                        ? 'border-[var(--mj-primary)] ring-2 ring-[var(--mj-primary)]/35'
                        : 'border-[var(--mj-border)] hover:border-[var(--mj-primary)]/48'
                    }`}
                    style={{ '--mj-delay': `${getStaggerDelayMs(idx, 32, 280)}ms` } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewFile(file, visibleFiles)}
                      className="w-full text-left cursor-pointer block"
                    >
                      {showThumb && thumbSrc ? (
                        <div className="relative overflow-hidden bg-[var(--mj-panel)]">
                          <img
                            src={thumbSrc}
                            alt={file.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-auto max-h-80 object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="p-3.5 space-y-1">
                            <div className="mj-font-display text-base font-semibold leading-snug line-clamp-2">{file.name}</div>
                            <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums flex items-center gap-1.5 flex-wrap">
                              <span>
                                {formatBytesBn(file.size)}
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                {formatDateBn(file.capturedAt || file.createdAt)}
                              </span>
                              {getStorageBadgeLabel(file) && (
                                <span className="font-mono text-[9px] px-1 py-0.5 border border-[var(--mj-border)] rounded">
                                  {getStorageBadgeLabel(file)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className={`pt-11 px-5 pb-5 bg-gradient-to-br ${MOSAIC_SURFACE_GRADIENTS[file.category]} space-y-4`}>
                          <div className="flex items-center gap-2.5">
                            <FileTypeIcon category={file.category} extension={file.extension} size="md" />
                            <span className="font-mono text-[10px] tracking-widest text-[var(--mj-text-muted)] uppercase">
                              {file.extension || CATEGORY_LABELS_BN[file.category]}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            <div className="mj-font-display text-lg font-semibold leading-snug break-words">{file.name}</div>
                            {file.description && (
                              <p className="text-xs text-[var(--mj-text-muted)] line-clamp-3 leading-relaxed">
                                {file.description}
                              </p>
                            )}
                          </div>
                          <div className="pt-2 border-t border-[var(--mj-border)]/50 flex items-center justify-between text-[11px] text-[var(--mj-text-muted)] tabular-nums gap-1.5">
                            <span>{formatBytesBn(file.size)}</span>
                            <span className="inline-flex items-center gap-1.5">
                              {getStorageBadgeLabel(file) && (
                                <span className="font-mono text-[9px] px-1 py-0.5 border border-[var(--mj-border)] rounded">
                                  {getStorageBadgeLabel(file)}
                                </span>
                              )}
                              <span>{formatDateBn(file.createdAt)}</span>
                            </span>
                          </div>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(file.id);
                      }}
                      aria-label={`${file.name} নির্বাচন করুন`}
                      className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[var(--mj-primary-fg)]'
                          : 'bg-[var(--mj-surface)]/90 border-[var(--mj-border)] opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <LivelyStarButton
                      starred={file.starred}
                      size="sm"
                      label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                      onToggle={() => onToggleFileStar(file)}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-[var(--mj-surface)]/90 border border-[var(--mj-border)]/70"
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            /* Clean Compact List View */
            <motion.div
              layout
              className="rounded-[22px] border border-[var(--mj-border)] bg-[var(--mj-surface)] overflow-x-auto"
            >
              <table className="w-full text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[var(--mj-border)] text-xs text-[var(--mj-text-muted)]">
                    <th className="w-10 px-3.5 py-3 text-left">
                      <button
                        type="button"
                        onClick={selectAllVisible}
                        aria-label="সবগুলো নির্বাচন করুন"
                        className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                          selectedIds.size === visibleFiles.length && visibleFiles.length > 0
                            ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[var(--mj-primary-fg)]'
                            : 'border-[var(--mj-border)]'
                        }`}
                      >
                        {selectedIds.size === visibleFiles.length && visibleFiles.length > 0 && (
                          <Check className="w-3 h-3" />
                        )}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-left font-medium">
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('name')}
                        className="hover:text-[var(--mj-text)] cursor-pointer"
                      >
                        ফাইলের নাম {sortField === 'name' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-left font-medium">ধরন</th>
                    <th className="px-3 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('size')}
                        className="hover:text-[var(--mj-text)] cursor-pointer"
                      >
                        আকার {sortField === 'size' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-left font-medium">
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('createdAt')}
                        className="hover:text-[var(--mj-text)] cursor-pointer"
                      >
                        তারিখ {sortField === 'createdAt' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="px-3.5 py-3 text-right font-medium">কাজ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mj-border)]/50">
                  {visibleFiles.map((file) => {
                    const isSelected = selectedIds.has(file.id);
                    return (
                      <tr
                        key={file.id}
                        draggable
                        onContextMenu={(e) => openFileMenu(e, file)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-meghjhanpi-file', file.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={`group hover:bg-[var(--mj-elevated)]/50 transition ${
                          isSelected ? 'bg-[var(--mj-primary)]/10' : ''
                        }`}
                      >
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleSelect(file.id)}
                            aria-label={`${file.name} নির্বাচন করুন`}
                            className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--mj-primary)] border-[var(--mj-primary)] text-[var(--mj-primary-fg)]'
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
                            className="flex items-center gap-3 text-left max-w-[340px] cursor-pointer"
                          >
                            {(() => {
                              const thumbSrc = getThumbSrc(file);
                              return thumbSrc ? (
                                <img
                                  src={thumbSrc}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-[10px] object-cover border border-[var(--mj-border)] shrink-0 bg-[var(--mj-panel)]"
                                />
                              ) : (
                                <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                              );
                            })()}
                            <div className="min-w-0">
                              <div className="font-medium truncate flex items-center gap-1.5">
                                {file.offlinePinned && (
                                  <span
                                    title="অফলাইনে সংরক্ষিত"
                                    className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--mj-secondary)] shrink-0"
                                  />
                                )}
                                <span className="truncate">{file.name}</span>
                              </div>
                              {file.tags.length > 0 && (
                                <div className="text-[11px] text-[var(--mj-secondary)] truncate">
                                  {file.tags.slice(0, 3).map((t) => `#${t}`).join(' · ')}
                                </div>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[var(--mj-text-muted)]">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{CATEGORY_LABELS_BN[file.category]}</span>
                            {getStorageBadgeLabel(file) && (
                              <span className="font-mono text-[9px] px-1 py-0.5 border border-[var(--mj-border)] rounded">
                                {getStorageBadgeLabel(file)}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--mj-text-muted)]">
                          {formatBytesBn(file.size)}
                        </td>
                        <td className="px-3 py-2.5 text-xs tabular-nums text-[var(--mj-text-muted)]">
                          {formatDateBn(file.capturedAt || file.createdAt)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailsFileId(file.id)}
                              aria-label={`${file.name} তথ্য দেখুন`}
                              className="p-1.5 rounded-[10px] hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-accent)] cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onToggleFileStar(file)}
                              aria-label={file.starred ? `${file.name} প্রিয় থেকে সরান` : `${file.name} প্রিয় করুন`}
                              className="p-1.5 rounded-[10px] hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] cursor-pointer"
                            >
                              <Star className={`w-3.5 h-3.5 ${file.starred ? 'fill-[var(--mj-accent)] text-[var(--mj-accent)]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDownloadFile(file)}
                              aria-label={`${file.name} নামিয়ে নিন`}
                              className="p-1.5 rounded-lg hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] cursor-pointer"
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
                              className="p-1.5 rounded-lg hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onTrashFiles([file.id])}
                              aria-label={`${file.name} ফেলে রাখুন`}
                              className="p-1.5 rounded-lg hover:bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer"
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
            </motion.div>
          )}
        </section>
      )}

      {/* Floating Bottom Multi-Select Selection Bar (Glass) */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-2xl flex items-center justify-between gap-2 sm:gap-3 flex-wrap px-4 py-2.5 rounded-[18px] border border-[var(--mj-primary)]/40 bg-[var(--mj-sidebar)]/94 backdrop-blur-xl shadow-[0_22px_60px_-16px_rgba(0,0,0,0.65)] text-xs sm:text-sm"
          >
            <div className="flex items-center gap-2.5">
              <span className="font-semibold tabular-nums text-[var(--mj-text)]">
                {formatNumberBn(selectedIds.size)} টি নির্বাচিত
              </span>
              <button
                type="button"
                onClick={selectAllVisible}
                className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer"
              >
                {selectedIds.size === visibleFiles.length ? 'বাতিল' : 'সবগুলো'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {onDownloadZip && selectedIds.size >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const targets = visibleFiles.filter((f) => selectedIds.has(f.id));
                    void onDownloadZip(targets, 'meghjhanpi-files.zip');
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--mj-secondary)]/45 bg-[var(--mj-secondary)]/12 text-[var(--mj-secondary)] text-xs font-medium hover:bg-[var(--mj-secondary)]/20 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>ZIP নামিয়ে নিন</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleBulkDownload()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-secondary)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                <span>নামিয়ে নিন</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoveTargets(Array.from(selectedIds));
                  setMoveDestFolder(currentFolderId);
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer"
              >
                <FolderInput className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
                <span>সরান</span>
              </button>
              <button
                type="button"
                onClick={() => void handleBulkStar()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-accent)] cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
                <span>প্রিয় করুন</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onTrashFiles(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/12 text-[var(--mj-danger)] text-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ফেলে দিন</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheet for File Actions */}
      <AnimatePresence>
        {sheetFile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:hidden"
            onClick={() => setSheetFile(null)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-t-[28px] border-t border-[var(--mj-border)] bg-[var(--mj-sidebar)]/98 backdrop-blur-xl p-4 pb-8 space-y-1 mj-pb-safe"
            >
              <div className="w-10 h-1 rounded-full bg-[var(--mj-border)] mx-auto mb-3" />
              <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--mj-border)]/60">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{sheetFile.name}</div>
                  <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                    {formatBytesBn(sheetFile.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetFile(null)}
                  aria-label="বন্ধ করুন"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {[
                { label: 'প্রিভিউ দেখুন', icon: Eye, color: 'text-[var(--mj-primary)]', action: () => onPreviewFile(sheetFile, visibleFiles) },
                { label: 'তথ্য দেখুন', icon: Info, color: 'text-[var(--mj-accent)]', action: () => setDetailsFileId(sheetFile.id) },
                { label: 'নামিয়ে নিন', icon: Download, color: 'text-[var(--mj-secondary)]', action: () => void onDownloadFile(sheetFile) },
                { label: sheetFile.starred ? 'প্রিয় থেকে সরান' : 'প্রিয় করুন', icon: Star, color: 'text-[var(--mj-accent)]', action: () => void onToggleFileStar(sheetFile) },
                ...(onToggleOfflinePin
                  ? [
                      {
                        label: sheetFile.offlinePinned ? 'অফলাইনে সংরক্ষিত' : 'অফলাইনে রাখুন',
                        icon: HardDriveDownload,
                        color: sheetFile.offlinePinned ? 'text-[var(--mj-secondary)]' : '',
                        action: () => void onToggleOfflinePin(sheetFile),
                      },
                    ]
                  : []),
                { label: 'নাম বদলান', icon: Edit3, color: '', action: () => { setRenameTarget(sheetFile); setRenameDraft(sheetFile.name); } },
                { label: 'অন্য খোপে নিন', icon: FolderInput, color: '', action: () => { setMoveTargets([sheetFile.id]); setMoveDestFolder(sheetFile.folderId); } },
                { label: 'লিংক কপি করুন', icon: Copy, color: '', action: () => void onCopyLink(sheetFile) },
                { label: 'ফেলে রাখুন', icon: Trash2, color: 'text-[var(--mj-danger)]', action: () => void onTrashFiles([sheetFile.id]) },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setSheetFile(null);
                      item.action();
                    }}
                    className={`w-full min-h-[46px] flex items-center gap-3 px-3 rounded-xl hover:bg-[var(--mj-elevated)] text-sm cursor-pointer ${
                      item.color === 'text-[var(--mj-danger)]' ? 'text-[var(--mj-danger)]' : ''
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${item.color}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 mj-backdrop-in">
          <form
            onSubmit={(e) => void handleConfirmRename(e)}
            className="mj-modal-in w-full max-w-sm rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="mj-font-display text-lg font-bold">ফাইলের নাম পরিবর্তন করুন</h3>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={255}
              className="w-full min-h-[44px] rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="min-h-[40px] px-4 py-1.5 rounded-[10px] border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-1.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Move Modal */}
      {moveTargets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 mj-backdrop-in">
          <form
            onSubmit={(e) => void handleConfirmMove(e)}
            className="mj-modal-in w-full max-w-sm rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="mj-font-display text-lg font-bold">
              {formatNumberBn(moveTargets.length)} টি ফাইল কোন খোপে নেবেন?
            </h3>
            <select
              value={moveDestFolder}
              onChange={(e) => setMoveDestFolder(e.target.value)}
              className="w-full min-h-[44px] rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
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
                className="min-h-[40px] px-4 py-1.5 rounded-[10px] border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-1.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer"
              >
                এখানে সরান
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Details Side Panel (Desktop Right Drawer / Mobile Bottom Sheet) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {detailsFile && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-end sm:items-stretch sm:justify-end"
                onClick={() => setDetailsFileId(null)}
              >
            <motion.aside
              initial={{ y: '100%', x: 0 }}
              animate={{ y: 0, x: 0 }}
              exit={{ y: '100%', x: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              aria-label="ফাইলের বিস্তারিত তথ্য"
              className="w-full sm:w-[360px] max-h-[85vh] sm:max-h-full overflow-y-auto rounded-t-[18px] sm:rounded-none sm:border-l border-t sm:border-t-0 border-[var(--mj-border)] bg-[var(--mj-sidebar)]/98 backdrop-blur-xl p-5 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="mj-font-display text-lg font-semibold">ফাইলের তথ্য</h2>
                <button
                  type="button"
                  onClick={() => setDetailsFileId(null)}
                  aria-label="তথ্য প্যানেল বন্ধ করুন"
                  className="p-2 rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="aspect-[16/9] max-h-44 sm:aspect-[4/3] sm:max-h-none w-full rounded-[10px] overflow-hidden border border-[var(--mj-border)] bg-[var(--mj-panel)] flex items-center justify-center">
                {getThumbSrc(detailsFile) ? (
                  <img
                    src={getThumbSrc(detailsFile)!}
                    alt={detailsFile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <FileTypeIcon category={detailsFile.category} extension={detailsFile.extension} size="lg" />
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-semibold break-words leading-snug">{detailsFile.name}</h3>
                {detailsFile.description && (
                  <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">{detailsFile.description}</p>
                )}
              </div>

              <dl className="divide-y divide-[var(--mj-border)]/50 border-y border-[var(--mj-border)]/60 text-sm">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">ধরন</dt>
                  <dd className="text-right">
                    {CATEGORY_LABELS_BN[detailsFile.category]}
                    {detailsFile.extension ? ` (.${detailsFile.extension})` : ''}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">আকার</dt>
                  <dd className="tabular-nums text-right">{formatBytesBn(detailsFile.size)}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">খোপ</dt>
                  <dd className="text-right truncate max-w-[190px]">
                    {activeFolders.find((f) => f.id === detailsFile.folderId)?.name || 'মূল ঝাঁপি'}
                  </dd>
                </div>
                {detailsFile.capturedAt && (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[var(--mj-text-muted)]">তোলার তারিখ</dt>
                    <dd className="text-right text-[var(--mj-accent)] tabular-nums">
                      {formatDateTimeBn(detailsFile.capturedAt)}
                    </dd>
                  </div>
                )}
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[var(--mj-text-muted)]">আপলোড</dt>
                  <dd className="text-right tabular-nums">{formatDateTimeBn(detailsFile.createdAt)}</dd>
                </div>
                {detailsFile.width && detailsFile.height ? (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[var(--mj-text-muted)]">মাত্রা</dt>
                    <dd className="text-right tabular-nums">
                      {formatNumberBn(detailsFile.width)} × {formatNumberBn(detailsFile.height)}
                    </dd>
                  </div>
                ) : null}
                {detailsFile.dominantColor && (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-[var(--mj-text-muted)]">মূল রং</dt>
                    <dd className="inline-flex items-center gap-2 font-mono text-xs uppercase">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-[var(--mj-border)]"
                        style={{ backgroundColor: detailsFile.dominantColor }}
                      />
                      {detailsFile.dominantColor}
                    </dd>
                  </div>
                )}
              </dl>

              {detailsFile.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs text-[var(--mj-secondary)]">
                  {detailsFile.tags.map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDetailsFileId(null);
                    onPreviewFile(detailsFile, visibleFiles);
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>প্রিভিউ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDownloadFile(detailsFile)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                  <span>নামিয়ে নিন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenameTarget(detailsFile);
                    setRenameDraft(detailsFile.name);
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>নাম বদলান</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoveTargets([detailsFile.id]);
                    setMoveDestFolder(detailsFile.folderId);
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                  <span>সরান</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleFileStar(detailsFile)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs cursor-pointer"
                >
                  <Star className={`w-3.5 h-3.5 text-[var(--mj-accent)] ${detailsFile.starred ? 'fill-[var(--mj-accent)]' : ''}`} />
                  <span>{detailsFile.starred ? 'প্রিয় সরান' : 'প্রিয়'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setDetailsFileId(null);
                    await onTrashFiles([detailsFile.id]);
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[var(--mj-danger)]/40 text-[var(--mj-danger)] text-xs cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ফেলে রাখুন</span>
                </button>
                {onToggleOfflinePin && (
                  <button
                    type="button"
                    onClick={() => void onToggleOfflinePin(detailsFile)}
                    className={`col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border text-xs font-medium cursor-pointer ${
                      detailsFile.offlinePinned
                        ? 'border-[var(--mj-secondary)]/50 bg-[var(--mj-secondary)]/12 text-[var(--mj-secondary)]'
                        : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text)]'
                    }`}
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    <span>{detailsFile.offlinePinned ? 'অফলাইনে সংরক্ষিত (সরাতে চাপুন)' : 'অফলাইনে ব্যবহারের জন্য রাখুন'}</span>
                  </button>
                )}
              </div>
            </motion.aside>
          </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

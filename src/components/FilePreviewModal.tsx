import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Disc3,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  HardDriveDownload,
  Info,
  Loader2,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  Moon,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { FileItem } from '../types/cloud';
import { isActiveContentFile, isSafeDownloadUrl, isTextPreviewable } from '../utils/fileHelpers';
import { CATEGORY_LABELS_BN, formatBytesBn, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';
import {
  computeTextStats,
  getImageFilterCss,
  IMAGE_FILTER_PRESETS,
  parseReadableBlocks,
  type ImageFilterId,
} from '../utils/previewHelpers';
import { FileTypeIcon } from './FileTypeIcon';
import { AnimatedText } from './AnimatedText';
import { VideoPlayerStage } from './VideoPlayerStage';
import { extractDominantColorFromImage, isValidHexColor } from '../utils/thumbnailGenerator';

interface FilePreviewModalProps {
  file: FileItem | null;
  files: FileItem[];
  onClose: () => void;
  onSelectFile: (file: FileItem) => void;
  onDownload: (file: FileItem) => Promise<void>;
  onToggleStar: (file: FileItem) => Promise<void>;
  onToggleOfflinePin?: (file: FileItem) => Promise<void>;
  onUpdateFileMeta?: (file: FileItem, patch: { tags?: string[]; description?: string }) => Promise<void>;
  resolveUrl: (file: FileItem) => Promise<string>;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="rounded px-0.5 bg-[#EBC77C]/45 text-inherit">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  files,
  onClose,
  onSelectFile,
  onDownload,
  onToggleStar,
  onToggleOfflinePin,
  onUpdateFileMeta,
  resolveUrl,
}) => {
  const [url, setUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Image Studio state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgRetryTick, setImgRetryTick] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [filterId, setFilterId] = useState<ImageFilterId>('original');
  const [exportingFiltered, setExportingFiltered] = useState(false);
  const [slideshowPlaying, setSlideshowPlaying] = useState(false);
  const [slideshowMs, setSlideshowMs] = useState<3000 | 5000 | 8000>(5000);
  const [slideTick, setSlideTick] = useState(0);
  const [minimalHud, setMinimalHud] = useState(false);
  const [modalFullscreen, setModalFullscreen] = useState(false);

  // Audio / Video playback state
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);

  // Editorial Document Reader state
  const [textContent, setTextContent] = useState<string | null>(null);
  const [readerMode, setReaderMode] = useState<'reader' | 'raw'>('reader');
  const [readerPaper, setReaderPaper] = useState<'night' | 'paper'>('night');
  const [readerFontSize, setReaderFontSize] = useState(16);
  const [docSearch, setDocSearch] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  // QR & Inspector
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showInspector, setShowInspector] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; pointerId: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [liveDominantColor, setLiveDominantColor] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    setDescDraft(file.description || '');
    setTagDraft('');
    setSwipeOffsetX(0);
    setLiveDominantColor(isValidHexColor(file.dominantColor) ? file.dominantColor : null);
  }, [file?.id, file?.description, file?.dominantColor]);

  useEffect(() => {
    if (!file) return;
    let active = true;
    let createdBlobUrl: string | null = null;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsPanning(false);
    setImgLoaded(false);
    setImgFailed(false);
    setImgRetryTick(0);
    setRotation(0);
    setFlipX(false);
    setFlipY(false);
    setFilterId('original');
    setAudioPlaying(false);
    setVideoPlaying(false);
    setTextContent(null);
    setDocSearch('');
    setShowQr(false);
    setQrDataUrl('');
    setError(null);
    setUrl('');
    setLoading(true);

    const ext = file.extension.toLowerCase();
    setReaderMode(['md', 'txt', 'rtf'].includes(ext) ? 'reader' : 'raw');

    resolveUrl(file)
      .then(async (freshUrl) => {
        if (freshUrl.startsWith('blob:')) createdBlobUrl = freshUrl;
        if (!active) {
          if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
          return;
        }
        if (!isSafeDownloadUrl(freshUrl)) {
          setError('ফাইলের লিংকটি নিরাপদ নয়।');
          return;
        }
        setUrl(freshUrl);

        if (isTextPreviewable(file.extension, file.mimeType) && file.size <= 2 * 1024 * 1024) {
          try {
            const res = await fetch(freshUrl);
            if (res.ok && active) {
              const raw = await res.text();
              setTextContent(raw.slice(0, 80_000));
            }
          } catch {
            // download remains available
          }
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'প্রিভিউ লোড করা যায়নি।');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [file?.id, resolveUrl]);

  // Track fullscreen & reset pan when zooming back to <= 1
  useEffect(() => {
    const onFs = () => setModalFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (zoom <= 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

  const toggleModalFullscreen = useCallback(async () => {
    const el = dialogRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el.requestFullscreen) await el.requestFullscreen();
    } catch {
      // ignore fullscreen denial
    }
  }, []);

  // Reset slideshow on close
  useEffect(() => {
    if (!file) {
      setSlideshowPlaying(false);
      setMinimalHud(false);
    }
  }, [file]);

  const currentIdx = file ? files.findIndex((f) => f.id === file.id) : -1;
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < files.length - 1;

  // Slideshow timer (paused automatically while video or audio is playing)
  useEffect(() => {
    if (!slideshowPlaying || !file || files.length <= 1 || videoPlaying || audioPlaying) return;
    setSlideTick((t) => t + 1);
    const timer = window.setTimeout(() => {
      const nextIdx = (currentIdx + 1) % files.length;
      onSelectFile(files[nextIdx]);
    }, slideshowMs);
    return () => window.clearTimeout(timer);
  }, [slideshowPlaying, slideshowMs, currentIdx, file, files, onSelectFile, videoPlaying, audioPlaying]);

  const handleExportTransformedImage = useCallback(async () => {
    if (!file || !imgRef.current) return;
    setExportingFiltered(true);
    try {
      const img = imgRef.current;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const rotated = rotation % 180 !== 0;
      const canvas = document.createElement('canvas');
      canvas.width = rotated ? h : w;
      canvas.height = rotated ? w : h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.filter = getImageFilterCss(filterId);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const base = file.name.replace(/\.[^.]+$/, '');
      a.href = blobUrl;
      a.download = `${base}-${filterId}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    } finally {
      setExportingFiltered(false);
    }
  }, [file, filterId, flipX, flipY, rotation]);

  // Keyboard shortcuts inside Preview (video handles Space/K/J/L/←/→/M/F/P itself)
  useEffect(() => {
    if (!file) return;
    const isVideoFile = file.category === 'video';
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape') onClose();
        return;
      }
      const lower = e.key.toLowerCase();
      if (e.key === 'Escape') onClose();
      else if (e.shiftKey && e.key === 'ArrowRight' && currentIdx >= 0 && currentIdx < files.length - 1) {
        onSelectFile(files[currentIdx + 1]);
      } else if (e.shiftKey && e.key === 'ArrowLeft' && currentIdx > 0) {
        onSelectFile(files[currentIdx - 1]);
      } else if (!isVideoFile && e.key === 'ArrowRight' && currentIdx >= 0 && currentIdx < files.length - 1) {
        onSelectFile(files[currentIdx + 1]);
      } else if (!isVideoFile && e.key === 'ArrowLeft' && currentIdx > 0) {
        onSelectFile(files[currentIdx - 1]);
      } else if (lower === 'r' && file.category === 'image') {
        setRotation((r) => (r + 90) % 360);
      } else if (lower === 'i') {
        setShowInspector((prev) => !prev);
      } else if (lower === 'h' && file.category === 'image') {
        setMinimalHud((prev) => !prev);
      } else if (!isVideoFile && lower === 'f') {
        void toggleModalFullscreen();
      } else if (file.category === 'image' && (e.key === '+' || e.key === '=')) {
        setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
      } else if (file.category === 'image' && e.key === '-') {
        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      } else if (file.category === 'image' && e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (!isVideoFile && e.key === ' ' && files.length > 1) {
        e.preventDefault();
        setSlideshowPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIdx, file, files, onClose, onSelectFile, toggleModalFullscreen]);

  const docStats = useMemo(() => (textContent !== null ? computeTextStats(textContent) : null), [textContent]);
  const readableBlocks = useMemo(
    () => (textContent !== null ? parseReadableBlocks(textContent) : []),
    [textContent]
  );
  const docMatchCount = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q || !textContent) return 0;
    const hay = textContent.toLowerCase();
    let count = 0;
    let idx = 0;
    while ((idx = hay.indexOf(q, idx)) !== -1) {
      count += 1;
      idx += q.length;
    }
    return count;
  }, [docSearch, textContent]);

  const handleToggleQr = async () => {
    if (!file) return;
    if (!showQr && !qrDataUrl) {
      const handoffUrl = `${window.location.origin}/?file=${encodeURIComponent(file.id)}`;
      try {
        const dataUrl = await QRCode.toDataURL(handoffUrl, {
          width: 220,
          margin: 2,
          color: { dark: '#0C1220', light: '#FFFFFF' },
        });
        setQrDataUrl(dataUrl);
      } catch {
        // ignore QR error
      }
    }
    setShowQr((prev) => !prev);
  };

  const handleCopyDocText = async () => {
    if (textContent === null) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !onUpdateFileMeta) return;
    const cleaned = tagDraft.trim().slice(0, 40);
    if (!cleaned) return;
    if (file.tags.includes(cleaned)) {
      setTagDraft('');
      return;
    }
    setSavingMeta(true);
    try {
      await onUpdateFileMeta(file, { tags: [...file.tags, cleaned].slice(0, 12) });
      setTagDraft('');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleRemoveTag = async (tag: string) => {
    if (!file || !onUpdateFileMeta) return;
    setSavingMeta(true);
    try {
      await onUpdateFileMeta(file, { tags: file.tags.filter((t) => t !== tag) });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveDescription = async () => {
    if (!file || !onUpdateFileMeta) return;
    setSavingMeta(true);
    try {
      await onUpdateFileMeta(file, { description: descDraft.trim() });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleCopyHash = async () => {
    if (!file?.checksum) return;
    try {
      await navigator.clipboard.writeText(file.checksum);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // ignore
    }
  };

  if (!file) return null;

  const activeContentUnsafe = isActiveContentFile(file.extension, file.mimeType);
  const isImage = file.category === 'image' && !activeContentUnsafe;
  const isPdf = file.extension.toLowerCase() === 'pdf' || file.mimeType === 'application/pdf';
  const isVideo = file.category === 'video';
  const isAudio = file.category === 'audio';
  const hasImageEdits = filterId !== 'original' || rotation !== 0 || flipX || flipY;

  const filmstripSlice = (() => {
    if (files.length <= 1) return [];
    const start = Math.max(0, currentIdx - 5);
    const end = Math.min(files.length, start + 11);
    return files.slice(start, end);
  })();

  const backdropTint = liveDominantColor || (isValidHexColor(file.dominantColor) ? file.dominantColor : null);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom !== 1 || files.length <= 1 || e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, video, audio, iframe')) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 18) {
      swipeStartRef.current = null;
      setSwipeOffsetX(0);
      return;
    }
    if (Math.abs(dx) > 10) {
      setSwipeOffsetX(Math.max(-140, Math.min(140, dx)));
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.pointerId !== e.pointerId) {
      setSwipeOffsetX(0);
      return;
    }
    const dx = e.clientX - start.x;
    setSwipeOffsetX(0);
    if (Math.abs(dx) >= 56) {
      if (dx < 0 && hasNext) onSelectFile(files[currentIdx + 1]);
      else if (dx > 0 && hasPrev) onSelectFile(files[currentIdx - 1]);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`প্রিভিউ: ${file.name}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#070A12] text-[#EDF0F7] overflow-hidden"
    >
      {/* Image-tinted radial darkroom backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-all duration-700"
        style={{
          background: backdropTint
            ? `radial-gradient(ellipse 80% 70% at 50% 45%, ${backdropTint}48 0%, ${backdropTint}18 46%, rgba(7,10,18,0.96) 100%)`
            : 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(140,158,255,0.14) 0%, rgba(7,10,18,0.98) 100%)',
        }}
      />

      {/* Slideshow top progress bar */}
      {slideshowPlaying && !videoPlaying && !audioPlaying && (
        <div className="absolute top-0 left-0 right-0 h-[2px] z-30 bg-white/10">
          <div
            key={`${file.id}-${slideTick}-${slideshowMs}`}
            className="h-full bg-gradient-to-r from-[#8C9EFF] via-[#62D6C5] to-[#EBC77C] mj-slideshow-bar"
            style={{ animationDuration: `${slideshowMs}ms` }}
          />
        </div>
      )}

      {/* Ambient blurred aura behind images */}
      {isImage && url && (
        <img
          src={url}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none fixed inset-0 w-full h-full object-cover opacity-[0.12] scale-120 transition-all duration-700"
          style={{ filter: `blur(42px) ${getImageFilterCss(filterId) === 'none' ? '' : getImageFilterCss(filterId)}` }}
        />
      )}

      {/* Top toolbar */}
      <div
        className={`relative z-20 flex items-center justify-between gap-3 px-4 md:px-6 h-16 border-b border-white/10 bg-[#080D18]/75 backdrop-blur-md shrink-0 transition-opacity duration-200 ${
          minimalHud && isImage ? 'opacity-0 pointer-events-none hover:opacity-100 hover:pointer-events-auto' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
          <div className="min-w-0">
            <h2 className="mj-font-display text-base md:text-lg leading-tight truncate">
              <AnimatedText key={file.id} mode="ink" text={file.name} staggerMs={35} />
            </h2>
            <div className="text-[11px] text-slate-400 tabular-nums truncate">
              {CATEGORY_LABELS_BN[file.category]}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {formatBytesBn(file.size)}
              {files.length > 1 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {formatNumberBn(currentIdx + 1)} / {formatNumberBn(files.length)}
                </>
              )}
              {file.width && file.height ? (
                <>
                  <span className="mx-1.5 hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline">
                    {formatNumberBn(file.width)} × {formatNumberBn(file.height)}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {files.length > 1 && !isVideo && (
            <div className="hidden sm:inline-flex items-center gap-0.5 rounded-lg bg-white/5 p-0.5">
              <button
                type="button"
                onClick={() => setSlideshowPlaying((p) => !p)}
                aria-label={slideshowPlaying ? 'স্লাইডশো থামান' : 'স্লাইডশো চালান'}
                title={slideshowPlaying ? 'স্লাইডশো থামান (Space)' : 'স্লাইডশো চালান (Space)'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition cursor-pointer whitespace-nowrap ${
                  slideshowPlaying
                    ? 'bg-[#62D6C5]/20 text-[#62D6C5]'
                    : 'hover:bg-white/10 text-slate-300'
                }`}
              >
                {slideshowPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{slideshowPlaying ? 'চলছে' : 'স্লাইডশো'}</span>
              </button>
              {slideshowPlaying && (
                <button
                  type="button"
                  onClick={() =>
                    setSlideshowMs((prev) => (prev === 3000 ? 5000 : prev === 5000 ? 8000 : 3000))
                  }
                  title="স্লাইডশোর সময় বদলান"
                  className="px-1.5 py-1 rounded-md text-[10px] font-mono tabular-nums text-[#62D6C5] hover:bg-white/10 cursor-pointer"
                >
                  {formatNumberBn(slideshowMs / 1000)}s
                </button>
              )}
            </div>
          )}

          {isImage && (
            <button
              type="button"
              onClick={() => setMinimalHud((v) => !v)}
              aria-label={minimalHud ? 'কন্ট্রোল দেখান' : 'পরিষ্কার দৃশ্য'}
              title="পরিষ্কার দৃশ্য (H)"
              className={`hidden sm:inline-flex p-2 rounded-lg transition cursor-pointer ${
                minimalHud ? 'bg-white/18 text-[#EBC77C]' : 'hover:bg-white/10 text-slate-200'
              }`}
            >
              {minimalHud ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          )}

          {!isVideo && (
            <button
              type="button"
              onClick={() => void toggleModalFullscreen()}
              aria-label={modalFullscreen ? 'ফুলস্ক্রিন বন্ধ করুন' : 'ফুলস্ক্রিন'}
              title="ফুলস্ক্রিন (F)"
              className="hidden sm:inline-flex p-2 rounded-lg hover:bg-white/10 text-slate-200 cursor-pointer"
            >
              {modalFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInspector((prev) => !prev)}
            aria-label="তথ্য ও ট্যাগ"
            title="তথ্য ও ট্যাগ (I)"
            className={`p-2 rounded-lg transition cursor-pointer ${
              showInspector ? 'bg-white/18 text-[#62D6C5]' : 'hover:bg-white/10 text-slate-200'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleQr()}
            aria-label="অন্য ডিভাইসে খুলুন (QR)"
            title="অন্য ডিভাইসে খুলুন"
            className={`p-2 rounded-lg transition cursor-pointer ${
              showQr ? 'bg-white/18 text-[#91A8FF]' : 'hover:bg-white/10 text-slate-200'
            }`}
          >
            <QrCode className="w-4 h-4" />
          </button>

          {onToggleOfflinePin && (
            <button
              type="button"
              onClick={() => void onToggleOfflinePin(file)}
              aria-label={file.offlinePinned ? 'অফলাইন থেকে সরান' : 'অফলাইনে রাখুন'}
              title={file.offlinePinned ? 'অফলাইনে সংরক্ষিত (সরাতে চাপুন)' : 'অফলাইনে রাখুন'}
              className={`p-2 rounded-lg transition cursor-pointer ${
                file.offlinePinned ? 'bg-[#62D6C5]/18 text-[#62D6C5]' : 'hover:bg-white/10 text-slate-200'
              }`}
            >
              <HardDriveDownload className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void onToggleStar(file)}
            aria-label={file.starred ? 'প্রিয় থেকে সরান' : 'প্রিয় করুন'}
            className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <Star className={`w-4 h-4 ${file.starred ? 'fill-[#EBC77C] text-[#EBC77C]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void onDownload(file)}
            className="mj-btn-sheen inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#91A8FF] text-[#0C1220] text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">নামিয়ে নিন</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="প্রিভিউ বন্ধ করুন"
            className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main stage + optional inspector */}
      <div className="relative z-10 flex-1 flex overflow-hidden">
        <div className="relative flex-1 flex flex-col overflow-hidden">
          <div
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={() => {
              swipeStartRef.current = null;
              setSwipeOffsetX(0);
            }}
            style={
              swipeOffsetX !== 0
                ? { transform: `translateX(${swipeOffsetX * 0.45}px)`, touchAction: zoom === 1 ? 'pan-y' : 'auto' }
                : { touchAction: zoom === 1 ? 'pan-y' : 'auto' }
            }
            className="relative flex-1 flex items-center justify-center overflow-auto p-4 md:p-8 transition-transform duration-150"
          >
            {hasPrev && (
              <button
                type="button"
                aria-label="আগের ফাইল"
                onClick={() => onSelectFile(files[currentIdx - 1])}
                className="absolute left-3 md:left-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-[#0C1220]/70 border border-white/15 hover:bg-white/20 transition cursor-pointer backdrop-blur-sm"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {hasNext && (
              <button
                type="button"
                aria-label="পরের ফাইল"
                onClick={() => onSelectFile(files[currentIdx + 1])}
                className="absolute right-3 md:right-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-[#0C1220]/70 border border-white/15 hover:bg-white/20 transition cursor-pointer backdrop-blur-sm"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}

            {loading && (
              <div className="text-sm text-slate-300">
                <AnimatedText mode="glow" text="প্রিভিউ প্রস্তুত হচ্ছে…" />
              </div>
            )}

            {!loading && error && (
              <div className="max-w-md rounded-xl border border-rose-400/30 bg-[#172337]/90 p-6 text-center space-y-3">
                <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
                <p className="text-sm text-slate-200">{error}</p>
                <button
                  type="button"
                  onClick={() => void onDownload(file)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#91A8FF] text-[#0C1220] text-sm font-semibold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  সরাসরি নামিয়ে নিন
                </button>
              </div>
            )}

            {!loading && !error && url && (
              <>
                {/* Image Studio Stage (wheel zoom, drag-to-pan, double-click zoom, retry) */}
                {isImage && (
                  <div className="flex flex-col items-center gap-4 max-w-full max-h-full w-full">
                    <div
                      onWheel={(e) => {
                        if (Math.abs(e.deltaY) < 2) return;
                        e.preventDefault();
                        const step = e.deltaY < 0 ? 0.2 : -0.2;
                        setZoom((z) => Math.max(0.5, Math.min(4, Number((z + step).toFixed(2)))));
                      }}
                      onDoubleClick={() => {
                        if (zoom > 1.05) {
                          setZoom(1);
                          setPan({ x: 0, y: 0 });
                        } else {
                          setZoom(2.25);
                        }
                      }}
                      onPointerDown={(e) => {
                        if (zoom <= 1) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        panDragRef.current = {
                          startX: e.clientX,
                          startY: e.clientY,
                          originX: pan.x,
                          originY: pan.y,
                          pointerId: e.pointerId,
                        };
                        setIsPanning(true);
                      }}
                      onPointerMove={(e) => {
                        const drag = panDragRef.current;
                        if (!drag || drag.pointerId !== e.pointerId) return;
                        setPan({
                          x: drag.originX + (e.clientX - drag.startX),
                          y: drag.originY + (e.clientY - drag.startY),
                        });
                      }}
                      onPointerUp={(e) => {
                        if (panDragRef.current?.pointerId === e.pointerId) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                          panDragRef.current = null;
                          setIsPanning(false);
                        }
                      }}
                      onPointerCancel={() => {
                        panDragRef.current = null;
                        setIsPanning(false);
                      }}
                      className={`relative flex items-center justify-center max-w-full overflow-hidden rounded-[12px] shadow-2xl ${
                        zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
                      }`}
                    >
                      {!imgLoaded && !imgFailed && (
                        <div className="flex items-center justify-center w-[min(76vw,720px)] h-[44vh] rounded-[12px] bg-white/5 border border-white/10">
                          <Loader2 className="w-7 h-7 text-[#91A8FF] animate-spin" />
                        </div>
                      )}
                      {imgFailed ? (
                        <div className="flex flex-col items-center justify-center gap-3 w-[min(80vw,460px)] p-8 rounded-xl bg-[#111A2E]/90 border border-white/12 text-center">
                          <ShieldAlert className="w-8 h-8 text-[#EBC77C]" />
                          <p className="text-xs text-slate-300">ছবিটি লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।</p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setImgFailed(false);
                                setImgLoaded(false);
                                setImgRetryTick((t) => t + 1);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 bg-white/10 text-xs cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              আবার চেষ্টা
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDownload(file)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#91A8FF] text-[#0C1220] text-xs font-semibold cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              নামিয়ে নিন
                            </button>
                          </div>
                        </div>
                      ) : (
                        <img
                          key={`${file.id}-${imgRetryTick}`}
                          ref={imgRef}
                          src={url}
                          alt={file.name}
                          draggable={false}
                          referrerPolicy="no-referrer"
                          onLoad={() => {
                            setImgLoaded(true);
                            setImgFailed(false);
                            if (!liveDominantColor && imgRef.current) {
                              const extracted = extractDominantColorFromImage(imgRef.current);
                              if (isValidHexColor(extracted)) setLiveDominantColor(extracted);
                            }
                          }}
                          onError={() => {
                            setImgLoaded(false);
                            setImgFailed(true);
                          }}
                          className={`${minimalHud ? 'max-h-[84vh]' : 'max-h-[64vh]'} max-w-full object-contain select-none ${
                            isPanning ? '' : 'transition-all duration-300 ease-out'
                          } ${imgLoaded ? 'opacity-100' : 'opacity-0 absolute'}`}
                          style={{
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg) scaleX(${flipX ? -1 : 1}) scaleY(${flipY ? -1 : 1})`,
                            filter: getImageFilterCss(filterId),
                          }}
                        />
                      )}
                    </div>

                    {/* Floating Image Studio Dock */}
                    {!minimalHud && (
                      <div className="flex items-center gap-2 flex-wrap justify-center px-3 py-2 rounded-xl border border-white/15 bg-[#0C1220]/82 backdrop-blur-md shadow-xl">
                        {/* Zoom Controls */}
                        <div className="flex items-center gap-1 pr-2 border-r border-white/12">
                          <button
                            type="button"
                            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                            aria-label="ছোট করুন"
                            className="p-1.5 rounded-md hover:bg-white/12 cursor-pointer"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[11px] font-mono tabular-nums w-10 text-center text-slate-300">
                            {Math.round(zoom * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                            aria-label="বড় করুন"
                            className="p-1.5 rounded-md hover:bg-white/12 cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setZoom(1);
                              setPan({ x: 0, y: 0 });
                              setRotation(0);
                              setFlipX(false);
                              setFlipY(false);
                              setFilterId('original');
                            }}
                            aria-label="রিসেট করুন"
                            title="সব রিসেট করুন (0)"
                            className="p-1.5 rounded-md hover:bg-white/12 cursor-pointer"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Rotate & Flip */}
                        <div className="flex items-center gap-1 pr-2 border-r border-white/12">
                          <button
                            type="button"
                            onClick={() => setRotation((r) => (r + 90) % 360)}
                            aria-label="৯০ ডিগ্রি ঘোরান"
                            title="ঘোরান (R)"
                            className="p-1.5 rounded-md hover:bg-white/12 cursor-pointer"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlipX((v) => !v)}
                            aria-label="আড়াআড়ি উল্টান"
                            className={`p-1.5 rounded-md cursor-pointer ${flipX ? 'bg-[#91A8FF]/25 text-[#91A8FF]' : 'hover:bg-white/12'}`}
                          >
                            <FlipHorizontal2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlipY((v) => !v)}
                            aria-label="উল্লম্বভাবে উল্টান"
                            className={`p-1.5 rounded-md cursor-pointer ${flipY ? 'bg-[#91A8FF]/25 text-[#91A8FF]' : 'hover:bg-white/12'}`}
                          >
                            <FlipVertical2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Live Aesthetic Filter Presets */}
                        <div className="flex items-center gap-1">
                          {IMAGE_FILTER_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setFilterId(preset.id)}
                              className={`px-2.5 py-1 rounded-md text-[11px] transition cursor-pointer whitespace-nowrap ${
                                filterId === preset.id
                                  ? 'bg-[#91A8FF] text-[#0C1220] font-semibold'
                                  : 'text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              {preset.labelBn}
                            </button>
                          ))}
                        </div>

                        {hasImageEdits && (
                          <button
                            type="button"
                            disabled={exportingFiltered}
                            onClick={() => void handleExportTransformedImage()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#62D6C5] text-[#0C1220] text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{exportingFiltered ? 'তৈরি হচ্ছে…' : 'সম্পাদিত PNG'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* PDF Viewer */}
                {isPdf && (
                  <iframe
                    src={url}
                    title={file.name}
                    className="w-full max-w-5xl h-[74vh] rounded-xl border border-white/15 bg-white shadow-2xl"
                  />
                )}

                {/* Cinema Video Player */}
                {isVideo && (
                  <VideoPlayerStage
                    file={file}
                    src={url}
                    onDownload={onDownload}
                    onPlayingChange={setVideoPlaying}
                    onRefreshUrl={async () => {
                      const next = await resolveUrl(file);
                      if (isSafeDownloadUrl(next)) {
                        setUrl(next);
                        return next;
                      }
                      return null;
                    }}
                  />
                )}

                {/* Unique Vinyl Monsoon Audio Player */}
                {isAudio && (
                  <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#101A2C]/90 backdrop-blur-xl p-8 text-center space-y-6 shadow-2xl">
                    <div className="relative mx-auto w-44 h-44 flex items-center justify-center">
                      {audioPlaying && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full border border-[#62D6C5]/40 mj-ripple-ring"
                        />
                      )}
                      <div
                        className={`w-40 h-40 rounded-full border-4 border-white/10 bg-[radial-gradient(circle_at_center,#1E2D47_0%,#1E2D47_18%,#0B111E_19%,#141F33_34%,#0B111E_35%,#141F33_54%,#0A0F1A_100%)] flex items-center justify-center shadow-2xl mj-vinyl-spin ${
                          audioPlaying ? '' : 'mj-vinyl-paused'
                        }`}
                      >
                        <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#91A8FF] via-[#62D6C5] to-[#EBC77C] flex items-center justify-center shadow-inner">
                          <Disc3 className="w-6 h-6 text-[#0C1220]" />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="mj-font-display text-xl leading-snug break-all">{file.name}</h3>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {formatBytesBn(file.size)}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {audioPlaying ? 'চলছে' : 'থামানো আছে'}
                      </div>
                    </div>

                    <audio
                      src={url}
                      controls
                      onPlay={() => setAudioPlaying(true)}
                      onPause={() => setAudioPlaying(false)}
                      onEnded={() => setAudioPlaying(false)}
                      className="w-full"
                    />
                  </div>
                )}

                {/* Active Unsafe Content Guard */}
                {activeContentUnsafe && (
                  <div className="w-full max-w-3xl space-y-4">
                    <div className="flex items-center gap-2.5 rounded-xl border border-[#EBC77C]/40 bg-[#EBC77C]/10 px-4 py-3 text-xs text-[#EBC77C]">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>
                        নিরাপত্তার জন্য এই সক্রিয় ফাইলটি ({file.extension.toUpperCase()}) ব্রাউজারে চালানো হয় না। কেবল নিরাপদ টেক্সট প্রিভিউ অথবা ডাউনলোড করা যাবে।
                      </span>
                    </div>
                    {textContent !== null ? (
                      <pre className="max-h-[60vh] overflow-auto rounded-xl border border-white/10 bg-[#0C1220] p-4 text-xs font-mono leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                        {textContent}
                      </pre>
                    ) : (
                      <div className="text-center py-8">
                        <button
                          type="button"
                          onClick={() => void onDownload(file)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#91A8FF] text-[#0C1220] text-sm font-semibold cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          নিরাপদে নামিয়ে নিন
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Unique Editorial Document / Code Reader */}
                {!isImage && !isPdf && !isVideo && !isAudio && !activeContentUnsafe && (
                  textContent !== null ? (
                    <div
                      className={`w-full max-w-4xl max-h-[72vh] flex flex-col rounded-2xl border overflow-hidden shadow-2xl transition-colors duration-300 ${
                        readerPaper === 'paper'
                          ? 'bg-[#F7F4EC] text-[#222938] border-[#DFD8C8]'
                          : 'bg-[#0C1322] text-[#E6ECF7] border-white/12'
                      }`}
                    >
                      {/* Reader toolbar */}
                      <div
                        className={`flex items-center justify-between gap-2 flex-wrap px-4 py-2.5 border-b text-xs shrink-0 ${
                          readerPaper === 'paper' ? 'border-[#DFD8C8] bg-[#EFEADF]' : 'border-white/10 bg-[#101A2C]'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setReaderMode('reader')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md transition cursor-pointer ${
                              readerMode === 'reader'
                                ? readerPaper === 'paper'
                                  ? 'bg-[#222938] text-white'
                                  : 'bg-[#91A8FF] text-[#0C1220] font-semibold'
                                : 'opacity-70 hover:opacity-100'
                            }`}
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>পাঠ্য রূপ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReaderMode('raw')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md transition cursor-pointer ${
                              readerMode === 'raw'
                                ? readerPaper === 'paper'
                                  ? 'bg-[#222938] text-white'
                                  : 'bg-[#91A8FF] text-[#0C1220] font-semibold'
                                : 'opacity-70 hover:opacity-100'
                            }`}
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>মূল লেখা</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <div className="relative">
                            <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 opacity-60" />
                            <input
                              type="text"
                              value={docSearch}
                              onChange={(e) => setDocSearch(e.target.value)}
                              placeholder="ভেতরে খুঁজুন…"
                              aria-label="ডকুমেন্টের ভেতরে খুঁজুন"
                              className={`w-32 sm:w-40 pl-6 pr-2 py-1 rounded-md border text-[11px] outline-none ${
                                readerPaper === 'paper'
                                  ? 'border-[#D4CCB9] bg-white/80 text-[#222938]'
                                  : 'border-white/15 bg-black/25 text-white'
                              }`}
                            />
                          </div>
                          {docSearch.trim() && (
                            <span className="text-[11px] tabular-nums opacity-75">
                              {formatNumberBn(docMatchCount)} মিল
                            </span>
                          )}

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => setReaderFontSize((s) => Math.max(12, s - 2))}
                              aria-label="লেখা ছোট করুন"
                              className="px-1.5 py-1 rounded hover:bg-black/10 cursor-pointer font-mono"
                            >
                              A-
                            </button>
                            <button
                              type="button"
                              onClick={() => setReaderFontSize((s) => Math.min(26, s + 2))}
                              aria-label="লেখা বড় করুন"
                              className="px-1.5 py-1 rounded hover:bg-black/10 cursor-pointer font-mono"
                            >
                              A+
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => setReaderPaper((p) => (p === 'paper' ? 'night' : 'paper'))}
                            aria-label="পড়ার পটভূমি বদলান"
                            className="p-1.5 rounded hover:bg-black/10 cursor-pointer"
                          >
                            {readerPaper === 'paper' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-[#EBC77C]" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyDocText()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-black/10 cursor-pointer"
                          >
                            {copiedText ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span className="hidden sm:inline">{copiedText ? 'কপি হয়েছে' : 'কপি'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Reader body */}
                      <div className="flex-1 overflow-auto p-6 sm:p-9">
                        {readerMode === 'reader' ? (
                          <article
                            className="max-w-2xl mx-auto space-y-4 leading-[1.85]"
                            style={{ fontSize: `${readerFontSize}px` }}
                          >
                            {readableBlocks.map((block, i) => {
                              if (block.type === 'h1') {
                                return (
                                  <h1 key={i} className="mj-font-display text-[1.75em] leading-snug pt-1">
                                    {renderHighlightedText(block.text, docSearch)}
                                  </h1>
                                );
                              }
                              if (block.type === 'h2') {
                                return (
                                  <h2 key={i} className="mj-font-display text-[1.35em] leading-snug pt-2">
                                    {renderHighlightedText(block.text, docSearch)}
                                  </h2>
                                );
                              }
                              if (block.type === 'h3') {
                                return (
                                  <h3 key={i} className="font-semibold text-[1.12em] pt-1">
                                    {renderHighlightedText(block.text, docSearch)}
                                  </h3>
                                );
                              }
                              if (block.type === 'quote') {
                                return (
                                  <blockquote
                                    key={i}
                                    className={`mj-font-display italic px-5 py-3 rounded-xl border text-[1.05em] ${
                                      readerPaper === 'paper'
                                        ? 'border-[#D9D0BA] bg-[#EFEADF]/75 text-[#374151]'
                                        : 'border-white/12 bg-white/5 text-[#CBD5E1]'
                                    }`}
                                  >
                                    {renderHighlightedText(block.text, docSearch)}
                                  </blockquote>
                                );
                              }
                              if (block.type === 'list') {
                                return (
                                  <ul key={i} className="list-disc pl-6 space-y-1.5">
                                    {block.items.map((item, j) => (
                                      <li key={j}>{renderHighlightedText(item, docSearch)}</li>
                                    ))}
                                  </ul>
                                );
                              }
                              if (block.type === 'code') {
                                return (
                                  <pre
                                    key={i}
                                    className={`overflow-x-auto rounded-xl border p-4 font-mono text-[0.82em] leading-relaxed ${
                                      readerPaper === 'paper'
                                        ? 'bg-[#202A39] text-[#EEF2FA] border-[#202A39]'
                                        : 'bg-black/40 text-[#91A8FF] border-white/10'
                                    }`}
                                  >
                                    {block.text}
                                  </pre>
                                );
                              }
                              if (block.type === 'hr') {
                                return (
                                  <hr
                                    key={i}
                                    className={readerPaper === 'paper' ? 'border-[#D9D0BA] my-6' : 'border-white/12 my-6'}
                                  />
                                );
                              }
                              return <p key={i}>{renderHighlightedText(block.text, docSearch)}</p>;
                            })}
                          </article>
                        ) : (
                          <div className="font-mono text-xs sm:text-sm leading-relaxed space-y-0.5">
                            {textContent.split('\n').map((line, idx) => (
                              <div key={idx} className="flex gap-4">
                                <span className="w-9 shrink-0 text-right select-none opacity-40 tabular-nums">
                                  {idx + 1}
                                </span>
                                <span className="whitespace-pre-wrap break-words flex-1">
                                  {renderHighlightedText(line || ' ', docSearch)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Reader footer stats */}
                      {docStats && (
                        <div
                          className={`flex items-center justify-between gap-3 px-4 py-2 border-t text-[11px] tabular-nums shrink-0 ${
                            readerPaper === 'paper' ? 'border-[#DFD8C8] text-[#5A677B]' : 'border-white/10 text-slate-400'
                          }`}
                        >
                          <span>
                            {formatNumberBn(docStats.words)} শব্দ
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {formatNumberBn(docStats.lines)} লাইন
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {formatNumberBn(docStats.chars)} অক্ষর
                          </span>
                          <span>প্রায় {formatNumberBn(docStats.readMinutes)} মিনিট পড়া</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="max-w-md rounded-2xl border border-white/15 bg-[#121D30]/90 p-8 text-center space-y-4 shadow-2xl">
                      <div className="flex justify-center">
                        <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="mj-font-display text-xl break-all">{file.name}</h3>
                        <p className="text-xs text-slate-400">
                          এই ফরম্যাটের সরাসরি প্রিভিউ সমর্থিত নয়। মূল ফাইলটি নামিয়ে নিয়ে খুলতে পারবেন।
                        </p>
                      </div>
                      <div className="text-xs text-slate-400 space-y-1 border-t border-white/10 pt-3 tabular-nums">
                        <div>আকার: {formatBytesBn(file.size)}</div>
                        <div>আপলোড: {formatDateTimeBn(file.createdAt)}</div>
                        <div>ধরন: {file.mimeType}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDownload(file)}
                        className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#91A8FF] text-[#0C1220] text-sm font-semibold cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        নামিয়ে নিন
                      </button>
                    </div>
                  )
                )}
              </>
            )}

            {/* QR Overlay */}
            {showQr && (
              <div className="absolute right-4 top-4 z-30 w-64 rounded-xl border border-white/15 bg-[#131F33]/95 backdrop-blur-md p-4 space-y-3 shadow-2xl mj-modal-in">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-medium">অন্য ডিভাইসে খুলুন</div>
                  <button
                    type="button"
                    aria-label="QR বন্ধ করুন"
                    onClick={() => setShowQr(false)}
                    className="p-1 rounded hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {qrDataUrl && (
                  <img src={qrDataUrl} alt="হ্যান্ডঅফ QR কোড" className="w-full rounded-lg bg-white p-2" />
                )}
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  আপনার অন্য অনুমোদিত ডিভাইসে স্ক্যান করে এই ফাইলটি সরাসরি খুলুন। পিন লগইন ছাড়া এটি খুলবে না।
                </p>
              </div>
            )}
          </div>

          {/* Bottom Filmstrip Rail (real thumbnails when available) */}
          {filmstripSlice.length > 1 && !(minimalHud && isImage) && (
            <div className="border-t border-white/10 bg-[#080D18]/80 backdrop-blur-md px-4 py-2 shrink-0">
              <div className="flex items-center justify-center gap-2 overflow-x-auto">
                {filmstripSlice.map((item) => {
                  const active = item.id === file.id;
                  const hasThumb = Boolean(item.thumbDataUrl);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectFile(item)}
                      title={item.name}
                      aria-label={`${item.name} প্রিভিউ খুলুন`}
                      className={`group shrink-0 flex items-center gap-2 rounded-lg border text-left transition cursor-pointer overflow-hidden ${
                        hasThumb ? 'p-0.5 w-14 h-10 justify-center' : 'px-2.5 py-1.5 max-w-[160px]'
                      } ${
                        active
                          ? 'border-[#91A8FF] bg-[#91A8FF]/18 text-white scale-[1.05] shadow-md shadow-[#91A8FF]/20'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/35 opacity-80 hover:opacity-100'
                      }`}
                    >
                      {hasThumb ? (
                        <img
                          src={item.thumbDataUrl!}
                          alt={item.name}
                          className="w-full h-full object-cover rounded-[5px]"
                        />
                      ) : (
                        <>
                          <FileTypeIcon category={item.category} extension={item.extension} size="sm" />
                          <span className="text-[11px] truncate">{item.name}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Inspector Drawer */}
        {showInspector && (
          <aside className="w-80 max-w-[90vw] border-l border-white/10 bg-[#0C1424]/95 backdrop-blur-md p-5 overflow-y-auto space-y-5 shrink-0 mj-slide-up">
            <div className="flex items-center justify-between">
              <h3 className="mj-font-display text-base">ফাইলের বিবরণ</h3>
              <button
                type="button"
                onClick={() => setShowInspector(false)}
                aria-label="বিবরণ বন্ধ করুন"
                className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-300 border-b border-white/10 pb-4">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">ধরন</span>
                <span>{CATEGORY_LABELS_BN[file.category]}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">আকার</span>
                <span className="tabular-nums">{formatBytesBn(file.size)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">আপলোড</span>
                <span className="text-right">{formatDateTimeBn(file.createdAt)}</span>
              </div>
              {file.capturedAt && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">তোলার তারিখ</span>
                  <span className="text-right text-[#EBC77C]">{formatDateTimeBn(file.capturedAt)}</span>
                </div>
              )}
              {backdropTint && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">মূল রং</span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase">
                    <span
                      className="w-3 h-3 rounded-full border border-white/25"
                      style={{ backgroundColor: backdropTint }}
                    />
                    {backdropTint}
                  </span>
                </div>
              )}
              {file.checksum && (
                <div className="pt-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">SHA-256 চেকসাম</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyHash()}
                      className="inline-flex items-center gap-1 text-[11px] text-[#91A8FF] hover:underline cursor-pointer"
                    >
                      {copiedHash ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedHash ? 'কপি হয়েছে' : 'কপি'}</span>
                    </button>
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 break-all bg-black/30 rounded p-2">
                    {file.checksum}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <Tag className="w-3.5 h-3.5 text-[#62D6C5]" />
                <span>ট্যাগসমূহ</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {file.tags.length === 0 ? (
                  <span className="text-[11px] text-slate-400">এখনও কোনো ট্যাগ নেই।</span>
                ) : (
                  file.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 text-xs text-[#62D6C5]"
                    >
                      <span>#{tag}</span>
                      {onUpdateFileMeta && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveTag(tag)}
                          aria-label={`${tag} ট্যাগ মুছুন`}
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
              {onUpdateFileMeta && (
                <form onSubmit={(e) => void handleAddTag(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    maxLength={40}
                    placeholder="নতুন ট্যাগ…"
                    className="flex-1 min-w-0 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs outline-none focus:border-[#91A8FF]"
                  />
                  <button
                    type="submit"
                    disabled={savingMeta || !tagDraft.trim()}
                    aria-label="ট্যাগ যোগ করুন"
                    className="p-1.5 rounded-lg bg-[#91A8FF] text-[#0C1220] disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>

            {onUpdateFileMeta && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <label htmlFor="preview-desc" className="text-xs font-medium text-slate-200 block">
                  বিবরণ বা নোট
                </label>
                <textarea
                  id="preview-desc"
                  rows={4}
                  maxLength={600}
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  placeholder="ফাইলটি সম্পর্কে ছোট নোট লিখুন…"
                  className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-xs leading-relaxed outline-none focus:border-[#91A8FF] resize-y"
                />
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() => void handleSaveDescription()}
                  className="w-full py-2 rounded-lg bg-[#62D6C5]/20 border border-[#62D6C5]/40 text-[#62D6C5] text-xs font-medium hover:bg-[#62D6C5]/30 disabled:opacity-50 cursor-pointer"
                >
                  {savingMeta ? 'সংরক্ষণ হচ্ছে…' : 'বিবরণ সংরক্ষণ করুন'}
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
              <div className="font-medium text-slate-300">দ্রুত কিবোর্ড</div>
              <div>← / → : আগের বা পরের ফাইল</div>
              <div>Space : স্লাইডশো চালু / বন্ধ</div>
              <div>R : ছবি ঘোরান · I : বিবরণ</div>
              <div>Esc : প্রিভিউ বন্ধ করুন</div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

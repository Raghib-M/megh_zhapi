import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Info,
  Maximize2,
  Plus,
  QrCode,
  RotateCw,
  ShieldAlert,
  Star,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { FileItem } from '../types/cloud';
import { isActiveContentFile, isSafeDownloadUrl, isTextPreviewable } from '../utils/fileHelpers';
import { CATEGORY_LABELS_BN, formatBytesBn, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';
import { FileTypeIcon } from './FileTypeIcon';

interface FilePreviewModalProps {
  file: FileItem | null;
  files: FileItem[];
  onClose: () => void;
  onSelectFile: (file: FileItem) => void;
  onDownload: (file: FileItem) => Promise<void>;
  onToggleStar: (file: FileItem) => Promise<void>;
  onUpdateFileMeta?: (file: FileItem, patch: { tags?: string[]; description?: string }) => Promise<void>;
  resolveUrl: (file: FileItem) => Promise<string>;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  files,
  onClose,
  onSelectFile,
  onDownload,
  onToggleStar,
  onUpdateFileMeta,
  resolveUrl,
}) => {
  const [url, setUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showInspector, setShowInspector] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    if (!file) return;
    setDescDraft(file.description || '');
    setTagDraft('');
  }, [file?.id, file?.description]);

  useEffect(() => {
    if (!file) return;
    let active = true;
    let createdBlobUrl: string | null = null;
    setZoom(1);
    setRotation(0);
    setTextContent(null);
    setShowQr(false);
    setQrDataUrl('');
    setError(null);
    setUrl('');
    setLoading(true);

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
              setTextContent(raw.slice(0, 60_000));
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

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape') onClose();
      const idx = files.findIndex((f) => f.id === file.id);
      if (e.key === 'ArrowRight' && idx >= 0 && idx < files.length - 1) {
        onSelectFile(files[idx + 1]);
      }
      if (e.key === 'ArrowLeft' && idx > 0) {
        onSelectFile(files[idx - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, files, onClose, onSelectFile]);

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

  const currentIdx = files.findIndex((f) => f.id === file.id);
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < files.length - 1;
  const activeContentUnsafe = isActiveContentFile(file.extension, file.mimeType);
  const isImage = file.category === 'image' && !activeContentUnsafe;
  const isPdf = file.extension.toLowerCase() === 'pdf' || file.mimeType === 'application/pdf';
  const isVideo = file.category === 'video';
  const isAudio = file.category === 'audio';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`প্রিভিউ: ${file.name}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#080C16]/95 text-[#EEF2FA] backdrop-blur-sm"
    >
      {/* Top toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 md:px-6 h-16 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
          <div className="min-w-0">
            <h2 className="text-sm md:text-base font-medium truncate">{file.name}</h2>
            <div className="text-xs text-slate-400 tabular-nums">
              {CATEGORY_LABELS_BN[file.category]}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {formatBytesBn(file.size)}
              {file.width && file.height ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {formatNumberBn(file.width)} × {formatNumberBn(file.height)} পিক্সেল
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isImage && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="ছোট করুন"
                className="hidden sm:inline-flex p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                }}
                aria-label="স্বাভাবিক আকার"
                className="hidden sm:inline-flex p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="বড় করুন"
                className="hidden sm:inline-flex p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                aria-label="ছবি ৯০ ডিগ্রি ঘোরান"
                title="ঘোরান"
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowInspector((prev) => !prev)}
            aria-label="তথ্য ও ট্যাগ"
            title="তথ্য ও ট্যাগ"
            className={`p-2 rounded-lg transition cursor-pointer ${
              showInspector ? 'bg-white/20 text-[#62D6C5]' : 'hover:bg-white/10'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleQr()}
            aria-label="অন্য ডিভাইসে খুলুন (QR)"
            title="অন্য ডিভাইসে খুলুন"
            className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
          </button>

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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#91A8FF] text-[#0C1220] text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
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

      {/* Main preview area + optional inspector drawer */}
      <div className="relative flex-1 flex overflow-hidden">
        <div className="relative flex-1 flex items-center justify-center overflow-auto p-4 md:p-8">
          {hasPrev && (
            <button
              type="button"
              aria-label="আগের ফাইল"
              onClick={() => onSelectFile(files[currentIdx - 1])}
              className="fixed left-3 md:left-6 top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {hasNext && (
            <button
              type="button"
              aria-label="পরের ফাইল"
              onClick={() => onSelectFile(files[currentIdx + 1])}
              className={`fixed top-1/2 -translate-y-1/2 z-10 p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition cursor-pointer ${
                showInspector ? 'right-3 md:right-[340px]' : 'right-3 md:right-6'
              }`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {loading && <div className="text-sm text-slate-300">প্রিভিউ প্রস্তুত হচ্ছে…</div>}

          {!loading && error && (
            <div className="max-w-md rounded-xl border border-rose-400/30 bg-[#172337] p-6 text-center space-y-3">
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
              {isImage && (
                <div className="flex items-center justify-center max-w-full max-h-full overflow-auto">
                  <img
                    src={url}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                    className="max-h-[75vh] max-w-full rounded-lg object-contain transition-transform duration-200"
                    style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                  />
                </div>
              )}

              {isPdf && (
                <iframe
                  src={url}
                  title={file.name}
                  className="w-full max-w-5xl h-[78vh] rounded-lg border border-white/15 bg-white"
                />
              )}

              {isVideo && (
                <video
                  src={url}
                  controls
                  playsInline
                  className="max-h-[76vh] max-w-full rounded-lg border border-white/10 bg-black"
                />
              )}

              {isAudio && (
                <div className="w-full max-w-lg rounded-xl border border-white/15 bg-[#172337] p-8 text-center space-y-5">
                  <FileTypeIcon category="audio" extension={file.extension} size="lg" />
                  <div className="space-y-1">
                    <div className="text-lg font-medium break-all">{file.name}</div>
                    <div className="text-xs text-slate-400">{formatBytesBn(file.size)}</div>
                  </div>
                  <audio src={url} controls className="w-full" />
                </div>
              )}

              {activeContentUnsafe && (
                <div className="w-full max-w-3xl space-y-4">
                  <div className="flex items-center gap-2.5 rounded-lg border border-[#EBC77C]/40 bg-[#EBC77C]/10 px-4 py-3 text-xs text-[#EBC77C]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      নিরাপত্তার জন্য এই সক্রিয় ফাইলটি ({file.extension.toUpperCase()}) ব্রাউজারে চালানো হয় না। কেবল নিরাপদ টেক্সট প্রিভিউ অথবা ডাউনলোড করা যাবে।
                    </span>
                  </div>
                  {textContent !== null ? (
                    <pre className="max-h-[62vh] overflow-auto rounded-xl border border-white/10 bg-[#0C1220] p-4 text-xs font-mono leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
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

              {!isImage && !isPdf && !isVideo && !isAudio && !activeContentUnsafe && (
                textContent !== null ? (
                  <pre className="w-full max-w-4xl max-h-[72vh] overflow-auto rounded-xl border border-white/10 bg-[#0C1220] p-5 text-xs md:text-sm font-mono leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                    {textContent}
                  </pre>
                ) : (
                  <div className="max-w-md rounded-xl border border-white/15 bg-[#172337] p-8 text-center space-y-4">
                    <div className="flex justify-center">
                      <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-medium break-all">{file.name}</h3>
                      <p className="text-xs text-slate-400">
                        এই ফরম্যাটের সরাসরি প্রিভিউ সমর্থিত নয়। মূল ফাইলটি নামিয়ে নিয়ে খুলতে পারবেন।
                      </p>
                    </div>
                    <div className="text-xs text-slate-400 space-y-1 border-t border-white/10 pt-3">
                      <div>আকার: {formatBytesBn(file.size)}</div>
                      <div>আপলোড: {formatDateTimeBn(file.createdAt)}</div>
                      <div>ধরন: {file.mimeType}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDownload(file)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#91A8FF] text-[#0C1220] text-sm font-semibold cursor-pointer"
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
            <div className="absolute right-4 top-4 w-64 rounded-xl border border-white/15 bg-[#172337] p-4 space-y-3 shadow-2xl mj-modal-in">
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

        {/* Collapsible Details, Tags & Description Inspector */}
        {showInspector && (
          <aside className="w-80 max-w-[90vw] border-l border-white/10 bg-[#101827] p-5 overflow-y-auto space-y-5 shrink-0 mj-slide-up">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">ফাইলের বিবরণ</h3>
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

            {/* Tags editor */}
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-[11px] text-slate-100"
                    >
                      <span>{tag}</span>
                      {onUpdateFileMeta && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveTag(tag)}
                          aria-label={`${tag} ট্যাগ মুছুন`}
                          className="hover:text-rose-400 cursor-pointer"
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

            {/* Description editor */}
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
          </aside>
        )}
      </div>
    </div>
  );
};

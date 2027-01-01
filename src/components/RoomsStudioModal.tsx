import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Film,
  Lock,
  Mail,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Tv,
  Unlock,
  X,
} from 'lucide-react';
import type { FileItem } from '../types/cloud';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { pickOnThisDayMemory } from '../utils/skyTheme';
import { buildYearInReviewCards, exportStoryCardToPng } from '../utils/livingCalendar';
import {
  buildMemoryFilmFrames,
  buildSmartAlbums,
  exportPostcardToPng,
  suggestTitleAndTags,
} from '../utils/organiseEnjoyShare';
import {
  createVaultCapsule,
  createVaultShare,
  deletePdfBookmark,
  deleteVaultCapsule,
  fetchPdfBookmarks,
  fetchVaultCapsules,
  fetchVaultShares,
  openVaultCapsule,
  revokeVaultShare,
  savePdfBookmark,
  type VaultFileShare,
  type VaultPdfBookmark,
  type VaultTimeCapsule,
} from '../services/vaultApi';

export type RoomsTab = 'organise' | 'capsule' | 'enjoy' | 'postcard';

export interface RoomsStudioPanelProps {
  token: string;
  files: FileItem[];
  initialTab?: RoomsTab;
  onApplyMetadata?: (file: FileItem, patch: { name: string; tags: string[] }) => Promise<void> | void;
  onPreviewFile?: (file: FileItem) => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

function daysRemainingUntil(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return 0;
  const now = Date.now();
  return Math.max(0, Math.ceil((target - now) / (24 * 60 * 60 * 1000)));
}

function isShareActive(share: VaultFileShare): boolean {
  if (share.revoked) return false;
  const exp = new Date(share.expiresAt).getTime();
  return !Number.isNaN(exp) && exp > Date.now();
}

function getSharePublicUrl(share: VaultFileShare): string {
  if (share.publicPath) {
    if (share.publicPath.startsWith('http')) return share.publicPath;
    if (typeof window !== 'undefined') return `${window.location.origin}${share.publicPath}`;
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?share=${encodeURIComponent(share.token)}`;
}

export const RoomsStudioPanel: React.FC<RoomsStudioPanelProps> = ({
  token,
  files,
  initialTab = 'organise',
  onApplyMetadata,
  onPreviewFile,
  onNotify,
}) => {
  const [tab, setTab] = useState<RoomsTab>(initialTab);

  // Organise — undo stack for suggested title/tag changes
  const [undoPatch, setUndoPatch] = useState<{ file: FileItem; prevName: string; prevTags: string[] } | null>(null);
  const [appliedMap, setAppliedMap] = useState<Record<string, { name: string; tags: string[] }>>({});

  const activeFiles = useMemo(() => files.filter((f) => !f.trashed), [files]);
  const albums = useMemo(() => buildSmartAlbums(activeFiles), [activeFiles]);
  const onThisDay = useMemo(() => pickOnThisDayMemory(activeFiles), [activeFiles]);
  const filmFrames = useMemo(() => buildMemoryFilmFrames(activeFiles), [activeFiles]);
  const storyCards = useMemo(() => buildYearInReviewCards(activeFiles), [activeFiles]);
  const pdfFiles = useMemo(() => activeFiles.filter((f) => f.extension.toLowerCase() === 'pdf'), [activeFiles]);
  const audioFiles = useMemo(() => activeFiles.filter((f) => f.category === 'audio'), [activeFiles]);
  const suggestCandidates = useMemo(() => activeFiles.slice(0, 4), [activeFiles]);

  // Time Capsule (সময়-সিন্দুক) — D1-backed with explicit file picker & server-side redaction
  const [capsules, setCapsules] = useState<VaultTimeCapsule[]>([]);
  const [capsulesLoading, setCapsulesLoading] = useState(false);
  const [capsuleBusy, setCapsuleBusy] = useState(false);
  const [capsuleTitle, setCapsuleTitle] = useState('');
  const [capsuleLetter, setCapsuleLetter] = useState('');
  const [capsuleDate, setCapsuleDate] = useState('2027-06-15');
  const [selectedCapsuleFileIds, setSelectedCapsuleFileIds] = useState<string[]>([]);
  const [openingCapsule, setOpeningCapsule] = useState<VaultTimeCapsule | null>(null);

  // Enjoy — Memory film, vinyl room, D1 PDF bookmarks, TV rainy window
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [filmIdx, setFilmIdx] = useState(0);
  const [vinylSpinning, setVinylSpinning] = useState(false);
  const [rainyTv, setRainyTv] = useState(false);
  const [selectedPdfId, setSelectedPdfId] = useState<string>('');
  const [bookmarks, setBookmarks] = useState<VaultPdfBookmark[]>([]);
  const [bookmarkPageInput, setBookmarkPageInput] = useState('1');
  const [bookmarkNoteInput, setBookmarkNoteInput] = useState('');
  const [bookmarkBusy, setBookmarkBusy] = useState(false);

  // Share — Real D1 Postcards (পোস্টকার্ড)
  const [shares, setShares] = useState<VaultFileShare[]>([]);
  const [sharesLoading, setSharesLoading] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [selectedShareFileId, setSelectedShareFileId] = useState<string>('');
  const [pcTitle, setPcTitle] = useState('বর্ষার বিকেল');
  const [pcMessage, setPcMessage] = useState('মেঘলা আকাশ আর বৃষ্টির গন্ধ মাখা এই স্মৃতিটি তোমার জন্য।');
  const [pcExpiry, setPcExpiry] = useState<1 | 7 | 30>(7);
  const [copiedCardId, setCopiedCardId] = useState<string | null>(null);
  const [storyIdx, setStoryIdx] = useState(0);

  const notify = (msg: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    if (onNotify) onNotify(msg, tone);
  };

  // Default selected PDF and share file to first real file when available
  useEffect(() => {
    if (!selectedPdfId && pdfFiles.length > 0) {
      setSelectedPdfId(pdfFiles[0].id);
    }
  }, [pdfFiles, selectedPdfId]);

  useEffect(() => {
    if (!selectedShareFileId && activeFiles.length > 0) {
      setSelectedShareFileId(activeFiles[0].id);
    }
  }, [activeFiles, selectedShareFileId]);

  // Load real D1 data when tab becomes active
  useEffect(() => {
    if (!token) return;
    let active = true;
    if (tab === 'capsule') {
      setCapsulesLoading(true);
      fetchVaultCapsules(token)
        .then((rows) => {
          if (active) setCapsules(rows);
        })
        .catch((err) => {
          if (active) notify(err instanceof Error ? err.message : 'সময়-সিন্দুক লোড করা যায়নি।', 'error');
        })
        .finally(() => {
          if (active) setCapsulesLoading(false);
        });
    } else if (tab === 'postcard') {
      setSharesLoading(true);
      fetchVaultShares(token)
        .then((rows) => {
          if (active) setShares(rows);
        })
        .catch((err) => {
          if (active) notify(err instanceof Error ? err.message : 'পোস্টকার্ড তালিকা লোড করা যায়নি।', 'error');
        })
        .finally(() => {
          if (active) setSharesLoading(false);
        });
    } else if (tab === 'enjoy') {
      fetchPdfBookmarks(token)
        .then((rows) => {
          if (active) setBookmarks(rows);
        })
        .catch(() => {
          // non-fatal
        });
    }
    return () => {
      active = false;
    };
  }, [tab, token]);

  useEffect(() => {
    if (!filmPlaying || filmFrames.length <= 1) return;
    const id = window.setInterval(() => setFilmIdx((i) => (i + 1) % filmFrames.length), 2800);
    return () => window.clearInterval(id);
  }, [filmPlaying, filmFrames.length]);

  const currentFrame = filmFrames[filmIdx % Math.max(1, filmFrames.length)];
  const currentStoryCard = storyCards[storyIdx % Math.max(1, storyCards.length)];
  const activePdf = pdfFiles.find((p) => p.id === selectedPdfId) || pdfFiles[0];
  const activeAudio = audioFiles[0];
  const selectedShareFile = activeFiles.find((f) => f.id === selectedShareFileId) || activeFiles[0];

  const handleApplySuggestion = async (file: FileItem, nextTitle: string, nextTags: string[]) => {
    const prevName = appliedMap[file.id]?.name ?? file.name;
    const prevTags = appliedMap[file.id]?.tags ?? file.tags;
    const nextFileName = file.extension ? `${nextTitle}.${file.extension}` : nextTitle;
    setUndoPatch({ file, prevName, prevTags });
    setAppliedMap((prev) => ({ ...prev, [file.id]: { name: nextFileName, tags: nextTags } }));
    if (onApplyMetadata) {
      await onApplyMetadata(file, { name: nextFileName, tags: nextTags });
    }
    notify(`“${nextFileName}” প্রয়োগ করা হয়েছে — চাইলে পূর্বাবস্থায় ফেরানো যাবে।`, 'success');
  };

  const handleUndo = async () => {
    if (!undoPatch) return;
    const { file, prevName, prevTags } = undoPatch;
    setAppliedMap((prev) => {
      const next = { ...prev };
      delete next[file.id];
      return next;
    });
    if (onApplyMetadata) {
      await onApplyMetadata(file, { name: prevName, tags: prevTags });
    }
    setUndoPatch(null);
    notify('আগের শিরোনাম ও ট্যাগে ফিরিয়ে নেওয়া হয়েছে।', 'info');
  };

  const toggleCapsuleFile = (fileId: string) => {
    setSelectedCapsuleFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const handleSealCapsule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capsuleTitle.trim() && !capsuleLetter.trim()) {
      notify('অনুগ্রহ করে সিন্দুকের নাম বা চিঠির লেখা লিখুন।', 'warning');
      return;
    }
    setCapsuleBusy(true);
    try {
      const created = await createVaultCapsule(token, {
        title: capsuleTitle.trim() || 'ভবিষ্যতের চিঠি',
        letter: capsuleLetter.trim(),
        fileIds: selectedCapsuleFileIds,
        unlockDateIso: capsuleDate,
      });
      setCapsules((prev) => [created, ...prev]);
      setCapsuleTitle('');
      setCapsuleLetter('');
      setSelectedCapsuleFileIds([]);
      notify('সময়-সিন্দুক সার্ভারে (D1) নিরাপদে সিল করা হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সময়-সিন্দুক সিল করা যায়নি।', 'error');
    } finally {
      setCapsuleBusy(false);
    }
  };

  const handleOpenCapsule = async (cap: VaultTimeCapsule) => {
    setCapsuleBusy(true);
    try {
      const unlocked = await openVaultCapsule(token, cap.id);
      setOpeningCapsule(unlocked);
      setCapsules((prev) => prev.map((c) => (c.id === unlocked.id ? unlocked : c)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সময়-সিন্দুক এখনো খোলা যাবে না।', 'warning');
    } finally {
      setCapsuleBusy(false);
    }
  };

  const handleDeleteCapsule = async (cap: VaultTimeCapsule) => {
    try {
      await deleteVaultCapsule(token, cap.id);
      setCapsules((prev) => prev.filter((item) => item.id !== cap.id));
      if (openingCapsule?.id === cap.id) setOpeningCapsule(null);
      notify('সময়-সিন্দুক সরানো হয়েছে।', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সময়-সিন্দুক সরানো যায়নি।', 'error');
    }
  };

  const handleSaveBookmark = async () => {
    if (!activePdf) {
      notify('বুকমার্ক রাখার জন্য আগে একটি PDF ফাইল আপলোড করুন।', 'warning');
      return;
    }
    const pageNo = Math.max(1, Math.floor(Number(bookmarkPageInput) || 1));
    setBookmarkBusy(true);
    try {
      const saved = await savePdfBookmark(token, {
        fileId: activePdf.id,
        pageNumber: pageNo,
        noteBn: bookmarkNoteInput.trim() || `পৃষ্ঠা ${formatNumberBn(pageNo)}`,
      });
      setBookmarks((prev) => {
        const filtered = prev.filter(
          (b) => !(b.fileId === saved.fileId && b.pageNumber === saved.pageNumber)
        );
        return [saved, ...filtered];
      });
      setBookmarkNoteInput('');
      notify('PDF বুকমার্ক D1 ডেটাবেসে সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বুকমার্ক সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleDeleteBookmark = async (bm: VaultPdfBookmark) => {
    try {
      await deletePdfBookmark(token, bm.id);
      setBookmarks((prev) => prev.filter((item) => item.id !== bm.id));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বুকমার্ক মুছা যায়নি।', 'error');
    }
  };

  const handleCreatePostcard = async () => {
    if (!selectedShareFile) {
      notify('শেয়ার করার জন্য একটি ফাইল নির্বাচন করুন।', 'warning');
      return;
    }
    setShareBusy(true);
    try {
      const created = await createVaultShare(token, {
        fileId: selectedShareFile.id,
        title: pcTitle.trim() || 'বর্ষার বিকেল',
        messageBn: pcMessage.trim(),
        accentHex: selectedShareFile.dominantColor || '#5FC9BC',
        expiryDays: pcExpiry,
      });
      setShares((prev) => [created, ...prev]);
      const url = getSharePublicUrl(created);
      void navigator.clipboard?.writeText(url).catch(() => undefined);
      setCopiedCardId(created.id);
      window.setTimeout(() => setCopiedCardId((cur) => (cur === created.id ? null : cur)), 2500);
      notify('বাস্তব শেয়ার লিংক তৈরি ও কপি করা হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'পোস্টকার্ড শেয়ার তৈরি করা যায়নি।', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    try {
      await revokeVaultShare(token, shareId);
      setShares((prev) =>
        prev.map((s) => (s.id === shareId ? { ...s, revoked: true } : s))
      );
      notify('পোস্টকার্ড লিংক বাতিল করা হয়েছে।', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'লিংক বাতিল করা যায়নি।', 'error');
    }
  };

  const fileById = useMemo(() => {
    const map = new Map<string, FileItem>();
    for (const f of files) map.set(f.id, f);
    return map;
  }, [files]);

  return (
    <div className="space-y-6">
      {/* Clean single-line underline tabs */}
      <div
        role="tablist"
        aria-label="ঘর, সিন্দুক ও পোস্টকার্ড বিভাগ"
        className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-5 border-b border-[var(--mj-border)] text-xs sm:text-sm"
      >
        {([
          { id: 'organise', label: 'স্মার্ট অ্যালবাম', shortLabel: 'অ্যালবাম', icon: Sparkles },
          { id: 'capsule', label: 'সময়-সিন্দুক', shortLabel: 'সিন্দুক', icon: Lock },
          { id: 'enjoy', label: 'উপভোগের ঘর', shortLabel: 'উপভোগ', icon: Film },
          { id: 'postcard', label: 'পোস্টকার্ড', shortLabel: 'পোস্টকার্ড', icon: Mail },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative inline-flex items-center gap-1.5 sm:gap-2 py-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-text)] font-medium' : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--mj-accent)]" />
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
              {active && <span aria-hidden="true" className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[var(--mj-accent)]" />}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Smart Albums + Suggested Titles/Tags with Preview & Undo */}
      {tab === 'organise' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-3">
            {albums.map((album) => (
              <article
                key={album.id}
                className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-4 space-y-2"
                style={{ borderTop: `2px solid ${album.accentHex}` }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--mj-text)]">{album.titleBn}</h3>
                  <span className="text-xs text-[var(--mj-accent)] tabular-nums">
                    {formatNumberBn(album.files.length)} টি
                  </span>
                </div>
                <p className="text-xs text-[var(--mj-text-muted)]">{album.subtitleBn}</p>
                <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums pt-1">
                  মোট আকার: {formatBytesBn(album.totalBytes)}
                </div>
              </article>
            ))}
          </div>

          {suggestCandidates.length > 0 && (
            <section className="space-y-3 pt-4 border-t border-[var(--mj-border)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-[var(--mj-text)]">প্রস্তাবিত শিরোনাম ও ট্যাগ (পূর্বাবস্থায় ফেরানো যায়)</h3>
                {undoPatch && (
                  <button
                    type="button"
                    onClick={() => void handleUndo()}
                    className="inline-flex items-center gap-1.5 text-xs text-[#F0803C] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>পূর্বাবস্থায় ফিরুন (Undo)</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-0 divide-y 2xl:divide-y-0 border border-[var(--mj-border)] bg-[var(--mj-bg)]/50">
                {suggestCandidates.map((file) => {
                  const suggestion = suggestTitleAndTags(file);
                  const applied = appliedMap[file.id];
                  return (
                    <div key={file.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 2xl:border-b 2xl:odd:border-r border-[var(--mj-border)]">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-[var(--mj-text-muted)] truncate">
                          বর্তমান: {applied ? applied.name : file.name}
                        </div>
                        <div className="text-sm font-medium text-[var(--mj-text)] truncate">
                          প্রস্তাব: {suggestion.suggestedTitle}
                        </div>
                        <div className="text-[11px] text-[#5FC9BC]">
                          ট্যাগ: {suggestion.suggestedTags.join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApplySuggestion(file, suggestion.suggestedTitle, suggestion.suggestedTags)}
                        className="min-h-[34px] px-3 border border-[var(--mj-accent)]/60 text-xs text-[var(--mj-accent)] hover:bg-[var(--mj-accent)] hover:text-[#0B1026] cursor-pointer shrink-0 transition-colors"
                      >
                        {applied ? 'প্রয়োগ করা হয়েছে' : 'প্রয়োগ করুন'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tab 2: Time Capsule (সময়-সিন্দুক) — D1-backed */}
      {tab === 'capsule' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSealCapsule(e)}
            className="border border-[var(--mj-accent)]/40 bg-[var(--mj-bg)]/60 p-4 sm:p-5 space-y-3"
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-[var(--mj-text)]">নতুন সময়-সিন্দুক সিল করুন</h3>
              <p className="text-xs text-[var(--mj-text-muted)]">
                নির্দিষ্ট তারিখ না আসা পর্যন্ত সার্ভার থেকেও এই চিঠি বা যুক্ত ফাইলগুলোর তালিকা পাঠানো হবে না।
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={capsuleTitle}
                onChange={(e) => setCapsuleTitle(e.target.value)}
                placeholder="সিন্দুকের নাম (যেমন: আগামী বর্ষার চিঠি)"
                aria-label="সিন্দুকের নাম"
                className="min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
              />
              <input
                type="date"
                value={capsuleDate}
                onChange={(e) => setCapsuleDate(e.target.value)}
                aria-label="খোলার তারিখ"
                required
                className="min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
              />
            </div>
            <textarea
              value={capsuleLetter}
              onChange={(e) => setCapsuleLetter(e.target.value)}
              rows={3}
              placeholder="ভবিষ্যতের নিজের জন্য একটি ছোট চিঠি লিখুন…"
              aria-label="চিঠির লেখা"
              className="w-full p-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)] resize-y"
            />

            {/* Explicit multi-file picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
                <span>ফাইল যুক্ত করুন (ঐচ্ছিক):</span>
                <span className="tabular-nums">{formatNumberBn(selectedCapsuleFileIds.length)} টি নির্বাচিত</span>
              </div>
              {activeFiles.length === 0 ? (
                <p className="text-xs text-[var(--mj-text-muted)]">এখনো কোনো ফাইল আপলোড করা হয়নি।</p>
              ) : (
                <div className="max-h-36 overflow-y-auto border border-[var(--mj-border)] bg-[var(--mj-surface)] divide-y divide-[var(--mj-border)]">
                  {activeFiles.slice(0, 50).map((f) => {
                    const checked = selectedCapsuleFileIds.includes(f.id);
                    return (
                      <label
                        key={f.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-[var(--mj-elevated)]/50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCapsuleFile(f.id)}
                          className="accent-[var(--mj-accent)]"
                        />
                        <span className="truncate flex-1 text-[var(--mj-text)]">{f.name}</span>
                        <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums shrink-0">
                          {formatBytesBn(f.size)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={capsuleBusy}
                className="min-h-[38px] inline-flex items-center gap-2 px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-55"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{capsuleBusy ? 'সিল হচ্ছে…' : 'সিল করে রাখুন'}</span>
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {capsulesLoading ? (
              <p className="text-xs text-[var(--mj-text-muted)]">সময়-সিন্দুক লোড হচ্ছে…</p>
            ) : capsules.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)]">এখনো কোনো সময়-সিন্দুক সিল করা হয়নি।</p>
            ) : (
              capsules.map((cap) => {
                const daysLeft = daysRemainingUntil(cap.unlockDateIso);
                return (
                  <article
                    key={cap.id}
                    className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-medium text-[var(--mj-text)]">{cap.title}</h4>
                      {cap.unlocked ? (
                        <Unlock className="w-4 h-4 text-[#5FC9BC] shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                      খোলার তারিখ: {cap.unlockDateIso}
                      {cap.unlocked ? ' · এখন খোলা যাবে' : ` · আরও ${formatNumberBn(daysLeft)} দিন বাকি`}
                    </p>
                    <p className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                      সংযুক্ত ফাইল: {formatNumberBn(cap.fileCount)} টি
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {cap.unlocked ? (
                        <button
                          type="button"
                          disabled={capsuleBusy}
                          onClick={() => void handleOpenCapsule(cap)}
                          className="min-h-[34px] px-3 bg-[var(--mj-accent)] text-[#0B1026] text-xs font-semibold cursor-pointer disabled:opacity-55"
                        >
                          অনুষ্ঠানসহ খুলুন
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--mj-accent)]">সার্ভারে সিল করা</span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteCapsule(cap)}
                        aria-label={`${cap.title} সরান`}
                        className="p-1.5 text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {openingCapsule && (
            <div className="border-2 border-[var(--mj-accent)] bg-[#0B1026] p-6 space-y-4 text-center">
              <p className="text-xs text-[var(--mj-accent)]">সময়-সিন্দুক উন্মোচিত</p>
              <h4 className="mj-font-display text-2xl text-[#F6F1E7]">{openingCapsule.title}</h4>
              <p className="text-sm text-[#F6F1E7]/85 max-w-lg mx-auto leading-relaxed whitespace-pre-wrap">
                {openingCapsule.letter || 'এই সিন্দুকে কোনো লিখিত বার্তা নেই।'}
              </p>
              {openingCapsule.fileIds && openingCapsule.fileIds.length > 0 && (
                <div className="max-w-md mx-auto text-left border border-[#C9A45C]/30 divide-y divide-[#C9A45C]/20">
                  {openingCapsule.fileIds.map((fid) => {
                    const matched = fileById.get(fid);
                    return (
                      <div key={fid} className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#F6F1E7]">
                        <span className="truncate">{matched ? matched.name : fid}</span>
                        {matched && onPreviewFile && (
                          <button
                            type="button"
                            onClick={() => onPreviewFile(matched)}
                            className="text-[#5FC9BC] hover:underline shrink-0 cursor-pointer"
                          >
                            খুলুন
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={() => setOpeningCapsule(null)}
                className="min-h-[34px] px-4 border border-[var(--mj-accent)] text-xs text-[var(--mj-accent)] cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Enjoy (On This Day, Memory Film, Vinyl Room, Real D1 PDF Bookmarks, TV Rainy Window) */}
      {tab === 'enjoy' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <article className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 overflow-hidden">
              <div
                className="relative h-48 flex flex-col justify-end p-5 transition-colors duration-700"
                style={{
                  background: currentFrame
                    ? `linear-gradient(180deg, rgba(11,16,38,0.18) 0%, rgba(11,16,38,0.88) 100%), ${currentFrame.accentHex}`
                    : '#10233A',
                }}
              >
                {rainyTv && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-35"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(112deg, transparent 0 26px, rgba(246,241,231,0.35) 26px 27px, transparent 27px 54px)',
                    }}
                  />
                )}
                <p className="relative text-xs text-[#C9A45C]">
                  {rainyTv ? 'টিভি বৃষ্টির জানালা মোড · ' : 'স্মৃতির চলচিত্র · '}
                  {currentFrame ? currentFrame.seasonBn : 'খালি'}
                </p>
                <h3 className="relative mj-font-display text-2xl text-[#F6F1E7] truncate">
                  {currentFrame ? currentFrame.captionBn : 'কোনো ছবি এখনো নেই'}
                </h3>
                {onThisDay && (
                  <p className="relative text-[11px] text-[#5FC9BC] mt-1">
                    {onThisDay.labelBn}: {onThisDay.file.name}
                  </p>
                )}
              </div>
              <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setFilmPlaying((v) => !v)}
                  disabled={filmFrames.length === 0}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45"
                >
                  {filmPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{filmPlaying ? 'থামান' : 'চলচিত্র চালান'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRainyTv((v) => !v)}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 border text-xs cursor-pointer ${
                    rainyTv
                      ? 'border-[var(--mj-accent)] text-[var(--mj-accent)]'
                      : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>{rainyTv ? 'বৃষ্টির জানালা: চালু' : 'বৃষ্টির জানালা'}</span>
                </button>
              </div>
            </article>

            {/* Music Room (Vinyl Player) */}
            <article className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-5 flex items-center gap-5">
              <div
                className={`w-24 h-24 rounded-full border-4 border-[#C9A45C]/35 flex items-center justify-center shrink-0 mj-vinyl-spin ${
                  vinylSpinning ? '' : 'mj-vinyl-paused'
                }`}
                style={{
                  background:
                    'radial-gradient(circle at center, #F0803C 0 12%, #0B1026 13% 24%, #1B2942 25% 48%, #0B1026 49% 100%)',
                }}
              >
                <Disc3 className="w-5 h-5 text-[#F6F1E7]/70" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs text-[var(--mj-accent)]">গানের ঘর · ভিনাইল</p>
                <h3 className="text-sm font-semibold text-[var(--mj-text)] truncate">
                  {activeAudio ? activeAudio.name : 'কোনো অডিও ফাইল এখনো নেই'}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {activeAudio && (
                    <>
                      <button
                        type="button"
                        onClick={() => setVinylSpinning((v) => !v)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 border border-[var(--mj-accent)]/60 text-xs text-[var(--mj-text)] cursor-pointer"
                      >
                        {vinylSpinning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{vinylSpinning ? 'থামান' : 'রেকর্ড ঘোরান'}</span>
                      </button>
                      {onPreviewFile && (
                        <button
                          type="button"
                          onClick={() => onPreviewFile(activeAudio)}
                          className="min-h-[34px] px-3 text-xs text-[#5FC9BC] underline cursor-pointer"
                        >
                          খুলুন
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </article>
          </div>

          {/* PDF Reading Room with D1 Bookmarks */}
          <section className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--mj-text)] inline-flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[var(--mj-accent)]" />
                <span>পড়ার ঘর · PDF বুকমার্ক (D1 সংরক্ষিত)</span>
              </h3>
            </div>

            {pdfFiles.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)]">
                বুকমার্ক রাখার জন্য আগে ভল্টে অন্তত একটি PDF ফাইল আপলোড করুন।
              </p>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={activePdf?.id || ''}
                  onChange={(e) => setSelectedPdfId(e.target.value)}
                  aria-label="PDF ফাইল নির্বাচন করুন"
                  className="sm:w-48 min-h-[36px] px-2.5 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs outline-none focus:border-[var(--mj-accent)]"
                >
                  {pdfFiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={bookmarkPageInput}
                  onChange={(e) => setBookmarkPageInput(e.target.value)}
                  aria-label="পৃষ্ঠা নম্বর"
                  className="w-full sm:w-24 min-h-[36px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
                />
                <input
                  type="text"
                  value={bookmarkNoteInput}
                  onChange={(e) => setBookmarkNoteInput(e.target.value)}
                  placeholder="সংক্ষিপ্ত নোট (যেমন: প্রিয় কবিতার লাইন)"
                  aria-label="বুকমার্ক নোট"
                  className="flex-1 min-h-[36px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
                />
                <button
                  type="button"
                  disabled={bookmarkBusy}
                  onClick={() => void handleSaveBookmark()}
                  className="min-h-[36px] px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-55"
                >
                  বুকমার্ক রাখুন
                </button>
              </div>
            )}

            {bookmarks.length > 0 && (
              <ul className="divide-y divide-[var(--mj-border)] text-xs">
                {bookmarks.map((bm) => {
                  const pdfName = fileById.get(bm.fileId)?.name || 'PDF';
                  return (
                    <li key={bm.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-[var(--mj-text)] min-w-0 truncate">
                        <strong className="font-medium text-[var(--mj-accent)]">{pdfName}</strong> · পৃষ্ঠা{' '}
                        {formatNumberBn(bm.pageNumber)} — {bm.noteBn}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBookmark(bm)}
                        className="text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer shrink-0"
                      >
                        মুছুন
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* আমার আকাশ — 8-Card Year in Review Story Viewer */}
          {currentStoryCard && (
            <section
              aria-label="আমার আকাশ সালতামামি"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') setStoryIdx((i) => (i + 1) % storyCards.length);
                if (e.key === 'ArrowLeft') setStoryIdx((i) => (i - 1 + storyCards.length) % storyCards.length);
              }}
              className="border border-[var(--mj-accent)]/55 bg-[#0B1026] p-4 sm:p-6 space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--mj-accent)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs text-[#C9A45C]">{currentStoryCard.eyebrowBn}</p>
                  <h3 className="mj-font-display text-2xl text-[#F6F1E7]">সালতামামি · ৮টি গল্পের কার্ড</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    exportStoryCardToPng(currentStoryCard, storyCards.length);
                    notify(`কার্ড ${formatNumberBn(currentStoryCard.index)} ছবি হিসেবে ডাউনলোড হচ্ছে।`, 'success');
                  }}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 border border-[#C9A45C]/60 text-xs text-[#F6F1E7] hover:border-[#C9A45C] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#C9A45C]" />
                  <span>কার্ড সেভ (PNG)</span>
                </button>
              </div>

              <div className="grid grid-cols-8 gap-1.5" aria-hidden="true">
                {storyCards.map((card, i) => (
                  <button
                    key={card.index}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setStoryIdx(i)}
                    className="h-1 cursor-pointer transition-opacity"
                    style={{
                      backgroundColor: i <= storyIdx ? card.accentHex : 'rgba(201,164,92,0.25)',
                    }}
                  />
                ))}
              </div>

              <div className="border border-dashed border-[#C9A45C]/40 px-4 py-7 sm:py-8 text-center space-y-2">
                <p className="text-xs text-[#F6F1E7]/75">{currentStoryCard.headlineBn}</p>
                <div
                  className="mj-font-display text-4xl sm:text-5xl tabular-nums"
                  style={{ color: currentStoryCard.accentHex }}
                >
                  {currentStoryCard.valueBn}
                </div>
                <p className="text-xs sm:text-sm text-[#F6F1E7]/80 max-w-md mx-auto leading-relaxed">
                  {currentStoryCard.captionBn}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-[#F6F1E7]/80">
                <button
                  type="button"
                  onClick={() => setStoryIdx((i) => (i - 1 + storyCards.length) % storyCards.length)}
                  className="min-h-[34px] inline-flex items-center gap-1 px-3 border border-[#C9A45C]/40 cursor-pointer hover:border-[#C9A45C]"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>আগেরটি</span>
                </button>
                <span className="tabular-nums text-[#C9A45C]">
                  {formatNumberBn(currentStoryCard.index)} / {formatNumberBn(storyCards.length)}
                </span>
                <button
                  type="button"
                  onClick={() => setStoryIdx((i) => (i + 1) % storyCards.length)}
                  className="min-h-[34px] inline-flex items-center gap-1 px-3 border border-[#C9A45C]/40 cursor-pointer hover:border-[#C9A45C]"
                >
                  <span>পরেরটি</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tab 4: Real D1 Postcard Sharing (পোস্টকার্ড) with Public Single-File Link, Expiry & Revoke */}
      {tab === 'postcard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--mj-text)]">নতুন পোস্টকার্ড শেয়ার লিংক বানান</h3>

              {activeFiles.length === 0 ? (
                <p className="text-xs text-[var(--mj-text-muted)]">
                  পোস্টকার্ড লিংক তৈরি করতে আগে ভল্টে অন্তত একটি ফাইল আপলোড করুন।
                </p>
              ) : (
                <>
                  <div className="space-y-1">
                    <label htmlFor="postcard-file-select" className="text-xs text-[var(--mj-text-muted)]">
                      যে ফাইলটি শেয়ার করবেন
                    </label>
                    <select
                      id="postcard-file-select"
                      value={selectedShareFile?.id || ''}
                      onChange={(e) => setSelectedShareFileId(e.target.value)}
                      className="w-full min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
                    >
                      {activeFiles.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({formatBytesBn(f.size)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    type="text"
                    value={pcTitle}
                    onChange={(e) => setPcTitle(e.target.value)}
                    aria-label="পোস্টকার্ড শিরোনাম"
                    className="w-full min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)]"
                  />
                  <textarea
                    value={pcMessage}
                    onChange={(e) => setPcMessage(e.target.value)}
                    rows={3}
                    aria-label="পোস্টকার্ড বার্তা"
                    className="w-full p-3 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-accent)] resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs">
                      {([1, 7, 30] as const).map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setPcExpiry(days)}
                          className={`min-h-[32px] px-2.5 border cursor-pointer ${
                            pcExpiry === days
                              ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/15 text-[var(--mj-text)]'
                              : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
                          }`}
                        >
                          মেয়াদ {formatNumberBn(days)} দিন
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={shareBusy}
                      onClick={() => void handleCreatePostcard()}
                      className="min-h-[36px] px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-55"
                    >
                      {shareBusy ? 'তৈরি হচ্ছে…' : 'শেয়ার লিংক তৈরি করুন'}
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Live Styled Postcard Preview */}
            <div className="border-2 border-[#C9A45C] bg-[#0B1026] p-3">
              <div className="border border-dashed border-[#C9A45C]/50 p-4 h-full flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[11px] text-[#C9A45C]">মেঘঝাঁপি · পোস্টকার্ড</p>
                    <h4 className="mj-font-display text-2xl text-[#F6F1E7] break-words">
                      {pcTitle || 'বর্ষার বিকেল'}
                    </h4>
                  </div>
                  <div className="w-12 h-14 border border-[#F0803C] flex items-center justify-center text-[10px] text-[#F0803C] shrink-0">
                    ডাক
                  </div>
                </div>
                <p className="text-sm text-[#F6F1E7]/85 leading-relaxed">{pcMessage}</p>
                <div className="flex items-center justify-between text-[11px] text-[#C9A45C]/85 tabular-nums pt-2 border-t border-[#C9A45C]/25">
                  <span className="truncate max-w-[60%]">{selectedShareFile?.name || 'ফাইল নির্বাচিত নয়'}</span>
                  <span>মেয়াদ: {formatNumberBn(pcExpiry)} দিন</span>
                </div>
              </div>
            </div>
          </div>

          {sharesLoading ? (
            <p className="text-xs text-[var(--mj-text-muted)]">শেয়ার তালিকা লোড হচ্ছে…</p>
          ) : shares.length > 0 ? (
            <ul className="divide-y divide-[var(--mj-border)] border border-[var(--mj-border)] bg-[var(--mj-bg)]/50 text-xs">
              {shares.map((card) => {
                const active = isShareActive(card);
                const publicUrl = getSharePublicUrl(card);
                const fileName = fileById.get(card.fileId)?.name || card.fileId;
                return (
                  <li key={card.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--mj-text)]">
                        {card.title}{' '}
                        <span className={active ? 'text-[#5FC9BC]' : 'text-[#F0803C]'}>
                          ({active ? 'সক্রিয়' : card.revoked ? 'বাতিল' : 'মেয়াদোত্তীর্ণ'})
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--mj-text-muted)] truncate">
                        ফাইল: {fileName}
                      </div>
                      <div className="text-[11px] text-[var(--mj-text-muted)] font-mono truncate">
                        {publicUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {active && (
                        <a
                          href={publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[var(--mj-accent)]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>খুলুন</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(publicUrl).catch(() => undefined);
                          setCopiedCardId(card.id);
                          window.setTimeout(() => setCopiedCardId((cur) => (cur === card.id ? null : cur)), 1800);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer"
                      >
                        {copiedCardId === card.id ? (
                          <Check className="w-3.5 h-3.5 text-[#5FC9BC]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCardId === card.id ? 'কপি হয়েছে' : 'লিংক কপি'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportPostcardToPng({
                            id: card.id,
                            title: card.title,
                            messageBn: card.messageBn,
                            fileName,
                            accentHex: card.accentHex || '#5FC9BC',
                            shareCode: card.token.slice(0, 12),
                            createdAtIso: card.createdAt,
                            expiresAtIso: card.expiresAt,
                            revoked: card.revoked,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PNG</span>
                      </button>
                      {active && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeShare(card.id)}
                          className="px-2.5 py-1.5 border border-[#F0803C]/50 text-[#F0803C] cursor-pointer"
                        >
                          বাতিল করুন
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
};

interface RoomsStudioModalProps extends RoomsStudioPanelProps {
  open: boolean;
  onClose: () => void;
}

export const RoomsStudioModal: React.FC<RoomsStudioModalProps> = ({ open, onClose, ...props }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060914]/72 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ঘর, সিন্দুক ও পোস্টকার্ড"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto border border-[var(--mj-accent)]/45 bg-[var(--mj-surface)] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-xs text-[var(--mj-accent)]">মেঘঝাঁপি · সাজানো, উপভোগ ও ভাগ করা</p>
            <h2 className="mj-font-display text-2xl text-[var(--mj-text)]">ঘর, সিন্দুক ও পোস্টকার্ড</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-[var(--mj-border)] text-[var(--mj-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <RoomsStudioPanel {...props} />
      </div>
    </div>
  );
};

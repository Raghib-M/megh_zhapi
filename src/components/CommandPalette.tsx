import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CornerDownLeft,
  FilePlus2,
  FolderPlus,
  Mic,
  Search,
  Sparkles,
  StickyNote,
  Upload,
  X,
} from 'lucide-react';
import type { FileItem, Folder, NavSection, QuickNote } from '../types/cloud';
import {
  filterFilesBySmartCriteria,
  parseSmartQuery,
  QUICK_SEARCH_SUGGESTIONS,
} from '../utils/smartSearch';
import { SEARCH_COLOR_PALETTE } from '../utils/findHelpers';
import { formatBytesBn } from '../utils/formatBn';
import { FileTypeIcon } from './FileTypeIcon';
import { FolderGlyph } from './FolderGlyph';
import { runAiMetadataSearch } from '../services/vaultApi';
import { useAuth } from '../hooks/useAuth';

interface CommandPaletteProps {
  open: boolean;
  files: FileItem[];
  folders: Folder[];
  notes: QuickNote[];
  aiSearchConsent: boolean;
  onUpdateAiConsent: (consent: boolean) => Promise<void>;
  onClose: () => void;
  onNavigate: (section: NavSection, folderId?: string) => void;
  onPreviewFile: (file: FileItem) => void;
  onTriggerUpload: () => void;
  onNewFolder: () => void;
  onNewTextFile: () => void;
}

const NAV_COMMANDS: Array<{ id: NavSection; label: string }> = [
  { id: 'dashboard', label: 'আমার আকাশ' },
  { id: 'files', label: 'আমার ঝাঁপি' },
  { id: 'folders', label: 'খোপ' },
  { id: 'recent', label: 'সাম্প্রতিক' },
  { id: 'favourites', label: 'প্রিয়' },
  { id: 'notes', label: 'দ্রুত নোট' },
  { id: 'map', label: 'ফাইলের মানচিত্র' },
  { id: 'activity', label: 'কাজের ইতিহাস' },
  { id: 'trash', label: 'ফেলে রাখা' },
  { id: 'storage', label: 'জায়গার হিসাব' },
  { id: 'storage-pools', label: 'স্টোরেজ হাব' },
  { id: 'devices', label: 'আমার ডিভাইস' },
  { id: 'settings', label: 'সেটিংস' },
];

const PLACEHOLDER_HINTS = [
  'সব PDF দেখাও…',
  'আমার প্রিয় ছবিগুলো…',
  'বড় ভিডিওগুলো…',
  'গত সপ্তাহের ফাইল…',
];

interface PaletteItem {
  key: string;
  onSelect: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  files,
  folders,
  notes,
  aiSearchConsent,
  onUpdateAiConsent,
  onClose,
  onNavigate,
  onPreviewFile,
  onTriggerUpload,
  onNewFolder,
  onNewTextFile,
}) => {
  const { session } = useAuth();
  const [queryText, setQueryText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [hintIdx, setHintIdx] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiMatchedIds, setAiMatchedIds] = useState<string[] | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const handleVoiceSearch = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setAiNote('এই ব্রাউজারে ভয়েস খোঁজ সমর্থিত নয় — লিখে খুঁজুন।');
      return;
    }
    try {
      const recog = new Ctor();
      recog.lang = 'bn-BD';
      recog.interimResults = false;
      setVoiceListening(true);
      setAiNote(null);
      recog.onresult = (e) => {
        const spoken = e.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) setQueryText(spoken);
      };
      recog.onerror = () => setAiNote('ভয়েস শনাক্ত করা যায়নি — আবার চেষ্টা করুন।');
      recog.onend = () => setVoiceListening(false);
      recog.start();
    } catch {
      setVoiceListening(false);
      setAiNote('মাইক্রোফোন চালু করা যায়নি।');
    }
  };

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setActiveIndex(0);
    setAiNote(null);
    setAiMatchedIds(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      setHintIdx((prev) => (prev + 1) % PLACEHOLDER_HINTS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [open]);

  const parsed = useMemo(() => parseSmartQuery(queryText), [queryText]);

  const matchedFiles = useMemo(() => {
    if (aiMatchedIds !== null) {
      const map = new Map(files.filter((f) => !f.trashed).map((f) => [f.id, f]));
      return aiMatchedIds.map((id) => map.get(id)).filter((f): f is FileItem => Boolean(f));
    }
    if (!queryText.trim()) return files.filter((f) => !f.trashed).slice(0, 5);
    return filterFilesBySmartCriteria(files, folders, parsed).slice(0, 12);
  }, [aiMatchedIds, files, folders, parsed, queryText]);

  const matchedFolders = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const active = folders.filter((f) => !f.trashed);
    if (!q) return active.slice(0, 4);
    return active.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 6);
  }, [folders, queryText]);

  const matchedNotes = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    return notes
      .filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .slice(0, 4);
  }, [notes, queryText]);

  const matchedPages = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return NAV_COMMANDS;
    return NAV_COMMANDS.filter((n) => n.label.toLowerCase().includes(q));
  }, [queryText]);

  const flatItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];
    if (!queryText.trim()) {
      items.push(
        { key: 'act:upload', onSelect: () => { onClose(); onTriggerUpload(); } },
        { key: 'act:folder', onSelect: () => { onClose(); onNewFolder(); } },
        { key: 'act:text', onSelect: () => { onClose(); onNewTextFile(); } }
      );
    }
    matchedFiles.forEach((file) => {
      items.push({ key: `file:${file.id}`, onSelect: () => { onClose(); onPreviewFile(file); } });
    });
    matchedFolders.forEach((folder) => {
      items.push({ key: `folder:${folder.id}`, onSelect: () => { onClose(); onNavigate('files', folder.id); } });
    });
    matchedNotes.forEach((note) => {
      items.push({ key: `note:${note.id}`, onSelect: () => { onClose(); onNavigate('notes'); } });
    });
    matchedPages.forEach((nav) => {
      items.push({ key: `nav:${nav.id}`, onSelect: () => { onClose(); onNavigate(nav.id); } });
    });
    return items;
  }, [matchedFiles, matchedFolders, matchedNotes, matchedPages, onClose, onNavigate, onNewFolder, onNewTextFile, onPreviewFile, onTriggerUpload, queryText]);

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText, flatItems.length]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-palette-idx="${activeIndex}"]`);
    if (el && 'scrollIntoView' in el) {
      (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      const target = flatItems[activeIndex];
      if (target) {
        e.preventDefault();
        target.onSelect();
      }
    }
  };

  const handleAiSearch = async () => {
    const clean = queryText.trim();
    if (clean.length < 2 || !aiSearchConsent || !session?.token) return;

    setAiLoading(true);
    setAiNote(null);
    try {
      const folderMap = new Map(folders.map((f) => [f.id, f.name]));
      const metadataPayload = files
        .filter((f) => !f.trashed)
        .slice(0, 120)
        .map((f) => ({
          id: f.id,
          name: f.name,
          extension: f.extension,
          category: f.category,
          folderName: folderMap.get(f.folderId) || '',
          tags: f.tags,
          description: f.description || '',
          starred: f.starred,
          size: f.size,
        }));

      const data = await runAiMetadataSearch(session.token, clean, metadataPayload);
      setAiMatchedIds(data.matchedIds || []);
      setAiNote(data.reasonBn || 'মেটাডেটা থেকে মিল পাওয়া গেছে।');
    } catch (err) {
      setAiNote(err instanceof Error ? err.message : 'AI খোঁজে সংযোগ করা যায়নি।');
    } finally {
      setAiLoading(false);
    }
  };

  const indexOfKey = (key: string) => flatItems.findIndex((i) => i.key === key);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#04070D]/68 pt-12 md:pt-20 px-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="খুঁজুন"
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-2xl rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/94 backdrop-blur-xl shadow-[0_32px_90px_-24px_rgba(0,0,0,0.68)] overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 sm:px-5 py-4 border-b border-[var(--mj-border)]">
              <Search className="w-5 h-5 text-[var(--mj-primary)] shrink-0" />
              <input
                type="text"
                autoFocus
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setAiMatchedIds(null);
                  setAiNote(null);
                }}
                placeholder={`লিখুন: "${PLACEHOLDER_HINTS[hintIdx]}"`}
                className="flex-1 bg-transparent text-sm md:text-base text-[var(--mj-text)] outline-none focus:outline-none focus-visible:outline-none focus-visible:shadow-none placeholder:text-[var(--mj-text-muted)]"
              />
              <button
                type="button"
                onClick={handleVoiceSearch}
                aria-label="ভয়েস দিয়ে খুঁজুন"
                title="ভয়েস খোঁজ (বাংলা)"
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                  voiceListening
                    ? 'bg-[#F0803C] text-[#0B1026]'
                    : 'hover:bg-[var(--mj-elevated)] text-[var(--mj-accent)]'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Suggestions / smart bar */}
            <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--mj-border)]/70 space-y-2 bg-[var(--mj-panel)]/50">
              {!queryText.trim() ? (
                <div className="flex flex-wrap items-center gap-2">
                  {QUICK_SEARCH_SUGGESTIONS.map((item) => (
                    <button
                      key={item.query}
                      type="button"
                      onClick={() => setQueryText(item.query)}
                      className="px-2.5 py-1 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/55 transition cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 ml-auto" aria-label="রঙ দিয়ে খুঁজুন">
                    {SEARCH_COLOR_PALETTE.slice(0, 6).map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => setQueryText(`${sw.labelBn} ছবি`)}
                        title={`${sw.labelBn} রঙের ছবি`}
                        aria-label={`${sw.labelBn} রঙের ছবি খুঁজুন`}
                        className="w-4 h-4 border border-[#F6F1E7]/35 cursor-pointer hover:scale-110 transition-transform"
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="w-full flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--mj-text-muted)] truncate">
                    {parsed.summaryBn ? `ফিল্টার: ${parsed.summaryBn}` : `খোঁজা হচ্ছে: "${queryText}"`}
                  </span>
                  {aiSearchConsent ? (
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleAiSearch()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--mj-primary)]/16 text-[var(--mj-primary)] hover:bg-[var(--mj-primary)]/25 transition cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{aiLoading ? 'খোঁজা হচ্ছে…' : 'AI গভীর খোঁজ'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onUpdateAiConsent(true)}
                      className="text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] underline cursor-pointer whitespace-nowrap"
                    >
                      AI খোঁজ চালু করুন
                    </button>
                  )}
                </div>
              )}
            </div>

            {aiNote && (
              <div className="px-5 py-2 text-xs text-[var(--mj-secondary)] border-b border-[var(--mj-border)]/60">
                {aiNote}
              </div>
            )}

            <div ref={listRef} className="max-h-[54vh] overflow-y-auto p-3 space-y-4">
              {/* Quick actions */}
              {!queryText.trim() && (
                <div className="space-y-1">
                  <div className="px-2.5 text-[11px] font-medium text-[var(--mj-text-muted)]">দ্রুত কাজ</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {[
                      { key: 'act:upload', icon: Upload, label: 'ফাইল যোগ করুন', color: 'text-[var(--mj-primary)]', action: () => { onClose(); onTriggerUpload(); } },
                      { key: 'act:folder', icon: FolderPlus, label: 'নতুন খোপ', color: 'text-[var(--mj-secondary)]', action: () => { onClose(); onNewFolder(); } },
                      { key: 'act:text', icon: FilePlus2, label: 'টেক্সট ফাইল', color: 'text-[var(--mj-accent)]', action: () => { onClose(); onNewTextFile(); } },
                    ].map((item) => {
                      const idx = indexOfKey(item.key);
                      const isActive = activeIndex === idx;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          data-palette-idx={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={item.action}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-left cursor-pointer transition ${
                            isActive
                              ? 'bg-[var(--mj-primary)]/16 text-[var(--mj-text)]'
                              : 'hover:bg-[var(--mj-elevated)]/65 text-[var(--mj-text)]'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Matched Files */}
              {matchedFiles.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2.5 text-[11px] font-medium text-[var(--mj-text-muted)]">ফাইল</div>
                  {matchedFiles.map((file) => {
                    const idx = indexOfKey(`file:${file.id}`);
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        data-palette-idx={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onClose();
                          onPreviewFile(file);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-[var(--mj-primary)]/16 text-[var(--mj-text)]'
                            : 'hover:bg-[var(--mj-elevated)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{file.name}</div>
                            <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                              {file.extension ? file.extension.toUpperCase() : 'ফাইল'}
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              {formatBytesBn(file.size)}
                            </div>
                          </div>
                        </div>
                        {isActive ? (
                          <CornerDownLeft className="w-4 h-4 text-[var(--mj-primary)] shrink-0" />
                        ) : (
                          <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0 opacity-60" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matched Folders */}
              {matchedFolders.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2.5 text-[11px] font-medium text-[var(--mj-text-muted)]">খোপ</div>
                  {matchedFolders.map((folder) => {
                    const idx = indexOfKey(`folder:${folder.id}`);
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        data-palette-idx={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onClose();
                          onNavigate('files', folder.id);
                        }}
                        className={`group w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-[var(--mj-primary)]/16 text-[var(--mj-text)]'
                            : 'hover:bg-[var(--mj-elevated)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                          <div className="text-sm font-medium truncate">{folder.name}</div>
                        </div>
                        {isActive ? (
                          <CornerDownLeft className="w-4 h-4 text-[var(--mj-primary)] shrink-0" />
                        ) : (
                          <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0 opacity-60" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matched Notes */}
              {matchedNotes.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2.5 text-[11px] font-medium text-[var(--mj-text-muted)]">দ্রুত নোট</div>
                  {matchedNotes.map((note) => {
                    const idx = indexOfKey(`note:${note.id}`);
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={note.id}
                        type="button"
                        data-palette-idx={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onClose();
                          onNavigate('notes');
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-[var(--mj-primary)]/16 text-[var(--mj-text)]'
                            : 'hover:bg-[var(--mj-elevated)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <StickyNote className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{note.title}</div>
                            {note.content && (
                              <div className="text-xs text-[var(--mj-text-muted)] truncate">{note.content}</div>
                            )}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0 opacity-60" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Navigation pages */}
              {matchedPages.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2.5 text-[11px] font-medium text-[var(--mj-text-muted)]">পাতাগুলো</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                    {matchedPages.map((nav) => {
                      const idx = indexOfKey(`nav:${nav.id}`);
                      const isActive = activeIndex === idx;
                      return (
                        <button
                          key={nav.id}
                          type="button"
                          data-palette-idx={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onClose();
                            onNavigate(nav.id);
                          }}
                          className={`px-3 py-2 rounded-xl text-sm text-left transition cursor-pointer ${
                            isActive
                              ? 'bg-[var(--mj-primary)]/16 text-[var(--mj-text)] font-medium'
                              : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]/60'
                          }`}
                        >
                          {nav.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {queryText.trim() &&
                matchedFiles.length === 0 &&
                matchedFolders.length === 0 &&
                matchedNotes.length === 0 &&
                matchedPages.length === 0 && (
                  <div className="py-10 text-center text-sm text-[var(--mj-text-muted)]">
                    এই খোঁজে কোনো ফাইল, খোপ বা নোট পাওয়া যায়নি।
                  </div>
                )}
            </div>

            {/* Quiet keyboard hint footer */}
            <div className="hidden sm:flex items-center justify-between px-5 py-2.5 border-t border-[var(--mj-border)]/70 bg-[var(--mj-panel)]/45 text-[11px] text-[var(--mj-text-muted)]">
              <div className="flex items-center gap-3">
                <span>↑↓ বাছাই</span>
                <span>Enter খুলুন</span>
                <span>Esc বন্ধ</span>
              </div>
              <span>মেঘঝাঁপি খোঁজ</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

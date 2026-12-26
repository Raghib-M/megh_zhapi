import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  FilePlus2,
  FolderPlus,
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
  { id: 'devices', label: 'আমার ডিভাইস' },
  { id: 'settings', label: 'সেটিংস' },
];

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
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiMatchedIds, setAiMatchedIds] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setAiNote(null);
    setAiMatchedIds(null);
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-14 md:pt-20 px-4 backdrop-blur-[2px] mj-backdrop-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="স্মার্ট খোঁজ"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] shadow-2xl overflow-hidden mj-modal-in"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--mj-border)]">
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
            placeholder="ফাইল, খোপ, নোট বা লিখুন: 'সব PDF দেখাও', 'বড় ভিডিওগুলো'…"
            className="flex-1 bg-transparent text-sm md:text-base outline-none placeholder:text-[var(--mj-text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-1.5 rounded-lg hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Suggestions / AI bar */}
        <div className="px-4 py-2.5 border-b border-[var(--mj-border)]/70 flex flex-wrap items-center gap-2 bg-[var(--mj-elevated)]/50">
          {!queryText.trim() ? (
            QUICK_SEARCH_SUGGESTIONS.map((item) => (
              <button
                key={item.query}
                type="button"
                onClick={() => setQueryText(item.query)}
                className="px-2.5 py-1 rounded-md border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)] transition cursor-pointer"
              >
                {item.label}
              </button>
            ))
          ) : (
            <div className="w-full flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--mj-text-muted)]">
                {parsed.summaryBn ? `ফিল্টার: ${parsed.summaryBn}` : `শব্দ দিয়ে খোঁজা হচ্ছে: "${queryText}"`}
              </span>
              {aiSearchConsent ? (
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleAiSearch()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--mj-primary)]/15 text-[var(--mj-primary)] hover:bg-[var(--mj-primary)]/25 transition cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{aiLoading ? 'খোঁজা হচ্ছে…' : 'AI দিয়ে গভীর খোঁজ'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onUpdateAiConsent(true)}
                  className="text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] underline cursor-pointer whitespace-nowrap"
                >
                  সম্মতি দিয়ে AI খোঁজ চালু করুন
                </button>
              )}
            </div>
          )}
        </div>

        {aiNote && (
          <div className="px-4 py-2 text-xs text-[var(--mj-secondary)] border-b border-[var(--mj-border)]/70">
            {aiNote}
          </div>
        )}

        <div className="max-h-[56vh] overflow-y-auto p-3 space-y-4">
          {/* Quick actions */}
          {!queryText.trim() && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-medium text-[var(--mj-text-muted)]">দ্রুত কাজ</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTriggerUpload();
                  }}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-sm text-left cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[var(--mj-primary)] shrink-0" />
                  <span>ফাইল যোগ করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewFolder();
                  }}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-sm text-left cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4 text-[var(--mj-secondary)] shrink-0" />
                  <span>নতুন খোপ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewTextFile();
                  }}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-sm text-left cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
                  <span>টেক্সট ফাইল</span>
                </button>
              </div>
            </div>
          )}

          {/* Matched Files */}
          {matchedFiles.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-medium text-[var(--mj-text-muted)]">ফাইল</div>
              {matchedFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onPreviewFile(file);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-left transition cursor-pointer"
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
                  <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {/* Matched Folders */}
          {matchedFolders.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-medium text-[var(--mj-text-muted)]">খোপ</div>
              {matchedFolders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('files', folder.id);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                    <div className="text-sm font-medium truncate">{folder.name}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {/* Matched Notes */}
          {matchedNotes.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-medium text-[var(--mj-text-muted)]">দ্রুত নোট</div>
              {matchedNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('notes');
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[var(--mj-elevated)] text-left transition cursor-pointer"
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
                  <ArrowRight className="w-4 h-4 text-[var(--mj-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {/* Navigation pages */}
          {!queryText.trim() && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-medium text-[var(--mj-text-muted)]">পাতাগুলো</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {NAV_COMMANDS.map((nav) => (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(nav.id);
                    }}
                    className="px-3 py-2 rounded-lg text-sm text-left text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer"
                  >
                    {nav.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {queryText.trim() &&
            matchedFiles.length === 0 &&
            matchedFolders.length === 0 &&
            matchedNotes.length === 0 && (
              <div className="py-10 text-center text-sm text-[var(--mj-text-muted)]">
                এই খোঁজে কোনো ফাইল, খোপ বা নোট পাওয়া যায়নি।
              </div>
            )}
        </div>
      </div>
    </div>
  );
};

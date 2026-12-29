import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Pin,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { NoteColor, QuickNote } from '../types/cloud';
import { formatNumberBn, formatRelativeTimeBn, NOTE_ACCENTS } from '../utils/formatBn';
import { getStaggerDelayMs } from '../utils/motionHelpers';
import { AnimatedText } from '../components/AnimatedText';

interface NotesPageProps {
  notes: QuickNote[];
  onCreateNote: (payload: { title: string; content: string; color: NoteColor; pinned?: boolean }) => Promise<void>;
  onUpdateNote: (id: string, patch: Partial<Pick<QuickNote, 'title' | 'content' | 'color' | 'pinned'>>) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

const COLORS: NoteColor[] = ['indigo', 'teal', 'amber', 'rose', 'emerald', 'slate'];

export const NotesPage: React.FC<NotesPageProps> = ({
  notes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<QuickNote | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState<NoteColor>('indigo');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const openNew = () => {
    setEditingNote(null);
    setTitle('');
    setContent('');
    setColor('indigo');
    setPinned(false);
    setEditorOpen(true);
  };

  const openEdit = (note: QuickNote) => {
    setEditingNote(note);
    setTitle(note.title);
    setContent(note.content);
    setColor(note.color);
    setPinned(note.pinned);
    setEditorOpen(true);
  };

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = notes.filter((n) => {
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });
  }, [notes, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    setSaving(true);
    try {
      if (editingNote) {
        await onUpdateNote(editingNote.id, {
          title: title.trim() || 'শিরোনামহীন নোট',
          content: content.trim(),
          color,
          pinned,
        });
      } else {
        await onCreateNote({
          title: title.trim() || 'শিরোনামহীন নোট',
          content: content.trim(),
          color,
          pinned,
        });
      }
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (note: QuickNote) => {
    try {
      const full = `${note.title}\n\n${note.content}`.trim();
      await navigator.clipboard.writeText(full);
      setCopiedId(note.id);
      onNotify('নোটটি কপি করা হয়েছে।', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1800);
    } catch {
      onNotify('কপি করা যায়নি।', 'warning');
    }
  };

  return (
    <div className="space-y-6 mj-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">
            <AnimatedText mode="shimmer" text="দ্রুত নোট" />
          </h1>
          <p className="text-xs sm:text-sm text-[var(--mj-text-muted)] tabular-nums">
            প্রয়োজনীয় তালিকা, আইডিয়া বা জরুরি তথ্য এখানে নিরাপদে টুকে রাখুন ({formatNumberBn(notes.length)} টি নোট)।
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="mj-btn-sheen inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন নোট লিখুন</span>
        </button>
      </div>

      {/* Search bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[var(--mj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="নোটের শিরোনাম বা লেখা খুঁজুন…"
          aria-label="নোট খুঁজুন"
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-primary)] transition"
        />
      </div>

      {/* Notes grid */}
      {filteredNotes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)]/80 py-16 px-6 text-center space-y-3">
          <StickyNote className="w-9 h-9 mx-auto text-[var(--mj-text-muted)] opacity-60 mj-float-slow" />
          <p className="text-sm font-medium">
            {search.trim() ? 'এই খোঁজে কোনো নোট পাওয়া যায়নি।' : 'এখনও কোনো দ্রুত নোট নেই।'}
          </p>
          {!search.trim() && (
            <button
              type="button"
              onClick={openNew}
              className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-sm hover:border-[var(--mj-primary)] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[var(--mj-primary)]" />
              <span>প্রথম নোট লিখুন</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredNotes.map((note, idx) => {
            const accent = NOTE_ACCENTS[note.color] || NOTE_ACCENTS.indigo;
            return (
              <article
                key={note.id}
                className={`mj-card-lively mj-stagger-item flex flex-col justify-between rounded-2xl border ${accent.border} bg-[var(--mj-surface)]/95 overflow-hidden`}
                style={{ '--mj-delay': `${getStaggerDelayMs(idx, 45, 320)}ms` } as React.CSSProperties}
              >
                <div className={`h-1 w-full ${accent.bar}`} />
                <div className="p-4 sm:p-5 space-y-2.5 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold leading-snug break-words">{note.title}</h2>
                    <button
                      type="button"
                      onClick={() => void onUpdateNote(note.id, { pinned: !note.pinned })}
                      aria-label={note.pinned ? 'পিন সরান' : 'শীর্ষে পিন করুন'}
                      className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                        note.pinned
                          ? 'text-[var(--mj-accent)] bg-[var(--mj-accent)]/12'
                          : 'text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)]'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 ${note.pinned ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <p className="text-sm text-[var(--mj-text-muted)] whitespace-pre-wrap break-words line-clamp-6 leading-relaxed">
                    {note.content || 'ফাঁকা নোট'}
                  </p>
                </div>

                <div className="px-4 py-2.5 border-t border-[var(--mj-border)]/60 flex items-center justify-between gap-2 text-xs text-[var(--mj-text-muted)]">
                  <span>{formatRelativeTimeBn(note.updatedAt)}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(note)}
                      aria-label="নোট কপি করুন"
                      className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)] hover:text-[var(--mj-text)] cursor-pointer"
                    >
                      {copiedId === note.id ? (
                        <Check className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(note)}
                      aria-label="নোট সম্পাদনা করুন"
                      className="p-1.5 rounded-md hover:bg-[var(--mj-elevated)] hover:text-[var(--mj-primary)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(note.id)}
                      aria-label="নোট মুছে ফেলুন"
                      className="p-1.5 rounded-md hover:bg-[var(--mj-danger)]/10 hover:text-[var(--mj-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Note Create / Edit Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] mj-backdrop-in"
          onClick={() => setEditorOpen(false)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={editingNote ? 'নোট সম্পাদনা' : 'নতুন নোট'}
            onSubmit={(e) => void handleSave(e)}
            onClick={(e) => e.stopPropagation()}
            className="mj-modal-in w-full max-w-lg rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {editingNote ? 'নোট সম্পাদনা করুন' : 'নতুন নোট লিখুন'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 rounded-lg hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="নোটের শিরোনাম…"
              maxLength={140}
              className="w-full rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[var(--mj-primary)]"
            />

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              maxLength={4000}
              placeholder="আপনার কথা বা তালিকা এখানে লিখুন…"
              className="w-full rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-[var(--mj-primary)] resize-y"
            />

            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                {COLORS.map((c) => {
                  const accent = NOTE_ACCENTS[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-label={accent.label}
                      title={accent.label}
                      onClick={() => setColor(c)}
                      className={`w-6 h-6 rounded-full ${accent.bar} transition-transform cursor-pointer ${
                        color === c ? 'ring-2 ring-offset-2 ring-offset-[var(--mj-surface)] ring-[var(--mj-text)] scale-110' : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  );
                })}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--mj-text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="accent-[var(--mj-accent)]"
                />
                <span>শীর্ষে পিন করুন</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer hover:bg-[var(--mj-elevated)]"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="mj-btn-sheen px-5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'সংরক্ষণ হচ্ছে…' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

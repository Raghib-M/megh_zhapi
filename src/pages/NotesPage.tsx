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
import {
  buildNoteRippleLinks,
  extractWikiLinks,
  layoutLotusPondNodes,
} from '../utils/lotusAndStars';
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
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);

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

  const pondNodes = useMemo(() => layoutLotusPondNodes(filteredNotes), [filteredNotes]);
  const pondNodeMap = useMemo(() => new Map(pondNodes.map((n) => [n.id, n])), [pondNodes]);
  const rippleLinks = useMemo(() => buildNoteRippleLinks(filteredNotes), [filteredNotes]);

  const jumpToNoteByTitle = (targetTitle: string) => {
    const match = notes.find((n) => n.title.trim().toLowerCase() === targetTitle.trim().toLowerCase());
    if (match) {
      setFocusedNoteId(match.id);
      openEdit(match);
    } else {
      onNotify(`“${targetTitle}” নামের কোনো নোট এখনো নেই।`, 'info');
    }
  };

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
      onNotify('নোটটি কপি করা হয়েছে।', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1800);
    } catch {
      onNotify('কপি করা যায়নি।', 'warning');
    }
  };

  return (
    <div className="space-y-6 mj-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs text-[var(--mj-accent)]">
            পদ্মপুকুর · প্রতিটি নোট একটি ভাসমান পদ্মপাতা
          </p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">
            <AnimatedText mode="shimmer" text="পদ্মপুকুর" />
          </h1>
          <p className="text-xs sm:text-sm text-[var(--mj-text-muted)] tabular-nums">
            পিন করা নোটগুলোতে পদ্মফুল ফোটে, আর [[লিংক]] করা নোটগুলো জলের ঢেউয়ে যুক্ত থাকে ({formatNumberBn(notes.length)} টি নোট)।
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="mj-btn-sheen inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন নোট লিখুন</span>
        </button>
      </div>

      {/* Interactive Lotus Pond Visualization */}
      {pondNodes.length > 0 && (
        <section
          aria-label="পদ্মপুকুরের মানচিত্র"
          className="relative w-full h-[230px] sm:h-[268px] overflow-hidden border border-[var(--mj-border)]"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, #16334D 0%, #10233A 56%, #0B1026 100%)',
          }}
        >
          <svg
            viewBox="0 0 1000 320"
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full"
          >
            {/* Calm ambient concentric water ripples */}
            <ellipse cx="500" cy="160" rx="220" ry="96" fill="none" stroke="#5FC9BC" strokeOpacity="0.10" strokeWidth="1" />
            <ellipse cx="500" cy="160" rx="340" ry="132" fill="none" stroke="#C9A45C" strokeOpacity="0.09" strokeDasharray="4 6" strokeWidth="1" />

            {/* [[linked]] Ripple threads joining connected lotus leaves */}
            {rippleLinks.map((edge) => {
              const from = pondNodeMap.get(edge.fromId);
              const to = pondNodeMap.get(edge.toId);
              if (!from || !to) return null;
              const x1 = (from.xPct / 100) * 1000;
              const y1 = (from.yPct / 100) * 320;
              const x2 = (to.xPct / 100) * 1000;
              const y2 = (to.yPct / 100) * 320;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2 - 14;
              return (
                <path
                  key={`${edge.fromId}->${edge.toId}`}
                  d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`}
                  fill="none"
                  stroke="#5FC9BC"
                  strokeOpacity="0.55"
                  strokeDasharray="5 5"
                  strokeWidth="1.5"
                />
              );
            })}

            {/* Floating Lotus Leaves (পদ্মপাতা) — Pinned ones bloom! */}
            {pondNodes.map((leaf) => {
              const cx = (leaf.xPct / 100) * 1000;
              const cy = (leaf.yPct / 100) * 320;
              const isFocused = focusedNoteId === leaf.id;
              const noteObj = notes.find((n) => n.id === leaf.id);
              return (
                <g
                  key={leaf.id}
                  transform={`translate(${cx} ${cy})`}
                  className="cursor-pointer"
                  onClick={() => {
                    setFocusedNoteId(leaf.id);
                    if (noteObj) openEdit(noteObj);
                  }}
                >
                  {/* Subtle ripple ring under leaf */}
                  <circle
                    r={leaf.radius + 9}
                    fill="none"
                    stroke={isFocused ? '#C9A45C' : '#5FC9BC'}
                    strokeOpacity={isFocused ? 0.72 : 0.22}
                    strokeWidth={isFocused ? 1.5 : 1}
                  />
                  {/* Lotus leaf pad */}
                  <circle
                    r={leaf.radius}
                    fill="#1C4B4A"
                    fillOpacity="0.88"
                    stroke={leaf.pinned ? '#C9A45C' : '#5FC9BC'}
                    strokeOpacity={leaf.pinned ? 0.85 : 0.52}
                    strokeWidth={leaf.pinned ? 1.6 : 1.1}
                  />
                  {/* Leaf notch cut */}
                  <path
                    d={`M0 0 L${leaf.radius * 0.82} -${leaf.radius * 0.28} L${leaf.radius * 0.82} ${leaf.radius * 0.28} Z`}
                    transform={`rotate(${leaf.notchAngleDeg})`}
                    fill="#10233A"
                  />
                  {/* Center bloom on pinned lotus notes */}
                  {leaf.pinned && (
                    <g>
                      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                        <ellipse
                          key={deg}
                          cx="0"
                          cy="-7"
                          rx="3.2"
                          ry="6.8"
                          transform={`rotate(${deg})`}
                          fill="#F6F1E7"
                          fillOpacity="0.95"
                        />
                      ))}
                      <circle r="3.6" fill="#F0803C" />
                    </g>
                  )}
                  <text
                    y={leaf.radius + 17}
                    textAnchor="middle"
                    fill="#F6F1E7"
                    fontSize="12"
                    opacity="0.88"
                  >
                    {leaf.title.length > 16 ? `${leaf.title.slice(0, 15)}…` : leaf.title}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="pointer-events-none absolute bottom-2.5 right-3.5 text-[11px] text-[#F6F1E7]/60 tabular-nums">
            {rippleLinks.length > 0
              ? `${formatNumberBn(rippleLinks.length)} টি ঢেউ-লিংক যুক্ত`
              : 'নোটে [[শিরোনাম]] লিখলে ঢেউয়ে যুক্ত হবে'}
          </div>
        </section>
      )}

      {/* Search bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[var(--mj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="নোটের শিরোনাম বা লেখা খুঁজুন…"
          aria-label="নোট খুঁজুন"
          className="w-full pl-9 pr-3 py-2 border border-[var(--mj-border)] bg-[var(--mj-surface)] text-sm outline-none focus:border-[var(--mj-primary)] transition"
        />
      </div>

      {/* Notes grid */}
      {filteredNotes.length === 0 ? (
        <div className="border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)]/80 py-16 px-6 text-center space-y-3">
          <StickyNote className="w-9 h-9 mx-auto text-[var(--mj-text-muted)] opacity-60 mj-float-slow" />
          <p className="text-sm font-medium">
            {search.trim() ? 'এই খোঁজে কোনো নোট পাওয়া যায়নি।' : 'এখনো কোনো পদ্মপাতা ভাসেনি।'}
          </p>
          {!search.trim() && (
            <button
              type="button"
              onClick={openNew}
              className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2 bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-sm hover:border-[var(--mj-primary)] cursor-pointer"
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
            const links = extractWikiLinks(note.content);
            return (
              <article
                key={note.id}
                className={`mj-card-lively mj-stagger-item flex flex-col justify-between border ${accent.border} bg-[var(--mj-surface)]/95 overflow-hidden ${
                  focusedNoteId === note.id ? 'ring-1 ring-[var(--mj-accent)]' : ''
                }`}
                style={{ '--mj-delay': `${getStaggerDelayMs(idx, 45, 320)}ms` } as React.CSSProperties}
              >
                <div className={`h-1 w-full ${accent.bar}`} />
                <div className="p-4 sm:p-5 space-y-2.5 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold leading-snug break-words">{note.title}</h2>
                    <button
                      type="button"
                      onClick={() => void onUpdateNote(note.id, { pinned: !note.pinned })}
                      aria-label={note.pinned ? 'পিন সরান' : 'পদ্মফুল ফোটান (পিন করুন)'}
                      className={`p-1.5 transition cursor-pointer shrink-0 ${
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
                  {links.length > 0 && (
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1 pt-1">
                      {links.map((lk) => (
                        <button
                          key={lk}
                          type="button"
                          onClick={() => jumpToNoteByTitle(lk)}
                          className="text-xs text-[var(--mj-secondary)] underline underline-offset-4 hover:text-[var(--mj-accent)] cursor-pointer"
                        >
                          [[{lk}]]
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="px-4 py-2.5 border-t border-[var(--mj-border)]/60 flex items-center justify-between gap-2 text-xs text-[var(--mj-text-muted)]">
                  <span>{formatRelativeTimeBn(note.updatedAt)}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(note)}
                      aria-label="নোট কপি করুন"
                      className="p-1.5 hover:bg-[var(--mj-elevated)] hover:text-[var(--mj-text)] cursor-pointer"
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
                      className="p-1.5 hover:bg-[var(--mj-elevated)] hover:text-[var(--mj-primary)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(note.id)}
                      aria-label="নোট মুছে ফেলুন"
                      className="p-1.5 hover:bg-[var(--mj-danger)]/10 hover:text-[var(--mj-danger)] cursor-pointer"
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
            className="mj-modal-in w-full max-w-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {editingNote ? 'নোট সম্পাদনা করুন' : 'নতুন নোট লিখুন'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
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
              className="w-full border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[var(--mj-primary)]"
            />

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              maxLength={4000}
              placeholder="আপনার কথা লিখুন… অন্য নোটের সাথে ঢেউয়ে জুড়তে [[নোটের শিরোনাম]] ব্যবহার করুন।"
              className="w-full border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-[var(--mj-primary)] resize-y"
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
                <span>পিন করে পদ্মফুল ফোটান</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 border border-[var(--mj-border)] text-sm cursor-pointer hover:bg-[var(--mj-elevated)]"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="mj-btn-sheen px-5 py-2 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold disabled:opacity-60 cursor-pointer"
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

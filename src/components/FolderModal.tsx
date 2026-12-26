import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Folder, FolderColor, FolderIconName } from '../types/cloud';
import { FOLDER_COLOR_CLASSES, FolderGlyph } from './FolderGlyph';
import { COLOR_LABELS_BN } from '../utils/formatBn';

const COLOR_OPTIONS: FolderColor[] = ['indigo', 'teal', 'amber', 'rose', 'emerald', 'violet', 'slate'];
const ICON_OPTIONS: Array<{ value: FolderIconName; label: string }> = [
  { value: 'folder', label: 'খোপ' },
  { value: 'book', label: 'নোট' },
  { value: 'image', label: 'ছবি' },
  { value: 'film', label: 'ভিডিও' },
  { value: 'music', label: 'অডিও' },
  { value: 'archive', label: 'আর্কাইভ' },
  { value: 'briefcase', label: 'কাজ' },
  { value: 'heart', label: 'ব্যক্তিগত' },
  { value: 'star', label: 'বিশেষ' },
  { value: 'code', label: 'কোড' },
];

interface FolderModalProps {
  open: boolean;
  editingFolder: Folder | null;
  parentId: string;
  folders: Folder[];
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    description: string;
    color: FolderColor;
    icon: FolderIconName;
    parentId: string;
  }) => Promise<void>;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  open,
  editingFolder,
  parentId,
  folders,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<FolderColor>('indigo');
  const [icon, setIcon] = useState<FolderIconName>('folder');
  const [selectedParent, setSelectedParent] = useState(parentId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingFolder) {
      setName(editingFolder.name);
      setDescription(editingFolder.description || '');
      setColor(editingFolder.color);
      setIcon(editingFolder.icon);
      setSelectedParent(editingFolder.parentId);
    } else {
      setName('');
      setDescription('');
      setColor('indigo');
      setIcon('folder');
      setSelectedParent(parentId);
    }
    setError('');
  }, [open, editingFolder, parentId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('অনুগ্রহ করে খোপের একটি নাম লিখুন।');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit({
        name: trimmed,
        description: description.trim(),
        color,
        icon,
        parentId: selectedParent,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খোপ সংরক্ষণ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const validParents = folders.filter(
    (f) => !f.trashed && f.id !== editingFolder?.id
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] mj-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-modal-title"
        className="w-full max-w-md rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] shadow-2xl overflow-hidden mj-modal-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--mj-border)]">
          <div className="flex items-center gap-3">
            <FolderGlyph color={color} icon={icon} size="sm" />
            <h2 id="folder-modal-title" className="text-base font-semibold">
              {editingFolder ? 'খোপ সম্পাদনা করুন' : 'নতুন খোপ তৈরি করুন'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-1.5 rounded-lg hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="folder-name-input" className="block text-sm font-medium">
              খোপের নাম
            </label>
            <input
              id="folder-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: ভ্রমণের ছবি, বিশ্ববিদ্যালয়ের নোটস"
              maxLength={120}
              autoFocus
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--mj-primary)] transition"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="folder-desc-input" className="block text-sm font-medium">
              সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)
            </label>
            <input
              id="folder-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="এই খোপে কী ধরনের ফাইল থাকবে"
              maxLength={400}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--mj-primary)] transition"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="folder-parent-select" className="block text-sm font-medium">
              কোথায় রাখবেন
            </label>
            <select
              id="folder-parent-select"
              value={selectedParent}
              onChange={(e) => setSelectedParent(e.target.value)}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)] transition"
            >
              <option value="">মূল ঝাঁপি (সর্বোচ্চ স্তর)</option>
              {validParents.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">খোপের রং</div>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setColor(opt)}
                  title={COLOR_LABELS_BN[opt]}
                  aria-label={COLOR_LABELS_BN[opt]}
                  className={`w-8 h-8 rounded-lg border transition cursor-pointer flex items-center justify-center ${
                    color === opt
                      ? 'border-[var(--mj-text)] scale-105'
                      : 'border-[var(--mj-border)] opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: `${FOLDER_COLOR_CLASSES[opt].hex}30` }}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full"
                    style={{ backgroundColor: FOLDER_COLOR_CLASSES[opt].hex }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">আইকন</div>
            <div className="grid grid-cols-5 gap-2">
              {ICON_OPTIONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setIcon(item.value)}
                  className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-[11px] transition cursor-pointer ${
                    icon === item.value
                      ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/12 text-[var(--mj-text)]'
                      : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)]'
                  }`}
                >
                  <FolderGlyph color={color} icon={item.value} size="sm" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="text-xs text-[var(--mj-danger)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-sm hover:bg-[var(--mj-elevated)] transition cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে…' : editingFolder ? 'পরিবর্তন সংরক্ষণ করুন' : 'তৈরি করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

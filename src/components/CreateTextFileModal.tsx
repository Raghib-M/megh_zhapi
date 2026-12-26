import React, { useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import type { Folder } from '../types/cloud';
import { formatNumberBn } from '../utils/formatBn';

interface CreateTextFileModalProps {
  open: boolean;
  folders: Folder[];
  defaultFolderId?: string;
  onClose: () => void;
  onSubmit: (payload: { name: string; content: string; folderId: string }) => Promise<void>;
}

export const CreateTextFileModal: React.FC<CreateTextFileModalProps> = ({
  open,
  folders,
  defaultFolderId = '',
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [ext, setExt] = useState<'txt' | 'md'>('txt');
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setExt('txt');
    setFolderId(defaultFolderId);
    setContent('');
    setError(null);
  }, [open, defaultFolderId]);

  if (!open) return null;

  const activeFolders = folders.filter((f) => !f.trashed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('ফাইলের একটি নাম লিখুন।');
      return;
    }
    const finalName = trimmedName.includes('.') ? trimmedName : `${trimmedName}.${ext}`;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ name: finalName, content, folderId });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ফাইল তৈরি করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] mj-backdrop-in"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="নতুন টেক্সট ফাইল তৈরি করুন"
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="mj-modal-in w-full max-w-xl rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--mj-primary)]/15 text-[var(--mj-primary)] flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">নতুন টেক্সট ফাইল</h2>
              <p className="text-xs text-[var(--mj-text-muted)]">সরাসরি মেঘঝাঁপিতে .txt বা .md ফাইল তৈরি করুন</p>
            </div>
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

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 space-y-1">
            <label htmlFor="txt-file-name" className="text-xs text-[var(--mj-text-muted)]">
              ফাইলের নাম
            </label>
            <input
              id="txt-file-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: বাজারের-তালিকা"
              maxLength={140}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="txt-file-ext" className="text-xs text-[var(--mj-text-muted)]">
              ধরন
            </label>
            <select
              id="txt-file-ext"
              value={ext}
              onChange={(e) => setExt(e.target.value as 'txt' | 'md')}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-2.5 py-2 text-sm font-mono outline-none focus:border-[var(--mj-primary)]"
            >
              <option value="txt">.txt</option>
              <option value="md">.md</option>
            </select>
          </div>

          <div className="sm:col-span-4 space-y-1">
            <label htmlFor="txt-file-folder" className="text-xs text-[var(--mj-text-muted)]">
              খোপ
            </label>
            <select
              id="txt-file-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-2.5 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            >
              <option value="">মূল ঝাঁপি</option>
              {activeFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)]">
            <label htmlFor="txt-file-content">লেখার বিষয়বস্তু</label>
            <span className="tabular-nums">{formatNumberBn(content.length)} অক্ষর</span>
          </div>
          <textarea
            id="txt-file-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={8}
            placeholder="আপনার লেখা, তালিকা বা নোট এখানে লিখুন…"
            className="w-full rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3.5 py-2.5 text-sm font-mono leading-relaxed outline-none focus:border-[var(--mj-primary)] resize-y"
          />
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 px-3 py-2 text-xs text-[var(--mj-danger)]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer hover:bg-[var(--mj-elevated)]"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={saving}
            className="mj-btn-sheen px-5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'সংরক্ষণ হচ্ছে…' : 'ফাইল সংরক্ষণ করুন'}
          </button>
        </div>
      </form>
    </div>
  );
};

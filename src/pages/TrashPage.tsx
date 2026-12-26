import React, { useState } from 'react';
import { RotateCcw, Trash2, AlertTriangle } from 'lucide-react';
import type { FileItem, Folder } from '../types/cloud';
import { formatBytesBn, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';
import { FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';

interface TrashPageProps {
  files: FileItem[];
  folders: Folder[];
  onRestoreFile: (file: FileItem) => Promise<void>;
  onDeleteFilePermanently: (file: FileItem) => Promise<void>;
  onRestoreFolder: (folder: Folder) => Promise<void>;
  onDeleteFolderPermanently: (folder: Folder) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

export const TrashPage: React.FC<TrashPageProps> = ({
  files,
  folders,
  onRestoreFile,
  onDeleteFilePermanently,
  onRestoreFolder,
  onDeleteFolderPermanently,
  onEmptyTrash,
}) => {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [busy, setBusy] = useState(false);

  const trashedFiles = files.filter((f) => f.trashed);
  const trashedFolders = folders.filter((f) => f.trashed);
  const totalItems = trashedFiles.length + trashedFolders.length;

  return (
    <div className="space-y-6 mj-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold">ফেলে রাখা</h1>
          <p className="text-sm text-[var(--mj-text-muted)]">
            মুছে ফেলা ফাইলগুলো স্থায়ীভাবে মোছার আগে এখান থেকে পুনরুদ্ধার করা যাবে।
          </p>
        </div>

        {totalItems > 0 && (
          <button
            type="button"
            onClick={() => setConfirmEmpty(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 text-[var(--mj-danger)] text-sm font-medium hover:bg-[var(--mj-danger)]/20 transition cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>সব স্থায়ীভাবে মুছুন ({formatNumberBn(totalItems)})</span>
          </button>
        )}
      </div>

      {totalItems === 0 ? (
        <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-2">
          <Trash2 className="w-8 h-8 mx-auto text-[var(--mj-text-muted)] opacity-60" />
          <p className="text-sm font-medium">ফেলে রাখার জায়গাটি ফাঁকা রয়েছে।</p>
          <p className="text-xs text-[var(--mj-text-muted)]">কোনো ফাইল মুছে ফেললে সেটি এখানে নিরাপদে জমা থাকবে।</p>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 divide-y divide-[var(--mj-border)]/70 overflow-hidden">
          {trashedFolders.map((folder, idx) => (
            <div
              key={folder.id}
              className="group mj-stagger-item flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/55 transition-colors"
              style={{ '--mj-delay': `${Math.min(280, idx * 40)}ms` } as React.CSSProperties}
            >
              <div className="flex items-center gap-3 min-w-0">
                <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{folder.name}</div>
                  <div className="text-xs text-[var(--mj-text-muted)]">খোপ</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onRestoreFolder(folder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs hover:border-[var(--mj-secondary)] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                  <span>পুনরুদ্ধার</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteFolderPermanently(folder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-danger)]/30 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>স্থায়ীভাবে মুছুন</span>
                </button>
              </div>
            </div>
          ))}

          {trashedFiles.map((file, idx) => (
            <div
              key={file.id}
              className="mj-stagger-item flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/55 transition-colors"
              style={{ '--mj-delay': `${Math.min(320, (trashedFolders.length + idx) * 38)}ms` } as React.CSSProperties}
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{file.name}</div>
                  <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                    {formatBytesBn(file.size)}
                    {file.trashedAt ? (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatDateTimeBn(file.trashedAt)}
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onRestoreFile(file)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs hover:border-[var(--mj-secondary)] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                  <span>পুনরুদ্ধার</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteFilePermanently(file)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-danger)]/30 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>স্থায়ীভাবে মুছুন</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmEmpty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 mj-backdrop-in">
          <div className="mj-modal-in w-full max-w-sm rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-[var(--mj-danger)]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-semibold">স্থায়ীভাবে মুছে ফেলবেন?</h2>
            </div>
            <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
              ফেলে রাখা {formatNumberBn(totalItems)} টি ফাইল ও খোপ দূরবর্তী ক্লাউড স্টোরেজ থেকে স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmEmpty(false)}
                className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onEmptyTrash();
                    setConfirmEmpty(false);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-[var(--mj-danger)] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'মুছে ফেলা হচ্ছে…' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import type { FileItem, Folder } from '../types/cloud';
import { formatBytesBn, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';
import { formatTrashRemainingBn } from '../utils/trashHelpers';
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
  const [confirmItem, setConfirmItem] = useState<
    { kind: 'file'; item: FileItem } | { kind: 'folder'; item: Folder } | null
  >(null);
  const [busy, setBusy] = useState(false);

  const trashedFiles = files.filter((f) => f.trashed);
  const trashedFolders = folders.filter((f) => f.trashed);
  const totalItems = trashedFiles.length + trashedFolders.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">ফেলে রাখা</h1>
          <p className="text-[15px] text-[var(--mj-text-muted)]">
            মুছে ফেলা ফাইল ও খোপ স্থায়ীভাবে মোছার আগে এখান থেকে পুনরুদ্ধার করতে পারবেন। ৩০ দিন পর ফেলে রাখা ফাইল ও খোপ স্বয়ংক্রিয়ভাবে মুছে যাবে।
          </p>
        </div>

        {totalItems > 0 && (
          <button
            type="button"
            onClick={() => setConfirmEmpty(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 text-[var(--mj-danger)] text-xs sm:text-sm font-medium hover:bg-[var(--mj-danger)]/20 transition cursor-pointer whitespace-nowrap self-start sm:self-end"
          >
            <Trash2 className="w-4 h-4" />
            <span>সব স্থায়ীভাবে মুছুন ({formatNumberBn(totalItems)})</span>
          </button>
        )}
      </div>

      {totalItems === 0 ? (
        <div className="rounded-[18px] border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-3">
          <Trash2 className="w-9 h-9 mx-auto text-[var(--mj-text-muted)] opacity-55" />
          <p className="mj-font-display text-lg font-bold">ফেলে রাখার জায়গাটি ফাঁকা</p>
          <p className="text-[15px] text-[var(--mj-text-muted)]">
            কোনো ফাইল বা খোপ মুছে ফেললে সেটি এখানে ৩০ দিন পর্যন্ত নিরাপদে জমা থাকবে।
          </p>
        </div>
      ) : (
        <div className="rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-surface)] divide-y divide-[var(--mj-border)]/55 overflow-hidden">
          <AnimatePresence initial={false}>
            {trashedFolders.map((folder) => (
              <motion.div
                layout
                key={`f-${folder.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 36, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="group flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/45 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold truncate">{folder.name}</div>
                    <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                      খোপ
                      {folder.trashedAt ? (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatTrashRemainingBn(folder.trashedAt)}
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRestoreFolder(folder)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-panel)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                    <span>পুনরুদ্ধার</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmItem({ kind: 'folder', item: folder })}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>স্থায়ীভাবে মুছুন</span>
                  </button>
                </div>
              </motion.div>
            ))}

            {trashedFiles.map((file) => (
              <motion.div
                layout
                key={`i-${file.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 36, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/45 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {file.thumbDataUrl ? (
                    <img
                      src={file.thumbDataUrl}
                      alt={file.name}
                      className="w-11 h-11 rounded-[10px] object-cover border border-[var(--mj-border)] shrink-0 bg-[var(--mj-panel)]"
                    />
                  ) : (
                    <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold truncate">{file.name}</div>
                    <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                      {formatBytesBn(file.size)}
                      {file.trashedAt ? (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatDateTimeBn(file.trashedAt)}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="text-[var(--mj-accent)]">{formatTrashRemainingBn(file.trashedAt)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRestoreFile(file)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-panel)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                    <span>পুনরুদ্ধার</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmItem({ kind: 'file', item: file })}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>স্থায়ীভাবে মুছুন</span>
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Permanent single-item confirm */}
      <AnimatePresence>
        {confirmItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
            onClick={() => setConfirmItem(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-3 text-[var(--mj-danger)]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="mj-font-display text-lg font-bold">স্থায়ীভাবে মুছে ফেলবেন?</h2>
              </div>
              <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
                “{confirmItem.item.name}” স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmItem(null)}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[var(--mj-border)] text-sm cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      if (confirmItem.kind === 'file') {
                        await onDeleteFilePermanently(confirmItem.item);
                      } else {
                        await onDeleteFolderPermanently(confirmItem.item);
                      }
                      setConfirmItem(null);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[40px] px-5 py-2 rounded-[10px] bg-[var(--mj-danger)] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'মুছছে…' : 'মুছে ফেলুন'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty all confirm */}
      <AnimatePresence>
        {confirmEmpty && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
            onClick={() => setConfirmEmpty(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[18px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-3 text-[var(--mj-danger)]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="mj-font-display text-lg font-bold">সব স্থায়ীভাবে মুছে ফেলবেন?</h2>
              </div>
              <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
                ফেলে রাখা {formatNumberBn(totalItems)} টি ফাইল ও খোপ স্টোরেজ থেকে স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[var(--mj-border)] text-sm cursor-pointer"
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
                  className="min-h-[40px] px-5 py-2 rounded-[10px] bg-[var(--mj-danger)] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'মুছে ফেলা হচ্ছে…' : 'হ্যাঁ, মুছে ফেলুন'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

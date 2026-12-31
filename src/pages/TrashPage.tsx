import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, RotateCcw, Trash2, Wind } from 'lucide-react';
import type { FileItem, Folder } from '../types/cloud';
import { formatBytesBn, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';
import { formatTrashRemainingBn } from '../utils/trashHelpers';
import { computeShiuliWiltState, layoutShiuliBlossoms } from '../utils/livingPlaces';
import { FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { ShiuliTreeScene } from '../components/ShiuliTreeScene';

interface TrashPageProps {
  files: FileItem[];
  folders: Folder[];
  dayMode?: boolean;
  calmMode?: boolean;
  onRestoreFile: (file: FileItem) => Promise<void>;
  onDeleteFilePermanently: (file: FileItem) => Promise<void>;
  onRestoreFolder: (folder: Folder) => Promise<void>;
  onDeleteFolderPermanently: (folder: Folder) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

export const TrashPage: React.FC<TrashPageProps> = ({
  files,
  folders,
  dayMode = false,
  calmMode = false,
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
  const [selectedBlossomId, setSelectedBlossomId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [busy, setBusy] = useState(false);

  const trashedFiles = useMemo(() => files.filter((f) => f.trashed), [files]);
  const trashedFolders = useMemo(() => folders.filter((f) => f.trashed), [folders]);
  const totalItems = trashedFiles.length + trashedFolders.length;

  const blossomItems = useMemo(
    () => [
      ...trashedFolders.map((folder) => ({
        id: `f-${folder.id}`,
        name: folder.name,
        kind: 'folder' as const,
        trashedAt: folder.trashedAt,
      })),
      ...trashedFiles.map((file) => ({
        id: `i-${file.id}`,
        name: file.name,
        kind: 'file' as const,
        trashedAt: file.trashedAt,
      })),
    ],
    [trashedFiles, trashedFolders]
  );

  const blossoms = useMemo(() => layoutShiuliBlossoms(blossomItems), [blossomItems]);

  const selectedEntry = useMemo(() => {
    if (!selectedBlossomId) return null;
    if (selectedBlossomId.startsWith('f-')) {
      const folder = trashedFolders.find((f) => `f-${f.id}` === selectedBlossomId);
      return folder ? { kind: 'folder' as const, item: folder, id: selectedBlossomId } : null;
    }
    const file = trashedFiles.find((f) => `i-${f.id}` === selectedBlossomId);
    return file ? { kind: 'file' as const, item: file, id: selectedBlossomId } : null;
  }, [selectedBlossomId, trashedFiles, trashedFolders]);

  const handleAnimatedRestore = async (
    entry: { kind: 'file'; item: FileItem } | { kind: 'folder'; item: Folder },
    blossomId: string
  ) => {
    setRestoringId(blossomId);
    if (!calmMode) {
      await new Promise((resolve) => window.setTimeout(resolve, 360));
    }
    try {
      if (entry.kind === 'file') {
        await onRestoreFile(entry.item);
      } else {
        await onRestoreFolder(entry.item);
      }
      if (selectedBlossomId === blossomId) setSelectedBlossomId(null);
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs tracking-[0.12em] text-[var(--mj-accent)]">শিউলিতলা · ৩০ দিনের ছায়া</p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">শিউলিতলা</h1>
          <p className="text-[15px] text-[var(--mj-text-muted)] max-w-2xl">
            মুছে ফেলা ফাইল ও খোপ গাছতলায় ঝরে পড়া শিউলি ফুলের মতো ৩০ দিন থাকে — যেকোনো ফুল তুলে ফিরিয়ে আনুন, অথবা হাওয়ায় উড়িয়ে স্থায়ীভাবে মুছে ফেলুন।
          </p>
        </div>

        {totalItems > 0 && (
          <button
            type="button"
            onClick={() => setConfirmEmpty(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 border border-[var(--mj-danger)]/45 bg-[var(--mj-danger)]/10 text-[var(--mj-danger)] text-xs sm:text-sm font-medium hover:bg-[var(--mj-danger)]/20 transition cursor-pointer whitespace-nowrap self-start sm:self-end"
          >
            <Wind className="w-4 h-4" />
            <span>হাওয়ায় উড়িয়ে সব মুছুন ({formatNumberBn(totalItems)})</span>
          </button>
        )}
      </div>

      {/* Interactive শিউলি গাছ Scene */}
      <section className="space-y-3">
        <ShiuliTreeScene
          blossoms={blossoms}
          selectedId={selectedBlossomId}
          sweeping={sweeping}
          restoringId={restoringId}
          calmMode={calmMode}
          dayMode={dayMode}
          onSelectBlossom={(id) => setSelectedBlossomId((cur) => (cur === id ? null : id))}
        />

        {selectedEntry && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border border-[var(--mj-accent)]/55 bg-[var(--mj-surface)]">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{selectedEntry.item.name}</div>
              <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                {selectedEntry.kind === 'folder' ? 'খোপ' : formatBytesBn(selectedEntry.item.size)}
                {' · '}
                {computeShiuliWiltState(selectedEntry.item.trashedAt).stageLabelBn}
                {' · '}
                {formatTrashRemainingBn(selectedEntry.item.trashedAt)}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleAnimatedRestore(selectedEntry, selectedEntry.id)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium bg-[var(--mj-secondary)] text-[#0B1026] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>তুলে পুনরুদ্ধার</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmItem(
                    selectedEntry.kind === 'file'
                      ? { kind: 'file', item: selectedEntry.item }
                      : { kind: 'folder', item: selectedEntry.item }
                  )
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs border border-[var(--mj-danger)]/45 text-[var(--mj-danger)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>স্থায়ীভাবে মুছুন</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {totalItems === 0 ? (
        <div className="border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] py-10 px-6 text-center space-y-2">
          <p className="mj-font-display text-lg font-bold">ফেলে রাখার জায়গাটি ফাঁকা</p>
          <p className="text-sm text-[var(--mj-text-muted)]">
            কোনো ফাইল বা খোপ মুছে ফেললে সেটি এখানে ৩০ দিন পর্যন্ত ঝরে পড়া ফুল হয়ে জমা থাকবে।
          </p>
        </div>
      ) : (
        <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] divide-y divide-[var(--mj-border)]/55 overflow-hidden">
          <AnimatePresence initial={false}>
            {trashedFolders.map((folder) => {
              const wilt = computeShiuliWiltState(folder.trashedAt);
              const blossomId = `f-${folder.id}`;
              return (
                <motion.div
                  layout
                  key={blossomId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 36, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className={`group flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/45 transition-colors ${
                    selectedBlossomId === blossomId ? 'bg-[var(--mj-elevated)]/50' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedBlossomId(blossomId)}
                    className="flex items-center gap-3.5 min-w-0 text-left cursor-pointer"
                  >
                    <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold truncate">{folder.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                        খোপ · {wilt.stageLabelBn}
                        {folder.trashedAt ? (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {formatTrashRemainingBn(folder.trashedAt)}
                          </>
                        ) : null}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleAnimatedRestore({ kind: 'folder', item: folder }, blossomId)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[var(--mj-border)] bg-[var(--mj-panel)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                      <span>পুনরুদ্ধার</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmItem({ kind: 'folder', item: folder })}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্থায়ীভাবে মুছুন</span>
                    </button>
                  </div>
                </motion.div>
              );
            })}

            {trashedFiles.map((file) => {
              const wilt = computeShiuliWiltState(file.trashedAt);
              const blossomId = `i-${file.id}`;
              return (
                <motion.div
                  layout
                  key={blossomId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 36, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className={`flex items-center justify-between gap-3 p-4 flex-wrap hover:bg-[var(--mj-elevated)]/45 transition-colors ${
                    selectedBlossomId === blossomId ? 'bg-[var(--mj-elevated)]/50' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedBlossomId(blossomId)}
                    className="flex items-center gap-3.5 min-w-0 text-left cursor-pointer"
                  >
                    {file.thumbDataUrl ? (
                      <img
                        src={file.thumbDataUrl}
                        alt={file.name}
                        className="w-11 h-11 object-cover border border-[var(--mj-border)] shrink-0 bg-[var(--mj-panel)]"
                        style={{ opacity: Math.max(0.55, wilt.petalOpacity) }}
                      />
                    ) : (
                      <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold truncate">{file.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                        {formatBytesBn(file.size)} · {wilt.stageLabelBn}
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
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleAnimatedRestore({ kind: 'file', item: file }, blossomId)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[var(--mj-border)] bg-[var(--mj-panel)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                      <span>পুনরুদ্ধার</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmItem({ kind: 'file', item: file })}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>স্থায়ীভাবে মুছুন</span>
                    </button>
                  </div>
                </motion.div>
              );
            })}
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
              className="w-full max-w-sm border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-3 text-[var(--mj-danger)]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="mj-font-display text-lg font-bold">স্থায়ীভাবে মুছে ফেলবেন?</h2>
              </div>
              <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
                “{confirmItem.item.name}” স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmItem(null)}
                  className="min-h-[40px] px-4 py-2 border border-[var(--mj-border)] text-sm cursor-pointer"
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
                      setSelectedBlossomId(null);
                      setConfirmItem(null);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[40px] px-5 py-2 bg-[var(--mj-danger)] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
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
              className="w-full max-w-sm border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-3 text-[var(--mj-danger)]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h2 className="mj-font-display text-lg font-bold">সব স্থায়ীভাবে মুছে ফেলবেন?</h2>
              </div>
              <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
                ফেলে রাখা {formatNumberBn(totalItems)} টি ফাইল ও খোপ স্টোরেজ থেকে স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="min-h-[40px] px-4 py-2 border border-[var(--mj-border)] text-sm cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setConfirmEmpty(false);
                    setSweeping(true);
                    if (!calmMode) {
                      await new Promise((resolve) => window.setTimeout(resolve, 680));
                    }
                    try {
                      await onEmptyTrash();
                      setSelectedBlossomId(null);
                    } finally {
                      setSweeping(false);
                      setBusy(false);
                    }
                  }}
                  className="min-h-[40px] px-5 py-2 bg-[var(--mj-danger)] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'উড়িয়ে নেওয়া হচ্ছে…' : 'হ্যাঁ, মুছে ফেলুন'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

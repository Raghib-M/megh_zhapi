import React, { useMemo, useState } from 'react';
import type { FileItem, Folder, StorageStats } from '../types/cloud';
import { TrashPage } from './TrashPage';
import { SeasonsPage } from './SeasonsPage';
import { FillingJhanpi } from '../components/FillingJhanpi';

interface LivingPlacesPreviewProps {
  dayMode: boolean;
  calmMode: boolean;
}

function buildSamplePlacesData(): { files: FileItem[]; folders: Folder[]; stats: StorageStats } {
  const now = new Date('2026-12-30T12:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

  const folders: Folder[] = [
    {
      id: 'pf-1',
      ownerId: 'demo-owner',
      name: 'পুরনো খসড়া',
      parentId: '',
      color: 'amber',
      icon: 'folder',
      starred: false,
      trashed: true,
      trashedAt: daysAgo(14),
      createdAt: daysAgo(90),
      updatedAt: daysAgo(14),
    },
  ];

  const files: FileItem[] = [
    {
      id: 'p-1',
      ownerId: 'demo-owner',
      name: 'আষাঢ়ের-কদম.jpg',
      originalName: 'আষাঢ়ের-কদম.jpg',
      folderId: '',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      category: 'image',
      size: 14_200_000,
      checksum: 'chk-1',
      storagePath: 'demo/k-1',
      tags: ['বর্ষা'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(180),
      capturedAt: daysAgo(180),
    },
    {
      id: 'p-2',
      ownerId: 'demo-owner',
      name: 'কাশফুলের-সন্ধ্যা.mp4',
      originalName: 'কাশফুলের-সন্ধ্যা.mp4',
      folderId: '',
      extension: 'mp4',
      mimeType: 'video/mp4',
      category: 'video',
      size: 48_500_000,
      checksum: 'chk-2',
      storagePath: 'demo/k-2',
      tags: ['শরৎ'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(95),
      updatedAt: daysAgo(95),
      capturedAt: daysAgo(95),
    },
    {
      id: 'p-3',
      ownerId: 'demo-owner',
      name: 'নদীর-গান-২০২৫.m4a',
      originalName: 'নদীর-গান-২০২৫.m4a',
      folderId: '',
      extension: 'm4a',
      mimeType: 'audio/mp4',
      category: 'audio',
      size: 18_300_000,
      checksum: 'chk-3',
      storagePath: 'demo/k-3',
      tags: ['গান'],
      starred: false,
      trashed: false,
      createdAt: daysAgo(410),
      updatedAt: daysAgo(410),
      capturedAt: daysAgo(410),
    },
    {
      id: 'p-4',
      ownerId: 'demo-owner',
      name: 'স্মৃতির-চিঠি-২০২৫.pdf',
      originalName: 'স্মৃতির-চিঠি-২০২৫.pdf',
      folderId: '',
      extension: 'pdf',
      mimeType: 'application/pdf',
      category: 'document',
      size: 6_400_000,
      checksum: 'chk-4',
      storagePath: 'demo/k-4',
      tags: ['চিঠি'],
      starred: false,
      trashed: false,
      createdAt: daysAgo(440),
      updatedAt: daysAgo(440),
    },
    {
      id: 'p-5',
      ownerId: 'demo-owner',
      name: 'ডুপ্লিকেট-নোট.pdf',
      originalName: 'ডুপ্লিকেট-নোট.pdf',
      folderId: '',
      extension: 'pdf',
      mimeType: 'application/pdf',
      category: 'document',
      size: 6_400_000,
      checksum: 'chk-4',
      storagePath: 'demo/k-5',
      tags: [],
      starred: false,
      trashed: false,
      createdAt: daysAgo(12),
      updatedAt: daysAgo(12),
    },
    {
      id: 'pt-1',
      ownerId: 'demo-owner',
      name: 'সদ্য-মুছা-শিউলি.jpg',
      originalName: 'সদ্য-মুছা-শিউলি.jpg',
      folderId: '',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      category: 'image',
      size: 4_100_000,
      checksum: 'chk-t1',
      storagePath: 'demo/kt-1',
      tags: [],
      starred: false,
      trashed: true,
      trashedAt: daysAgo(2),
      createdAt: daysAgo(50),
      updatedAt: daysAgo(2),
    },
    {
      id: 'pt-2',
      ownerId: 'demo-owner',
      name: 'ম্লান-স্ক্রিনশট.png',
      originalName: 'ম্লান-স্ক্রিনশট.png',
      folderId: '',
      extension: 'png',
      mimeType: 'image/png',
      category: 'image',
      size: 2_300_000,
      checksum: 'chk-t2',
      storagePath: 'demo/kt-2',
      tags: [],
      starred: false,
      trashed: true,
      trashedAt: daysAgo(16),
      createdAt: daysAgo(70),
      updatedAt: daysAgo(16),
    },
    {
      id: 'pt-3',
      ownerId: 'demo-owner',
      name: 'পুরনো-খসড়া-ভয়েস.m4a',
      originalName: 'পুরনো-খসড়া-ভয়েস.m4a',
      folderId: '',
      extension: 'm4a',
      mimeType: 'audio/mp4',
      category: 'audio',
      size: 8_900_000,
      checksum: 'chk-t3',
      storagePath: 'demo/kt-3',
      tags: [],
      starred: false,
      trashed: true,
      trashedAt: daysAgo(27),
      createdAt: daysAgo(120),
      updatedAt: daysAgo(27),
    },
  ];

  const usedBytes = files.filter((f) => !f.trashed).reduce((s, f) => s + f.size, 0);
  const quotaBytes = 250 * 1024 * 1024;
  const stats: StorageStats = {
    totalFiles: files.filter((f) => !f.trashed).length,
    totalFolders: folders.filter((f) => !f.trashed).length,
    trashedFiles: files.filter((f) => f.trashed).length,
    usedBytes,
    quotaBytes,
    availableBytes: Math.max(0, quotaBytes - usedBytes),
    usagePercent: Number(((usedBytes / quotaBytes) * 100).toFixed(1)),
    byCategory: {
      image: { count: 1, bytes: 14_200_000 },
      video: { count: 1, bytes: 48_500_000 },
      audio: { count: 1, bytes: 18_300_000 },
      document: { count: 2, bytes: 12_800_000 },
      archive: { count: 0, bytes: 0 },
      other: { count: 0, bytes: 0 },
    },
  };

  return { files, folders, stats };
}

export const LivingPlacesPreview: React.FC<LivingPlacesPreviewProps> = ({ dayMode, calmMode }) => {
  const initial = useMemo(() => buildSamplePlacesData(), []);
  const [files, setFiles] = useState<FileItem[]>(initial.files);
  const [folders, setFolders] = useState<Folder[]>(initial.folders);

  const stats = useMemo<StorageStats>(() => {
    const active = files.filter((f) => !f.trashed);
    const usedBytes = active.reduce((s, f) => s + f.size, 0);
    const byCategory = { ...initial.stats.byCategory };
    (['image', 'video', 'audio', 'document', 'archive', 'other'] as const).forEach((cat) => {
      const catFiles = active.filter((f) => f.category === cat);
      byCategory[cat] = { count: catFiles.length, bytes: catFiles.reduce((s, f) => s + f.size, 0) };
    });
    return {
      ...initial.stats,
      totalFiles: active.length,
      trashedFiles: files.filter((f) => f.trashed).length,
      usedBytes,
      availableBytes: Math.max(0, initial.stats.quotaBytes - usedBytes),
      usagePercent: Number(((usedBytes / initial.stats.quotaBytes) * 100).toFixed(1)),
      byCategory,
    };
  }, [files, initial.stats]);

  const noop = async () => {};

  return (
    <div className="space-y-12">
      <TrashPage
        files={files}
        folders={folders}
        dayMode={dayMode}
        calmMode={calmMode}
        onRestoreFile={async (file) => {
          setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, trashed: false } : f)));
        }}
        onDeleteFilePermanently={async (file) => {
          setFiles((prev) => prev.filter((f) => f.id !== file.id));
        }}
        onRestoreFolder={async (folder) => {
          setFolders((prev) => prev.map((f) => (f.id === folder.id ? { ...f, trashed: false } : f)));
        }}
        onDeleteFolderPermanently={async (folder) => {
          setFolders((prev) => prev.filter((f) => f.id !== folder.id));
        }}
        onEmptyTrash={async () => {
          setFiles((prev) => prev.filter((f) => !f.trashed));
          setFolders((prev) => prev.filter((f) => !f.trashed));
        }}
      />

      <section className="pt-8 border-t border-[var(--mj-border)] space-y-4">
        <div className="space-y-1">
          <p className="text-xs tracking-[0.12em] text-[var(--mj-accent)]">জলঘর · স্তরভিত্তিক স্টোরেজ</p>
          <h2 className="mj-font-display text-3xl text-[var(--mj-text)]">জলঘর</h2>
        </div>
        <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-7">
          <FillingJhanpi files={files} stats={stats} isDemo />
        </div>
      </section>

      <section className="pt-8 border-t border-[var(--mj-border)]">
        <SeasonsPage
          files={files}
          dayMode={dayMode}
          calmMode={calmMode}
          onPreviewFile={() => {}}
          onTriggerUpload={() => {
            void noop();
          }}
        />
      </section>
    </div>
  );
};

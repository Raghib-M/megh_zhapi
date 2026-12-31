import React, { useMemo, useState } from 'react';
import type { FileItem, Folder, NoteColor, QuickNote } from '../types/cloud';
import { ConstellationMapPage } from './ConstellationMapPage';
import { NotesPage } from './NotesPage';

interface Step6PreviewProps {
  dayMode: boolean;
  calmMode: boolean;
}

function buildSampleConstellationData(): { files: FileItem[]; folders: Folder[]; notes: QuickNote[] } {
  const now = new Date('2026-12-30T12:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

  const folders: Folder[] = [
    {
      id: 'sf-1',
      ownerId: 'demo-owner',
      name: 'বর্ষার ছবি',
      parentId: '',
      color: 'teal',
      icon: 'image',
      starred: true,
      trashed: false,
      createdAt: daysAgo(120),
      updatedAt: daysAgo(4),
    },
    {
      id: 'sf-2',
      ownerId: 'demo-owner',
      name: 'গানের খাতা',
      parentId: '',
      color: 'indigo',
      icon: 'music',
      starred: true,
      trashed: false,
      createdAt: daysAgo(190),
      updatedAt: daysAgo(12),
    },
    {
      id: 'sf-3',
      ownerId: 'demo-owner',
      name: 'ব্যক্তিগত চিঠি',
      parentId: '',
      color: 'amber',
      icon: 'book',
      starred: false,
      trashed: false,
      createdAt: daysAgo(280),
      updatedAt: daysAgo(30),
    },
  ];

  const files: FileItem[] = [
    {
      id: 's-1',
      ownerId: 'demo-owner',
      name: 'আষাঢ়ের-কদম.jpg',
      originalName: 'আষাঢ়ের-কদম.jpg',
      folderId: 'sf-1',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      category: 'image',
      size: 28_400_000,
      storagePath: 'demo/s-1',
      tags: ['বর্ষা'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
      capturedAt: daysAgo(3),
    },
    {
      id: 's-2',
      ownerId: 'demo-owner',
      name: 'নদীর-সন্ধ্যা.mp4',
      originalName: 'নদীর-সন্ধ্যা.mp4',
      folderId: 'sf-1',
      extension: 'mp4',
      mimeType: 'video/mp4',
      category: 'video',
      size: 64_200_000,
      storagePath: 'demo/s-2',
      tags: ['নদী'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(18),
      updatedAt: daysAgo(18),
      capturedAt: daysAgo(18),
    },
    {
      id: 's-3',
      ownerId: 'demo-owner',
      name: 'বৃষ্টিভেজা-উঠোন.png',
      originalName: 'বৃষ্টিভেজা-উঠোন.png',
      folderId: 'sf-1',
      extension: 'png',
      mimeType: 'image/png',
      category: 'image',
      size: 12_500_000,
      storagePath: 'demo/s-3',
      tags: [],
      starred: false,
      trashed: false,
      createdAt: daysAgo(90),
      updatedAt: daysAgo(90),
    },
    {
      id: 's-4',
      ownerId: 'demo-owner',
      name: 'রাতের-বাঁশি.m4a',
      originalName: 'রাতের-বাঁশি.m4a',
      folderId: 'sf-2',
      extension: 'm4a',
      mimeType: 'audio/mp4',
      category: 'audio',
      size: 19_800_000,
      storagePath: 'demo/s-4',
      tags: ['গান'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(7),
      updatedAt: daysAgo(7),
    },
    {
      id: 's-5',
      ownerId: 'demo-owner',
      name: 'ভোরের-রাগ.flac',
      originalName: 'ভোরের-রাগ.flac',
      folderId: 'sf-2',
      extension: 'flac',
      mimeType: 'audio/flac',
      category: 'audio',
      size: 42_100_000,
      storagePath: 'demo/s-5',
      tags: [],
      starred: false,
      trashed: false,
      createdAt: daysAgo(62),
      updatedAt: daysAgo(62),
    },
    {
      id: 's-6',
      ownerId: 'demo-owner',
      name: 'নববর্ষের-চিঠি.pdf',
      originalName: 'নববর্ষের-চিঠি.pdf',
      folderId: 'sf-3',
      extension: 'pdf',
      mimeType: 'application/pdf',
      category: 'document',
      size: 7_400_000,
      storagePath: 'demo/s-6',
      tags: ['চিঠি'],
      starred: true,
      trashed: false,
      createdAt: daysAgo(15),
      updatedAt: daysAgo(15),
    },
    {
      id: 's-7',
      ownerId: 'demo-owner',
      name: 'পুরনো-ডায়েরি.zip',
      originalName: 'পুরনো-ডায়েরি.zip',
      folderId: 'sf-3',
      extension: 'zip',
      mimeType: 'application/zip',
      category: 'archive',
      size: 35_000_000,
      storagePath: 'demo/s-7',
      tags: [],
      starred: false,
      trashed: false,
      createdAt: daysAgo(210),
      updatedAt: daysAgo(210),
    },
  ];

  const notes: QuickNote[] = [
    {
      id: 'n-1',
      ownerId: 'demo-owner',
      title: 'আষাঢ়ের ভাবনা',
      content: 'বর্ষার সন্ধ্যায় ছাদে বসে [[রাতের বাঁশি]] শুনতে শুনতে পুরনো [[বর্ষার তালিকা]] দেখলাম।',
      color: 'teal',
      pinned: true,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
    },
    {
      id: 'n-2',
      ownerId: 'demo-owner',
      title: 'রাতের বাঁশি',
      content: 'রবীন্দ্রসংগীত আর হালকা বৃষ্টির শব্দ একসাথে মিশে [[আষাঢ়ের ভাবনা]] জাগিয়ে তোলে।',
      color: 'indigo',
      pinned: true,
      createdAt: daysAgo(9),
      updatedAt: daysAgo(4),
    },
    {
      id: 'n-3',
      ownerId: 'demo-owner',
      title: 'বর্ষার তালিকা',
      content: '১. শিউলি গাছের ছবি\n২. [[নববর্ষের চিঠি]] সাজানো\n৩. পুরনো ভয়েস মেমো শোনা।',
      color: 'amber',
      pinned: false,
      createdAt: daysAgo(14),
      updatedAt: daysAgo(6),
    },
    {
      id: 'n-4',
      ownerId: 'demo-owner',
      title: 'নববর্ষের চিঠি',
      content: 'নিজেকে লেখা এক ছোট চিঠি — শান্ত মনে [[আষাঢ়ের ভাবনা]] আর আগামী বছরের স্বপ্ন।',
      color: 'rose',
      pinned: false,
      createdAt: daysAgo(24),
      updatedAt: daysAgo(10),
    },
  ];

  return { files, folders, notes };
}

export const Step6Preview: React.FC<Step6PreviewProps> = ({ dayMode, calmMode }) => {
  const initial = useMemo(() => buildSampleConstellationData(), []);
  const [notes, setNotes] = useState<QuickNote[]>(initial.notes);
  const [notice, setNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  return (
    <div
      className={`space-y-14 ${dayMode ? '' : 'dark'}`}
      data-calm={calmMode ? 'true' : 'false'}
    >
      {notice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 border border-[var(--mj-accent)] bg-[var(--mj-surface)] px-4 py-2.5 text-xs text-[var(--mj-text)] shadow-lg"
        >
          {notice}
        </div>
      )}

      <section aria-label="তারামণ্ডল নমুনা">
        <ConstellationMapPage
          files={initial.files}
          folders={initial.folders}
          onOpenFolder={(id) => {
            const folder = initial.folders.find((f) => f.id === id);
            notify(folder ? `খোপ খোলা হয়েছে: ${folder.name}` : 'খোপ খোলা হয়েছে');
          }}
          onPreviewFile={(file) => notify(`প্রিভিউ: ${file.name}`)}
        />
      </section>

      <section aria-label="পদ্মপুকুর নমুনা" className="pt-8 border-t border-[var(--mj-border)] scroll-mt-20">
        <NotesPage
          notes={notes}
          onCreateNote={async (payload: { title: string; content: string; color: NoteColor; pinned?: boolean }) => {
            const next: QuickNote = {
              id: `demo-n-${Date.now()}`,
              ownerId: 'demo-owner',
              title: payload.title,
              content: payload.content,
              color: payload.color,
              pinned: Boolean(payload.pinned),
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            setNotes((prev) => [next, ...prev]);
          }}
          onUpdateNote={async (id, patch) => {
            setNotes((prev) =>
              prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: new Date() } : n))
            );
          }}
          onDeleteNote={async (id) => {
            setNotes((prev) => prev.filter((n) => n.id !== id));
          }}
          onNotify={(msg) => notify(msg)}
        />
      </section>
    </div>
  );
};

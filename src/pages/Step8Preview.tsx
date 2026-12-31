import React, { useMemo, useState } from 'react';
import type { FileItem } from '../types/cloud';
import { RoomsStudioPanel } from '../components/RoomsStudioModal';

interface Step8PreviewProps {
  dayMode: boolean;
  calmMode: boolean;
}

function buildSampleRoomFiles(): FileItem[] {
  return [
    {
      id: 'r-1',
      ownerId: 'demo-owner',
      name: 'IMG_20251231_080000.jpg',
      originalName: 'IMG_20251231_080000.jpg',
      storagePath: 'demo/r-1',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 6_200_000,
      folderId: '',
      starred: true,
      trashed: false,
      tags: ['বর্ষা'],
      dominantColor: '#5FC9BC',
      capturedAt: new Date('2025-12-31T08:00:00Z'), // On this day candidate
      createdAt: new Date('2025-12-31T08:00:00Z'),
      updatedAt: new Date('2025-12-31T08:00:00Z'),
    },
    {
      id: 'r-2',
      ownerId: 'demo-owner',
      name: 'বৃষ্টিভেজা-সন্ধ্যা.jpg',
      originalName: 'বৃষ্টিভেজা-সন্ধ্যা.jpg',
      storagePath: 'demo/r-2',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 4_800_000,
      folderId: '',
      starred: true,
      trashed: false,
      tags: ['নদী'],
      dominantColor: '#4F6FE0',
      capturedAt: new Date('2026-07-18T17:00:00Z'),
      createdAt: new Date('2026-07-18T17:00:00Z'),
      updatedAt: new Date('2026-07-18T17:00:00Z'),
    },
    {
      id: 'r-3',
      ownerId: 'demo-owner',
      name: 'রাতের-বাঁশি.m4a',
      originalName: 'রাতের-বাঁশি.m4a',
      storagePath: 'demo/r-3',
      mimeType: 'audio/mp4',
      extension: 'm4a',
      category: 'audio',
      size: 9_400_000,
      folderId: '',
      starred: true,
      trashed: false,
      tags: ['গান'],
      createdAt: new Date('2026-11-12T20:00:00Z'),
      updatedAt: new Date('2026-11-12T20:00:00Z'),
    },
    {
      id: 'r-4',
      ownerId: 'demo-owner',
      name: 'গীতাঞ্জলি-সংগ্রহ.pdf',
      originalName: 'গীতাঞ্জলি-সংগ্রহ.pdf',
      storagePath: 'demo/r-4',
      mimeType: 'application/pdf',
      extension: 'pdf',
      category: 'document',
      size: 3_100_000,
      folderId: '',
      starred: false,
      trashed: false,
      tags: ['বই'],
      createdAt: new Date('2026-12-20T09:00:00Z'),
      updatedAt: new Date('2026-12-20T09:00:00Z'),
    },
    {
      id: 'r-5',
      ownerId: 'demo-owner',
      name: 'কাশফুলের-নদী.mp4',
      originalName: 'কাশফুলের-নদী.mp4',
      storagePath: 'demo/r-5',
      mimeType: 'video/mp4',
      extension: 'mp4',
      category: 'video',
      size: 42_000_000,
      folderId: '',
      starred: false,
      trashed: false,
      tags: ['শরৎ'],
      createdAt: new Date('2026-09-28T16:30:00Z'),
      updatedAt: new Date('2026-09-28T16:30:00Z'),
    },
  ];
}

export const Step8Preview: React.FC<Step8PreviewProps> = ({ dayMode, calmMode }) => {
  const sampleFiles = useMemo(() => buildSampleRoomFiles(), []);
  const [notice, setNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  return (
    <div className={`space-y-6 ${dayMode ? '' : 'dark'}`} data-calm={calmMode ? 'true' : 'false'}>
      {notice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 border border-[var(--mj-accent)] bg-[var(--mj-surface)] px-4 py-2.5 text-xs text-[var(--mj-text)] shadow-lg"
        >
          {notice}
        </div>
      )}

      <div className="space-y-1.5 max-w-2xl">
        <p className="text-xs text-[var(--mj-accent)]">
          সাজানো, উপভোগ ও ভাগ করা · সময়-সিন্দুক ও পোস্টকার্ড
        </p>
        <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold text-[var(--mj-text)]">
          ঘর, সিন্দুক ও পোস্টকার্ড
        </h1>
        <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
          স্মার্ট অ্যালবাম, প্রস্তাবিত শিরোনাম ও ট্যাগ, সময়-সিন্দুক, স্মৃতির চলচিত্র, ভিনাইল গানের ঘর, PDF বুকমার্ক এবং মেয়াদসহ পোস্টকার্ড।
        </p>
      </div>

      <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-6">
        <RoomsStudioPanel files={sampleFiles} onNotify={notify} />
      </div>
    </div>
  );
};

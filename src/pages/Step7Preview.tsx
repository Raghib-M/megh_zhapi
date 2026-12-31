import React, { useMemo, useState } from 'react';
import { FileSearch, Mic, Sparkles } from 'lucide-react';
import type { FileItem, Folder } from '../types/cloud';
import { filterFilesBySmartCriteria, parseSmartQuery, QUICK_SEARCH_SUGGESTIONS } from '../utils/smartSearch';
import { findSimilarPhotos, SEARCH_COLOR_PALETTE } from '../utils/findHelpers';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { CaptureStudioPanel } from '../components/CaptureStudioModal';

interface Step7PreviewProps {
  dayMode: boolean;
  calmMode: boolean;
}

function buildSampleFindData(): { files: FileItem[]; folders: Folder[]; textIndex: Record<string, string> } {
  const now = new Date('2026-12-30T12:00:00Z');
  const folders: Folder[] = [
    {
      id: 'ff-1',
      ownerId: 'demo-owner',
      name: 'বর্ষার অ্যালবাম',
      parentId: '',
      color: 'teal',
      icon: 'image',
      starred: true,
      trashed: false,
      createdAt: new Date('2026-07-01T00:00:00Z'),
      updatedAt: new Date('2026-07-24T00:00:00Z'),
    },
    {
      id: 'ff-2',
      ownerId: 'demo-owner',
      name: 'নথি ও রসিদ',
      parentId: '',
      color: 'amber',
      icon: 'book',
      starred: false,
      trashed: false,
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-12-10T00:00:00Z'),
    },
  ];

  const files: FileItem[] = [
    {
      id: 'f-1',
      ownerId: 'demo-owner',
      name: 'আষাঢ়ের-মেঘলা-নদী.jpg',
      originalName: 'আষাঢ়ের-মেঘলা-নদী.jpg',
      storagePath: 'demo/f-1',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 6_400_000,
      folderId: 'ff-1',
      starred: true,
      trashed: false,
      tags: ['বর্ষা', 'নদী'],
      dominantColor: '#4F6FE0',
      width: 1600,
      height: 1000,
      capturedAt: new Date('2026-07-18T10:30:00Z'),
      createdAt: new Date('2026-07-18T10:30:00Z'),
      updatedAt: new Date('2026-07-18T10:30:00Z'),
    },
    {
      id: 'f-2',
      ownerId: 'demo-owner',
      name: 'বৃষ্টিভেজা-বাইরে.jpg',
      originalName: 'বৃষ্টিভেজা-বাইরে.jpg',
      storagePath: 'demo/f-2',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 4_800_000,
      folderId: 'ff-1',
      starred: false,
      trashed: false,
      tags: ['বর্ষা'],
      dominantColor: '#5B7DE6',
      width: 1600,
      height: 1000,
      capturedAt: new Date('2026-07-21T16:10:00Z'),
      createdAt: new Date('2026-07-21T16:10:00Z'),
      updatedAt: new Date('2026-07-21T16:10:00Z'),
    },
    {
      id: 'f-3',
      ownerId: 'demo-owner',
      name: 'শিউলি-সকাল-পৌষ.jpg',
      originalName: 'শিউলি-সকাল-পৌষ.jpg',
      storagePath: 'demo/f-3',
      mimeType: 'image/jpeg',
      extension: 'jpg',
      category: 'image',
      size: 3_100_000,
      folderId: 'ff-1',
      starred: true,
      trashed: false,
      tags: ['শিউলি', 'শীত'],
      dominantColor: '#F0803C',
      width: 1080,
      height: 1440,
      capturedAt: new Date('2026-12-22T06:40:00Z'),
      createdAt: new Date('2026-12-22T06:40:00Z'),
      updatedAt: new Date('2026-12-22T06:40:00Z'),
    },
    {
      id: 'f-4',
      ownerId: 'demo-owner',
      name: 'বইমেলা-রসিদ-স্ক্যান.pdf',
      originalName: 'বইমেলা-রসিদ-স্ক্যান.pdf',
      storagePath: 'demo/f-4',
      mimeType: 'application/pdf',
      extension: 'pdf',
      category: 'document',
      size: 1_200_000,
      folderId: 'ff-2',
      starred: false,
      trashed: false,
      tags: ['রসিদ', 'বই'],
      createdAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
    },
    {
      id: 'f-5',
      ownerId: 'demo-owner',
      name: 'রাতের-বৃষ্টির-গান.m4a',
      originalName: 'রাতের-বৃষ্টির-গান.m4a',
      storagePath: 'demo/f-5',
      mimeType: 'audio/mp4',
      extension: 'm4a',
      category: 'audio',
      size: 11_800_000,
      folderId: '',
      starred: true,
      trashed: false,
      tags: ['গান'],
      createdAt: new Date('2026-08-05T21:00:00Z'),
      updatedAt: new Date('2026-08-05T21:00:00Z'),
    },
    {
      id: 'f-6',
      ownerId: 'demo-owner',
      name: 'কাশফুলের-নদী.mp4',
      originalName: 'কাশফুলের-নদী.mp4',
      storagePath: 'demo/f-6',
      mimeType: 'video/mp4',
      extension: 'mp4',
      category: 'video',
      size: 46_000_000,
      folderId: '',
      starred: false,
      trashed: false,
      tags: ['শরৎ'],
      createdAt: new Date('2026-09-25T17:15:00Z'),
      updatedAt: new Date('2026-09-25T17:15:00Z'),
    },
  ];

  const textIndex: Record<string, string> = {
    'f-4': 'একুশে বইমেলা ২০২৬ রবীন্দ্রনাথ গীতাঞ্জলি মেঘদূত মোট মূল্য ৫৪০ টাকা',
  };

  return { files, folders, textIndex };
}

export const Step7Preview: React.FC<Step7PreviewProps> = ({ dayMode, calmMode }) => {
  const sample = useMemo(() => buildSampleFindData(), []);
  const [query, setQuery] = useState('গত বর্ষার ছবি');
  const [selectedSimilarBaseId, setSelectedSimilarBaseId] = useState<string>('f-1');
  const [notice, setNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  const criteria = useMemo(() => parseSmartQuery(query, new Date('2026-12-30T12:00:00Z')), [query]);
  const matches = useMemo(
    () =>
      query.trim()
        ? filterFilesBySmartCriteria(sample.files, sample.folders, criteria, sample.textIndex)
        : sample.files,
    [sample, criteria, query]
  );

  const similarBase = useMemo(
    () => sample.files.find((f) => f.id === selectedSimilarBaseId) || sample.files[0],
    [sample.files, selectedSimilarBaseId]
  );
  const similarMatches = useMemo(() => findSimilarPhotos(similarBase, sample.files), [similarBase, sample.files]);

  const handleVoiceDemo = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      notify('এই ব্রাউজারে ভয়েস খোঁজ নেই — বাংলা বা বাংলিশ লিখে খুঁজুন।');
      return;
    }
    try {
      const r = new Ctor();
      r.lang = 'bn-BD';
      r.onresult = (e) => {
        const spoken = e.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) setQuery(spoken);
      };
      r.onerror = () => notify('ভয়েস শনাক্ত করা যায়নি।');
      r.start();
    } catch {
      notify('মাইক্রোফোন চালু করা যায়নি।');
    }
  };

  return (
    <div
      className={`space-y-12 ${dayMode ? '' : 'dark'}`}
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

      {/* Part 1: Find — Natural Search, Seasons, Banglish, Color & OCR Text */}
      <section aria-label="স্মার্ট খোঁজ" className="space-y-6">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs text-[var(--mj-accent)]">
            খোঁজ ও সংগ্রহ · বাংলা, ইংরেজি, বাংলিশ ও ভয়েস
          </p>
          <h1 className="mj-font-display text-3xl sm:text-4xl font-semibold text-[var(--mj-text)]">
            স্মার্ট খোঁজ
          </h1>
          <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
            “গত বর্ষার ছবি”, “priyo nil chobi” বা স্ক্যান করা PDF-এর ভেতরের লেখা (“গীতাঞ্জলি”) লিখে খুঁজুন।
          </p>
        </div>

        <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 border border-[var(--mj-accent)]/45 bg-[var(--mj-bg)] px-3">
            <FileSearch className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="প্রাকৃতিক ভাষায় খুঁজুন"
              placeholder="যেমন: গত বর্ষার ছবি, priyo nil chobi, গীতাঞ্জলি…"
              className="flex-1 min-h-[42px] bg-transparent text-sm text-[var(--mj-text)] outline-none placeholder:text-[var(--mj-text-muted)]"
            />
            <button
              type="button"
              onClick={handleVoiceDemo}
              aria-label="ভয়েস দিয়ে খুঁজুন"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[var(--mj-accent)] hover:text-[#F0803C] cursor-pointer"
            >
              <Mic className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {QUICK_SEARCH_SUGGESTIONS.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  onClick={() => setQuery(item.query)}
                  className={`px-2.5 py-1 border cursor-pointer transition-colors ${
                    query === item.query
                      ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/16 text-[var(--mj-text)] font-medium'
                      : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setQuery('গীতাঞ্জলি')}
                className={`px-2.5 py-1 border cursor-pointer transition-colors ${
                  query === 'গীতাঞ্জলি'
                    ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/16 text-[var(--mj-text)] font-medium'
                    : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                PDF ভেতরের লেখা: “গীতাঞ্জলি”
              </button>
            </div>

            <div className="flex items-center gap-1.5" aria-label="রঙ অনুযায়ী খুঁজুন">
              <span className="text-[11px] text-[var(--mj-text-muted)] mr-1">রঙ:</span>
              {SEARCH_COLOR_PALETTE.slice(0, 6).map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => setQuery(`${sw.labelBn} ছবি`)}
                  title={`${sw.labelBn} রঙের ছবি`}
                  aria-label={`${sw.labelBn} রঙের ছবি খুঁজুন`}
                  className="w-5 h-5 border border-[#F6F1E7]/35 cursor-pointer hover:scale-110 transition-transform"
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-[var(--mj-text-muted)] pt-2 border-t border-[var(--mj-border)]">
            <span>
              {criteria.summaryBn ? `শনাক্ত ফিল্টার: ${criteria.summaryBn}` : 'সরাসরি লেখা/PDF ইনডেক্সে খোঁজা হচ্ছে'}
            </span>
            <span className="tabular-nums text-[var(--mj-text)]">
              {formatNumberBn(matches.length)} টি ফাইল মিলেছে
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
            {matches.map((file) => (
              <article
                key={file.id}
                onClick={() => {
                  if (file.category === 'image') setSelectedSimilarBaseId(file.id);
                }}
                className="border border-[var(--mj-border)] bg-[var(--mj-bg)] p-3.5 space-y-2 cursor-pointer hover:border-[var(--mj-accent)]/60 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--mj-text)] truncate">{file.name}</span>
                  {file.dominantColor && (
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0 border border-[#F6F1E7]/30"
                      style={{ backgroundColor: file.dominantColor }}
                    />
                  )}
                </div>
                <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                  {file.extension.toUpperCase()} · {formatBytesBn(file.size)}
                </div>
                {sample.textIndex[file.id] && (
                  <p className="text-[11px] text-[#5FC9BC] line-clamp-1">
                    ভেতরের লেখা: {sample.textIndex[file.id]}
                  </p>
                )}
              </article>
            ))}
          </div>
        </div>

        {/* Similar Photos Strip */}
        <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-[var(--mj-text)] inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--mj-accent)]" />
              <span>“{similarBase.name}”-এর সাথে মিল থাকা ছবি</span>
            </h2>
            <span className="text-xs text-[var(--mj-text-muted)] tabular-nums">
              {formatNumberBn(similarMatches.length)} টি মিল
            </span>
          </div>
          {similarMatches.length === 0 ? (
            <p className="text-xs text-[var(--mj-text-muted)]">একই রঙ বা অনুপাতের কোনো কাছাকাছি ছবি পাওয়া যায়নি।</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {similarMatches.map((m) => (
                <div
                  key={m.file.id}
                  className="flex items-center gap-3 border border-[var(--mj-border)] bg-[var(--mj-bg)] p-3"
                >
                  <span
                    className="w-8 h-8 shrink-0 border border-[#F6F1E7]/30"
                    style={{ backgroundColor: m.file.dominantColor || '#5FC9BC' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[var(--mj-text)] truncate">{m.file.name}</div>
                    <div className="text-[11px] text-[var(--mj-text-muted)]">
                      {m.reasonBn} · মিল {formatNumberBn(m.score)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Part 2: Capture Studio (Document Scanner, Voice Memo, Quick Capture) */}
      <section aria-label="সংগ্রহ স্টুডিও" className="pt-8 border-t border-[var(--mj-border)] space-y-4 scroll-mt-20">
        <div className="space-y-1">
          <p className="text-xs text-[var(--mj-accent)]">
            সংগ্রহ স্টুডিও · ব্রাউজারেই প্রক্রিয়াজাত
          </p>
          <h2 className="mj-font-display text-3xl text-[var(--mj-text)]">স্ক্যান ও ভয়েস মেমো</h2>
        </div>
        <div className="border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-6">
          <CaptureStudioPanel onNotify={notify} />
        </div>
      </section>
    </div>
  );
};

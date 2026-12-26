import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FileCategory, FileItem, StorageStats } from '../types/cloud';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import {
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatDateBn,
  formatNumberBn,
  formatPercentBn,
} from '../utils/formatBn';

interface StorageAnalyticsPageProps {
  files: FileItem[];
  stats: StorageStats;
  onPreviewFile: (file: FileItem) => void;
  onOpenCategory?: (cat: FileCategory) => void;
}

const CATEGORIES: FileCategory[] = ['image', 'video', 'document', 'audio', 'archive', 'other'];

export const StorageAnalyticsPage: React.FC<StorageAnalyticsPageProps> = ({
  files,
  stats,
  onPreviewFile,
  onOpenCategory,
}) => {
  const [listMode, setListMode] = useState<'largest' | 'untagged'>('largest');
  const categoryData = useMemo(() => {
    return CATEGORIES.map((cat) => ({
      key: cat,
      name: CATEGORY_LABELS_BN[cat],
      bytes: stats.byCategory[cat].bytes,
      mb: Number((stats.byCategory[cat].bytes / (1024 * 1024)).toFixed(2)),
      count: stats.byCategory[cat].count,
      color: CATEGORY_ACCENTS[cat].hex,
    }));
  }, [stats]);

  const pieData = categoryData.filter((d) => d.bytes > 0);
  const displayFiles = useMemo(() => {
    const active = files.filter((f) => !f.trashed);
    if (listMode === 'untagged') {
      return active.filter((f) => f.tags.length === 0).slice(0, 8);
    }
    return [...active].sort((a, b) => b.size - a.size).slice(0, 6);
  }, [files, listMode]);

  return (
    <div className="space-y-6 mj-fade-in">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold">জায়গার হিসাব</h1>
        <p className="text-sm text-[var(--mj-text-muted)]">
          প্রকৃত সংরক্ষিত ফাইলের ভিত্তিতে স্টোরেজ ব্যবহার ও শ্রেণিভিত্তিক বিশ্লেষণ।
        </p>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-1"
          style={{ '--mj-delay': '40ms' } as React.CSSProperties}
        >
          <div className="text-xs text-[var(--mj-text-muted)]">মোট নির্ধারিত কোটা</div>
          <div className="text-xl font-semibold tabular-nums">{formatBytesBn(stats.quotaBytes)}</div>
        </div>
        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-1"
          style={{ '--mj-delay': '90ms' } as React.CSSProperties}
        >
          <div className="text-xs text-[var(--mj-text-muted)]">ব্যবহৃত জায়গা</div>
          <div className="text-xl font-semibold tabular-nums text-[var(--mj-primary)]">
            {formatBytesBn(stats.usedBytes)}
          </div>
          <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
            {formatPercentBn(stats.usagePercent)}
          </div>
        </div>
        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-1"
          style={{ '--mj-delay': '140ms' } as React.CSSProperties}
        >
          <div className="text-xs text-[var(--mj-text-muted)]">খালি জায়গা</div>
          <div className="text-xl font-semibold tabular-nums text-[var(--mj-secondary)]">
            {formatBytesBn(stats.availableBytes)}
          </div>
        </div>
        <div
          className="mj-card-lively mj-stagger-item rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-1"
          style={{ '--mj-delay': '190ms' } as React.CSSProperties}
        >
          <div className="text-xs text-[var(--mj-text-muted)]">মোট সক্রিয় ফাইল</div>
          <div className="text-xl font-semibold tabular-nums">{formatNumberBn(stats.totalFiles)}</div>
          <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
            ফেলে রাখা: {formatNumberBn(stats.trashedFiles)} টি
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4">
          <h2 className="text-sm font-semibold">শ্রেণি অনুযায়ী ব্যবহৃত জায়গা (এমবি)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fill: 'var(--mj-text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${formatNumberBn(Number(value || 0))} এমবি`, 'ব্যবহৃত']}
                  contentStyle={{
                    backgroundColor: 'var(--mj-elevated)',
                    borderColor: 'var(--mj-border)',
                    borderRadius: '8px',
                    color: 'var(--mj-text)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="mb" radius={[6, 6, 0, 0]}>
                  {categoryData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4">
          <h2 className="text-sm font-semibold">ফাইলের অনুপাত</h2>
          {pieData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[var(--mj-text-muted)]">
              এখনও কোনো ফাইল সংরক্ষিত নেই।
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="bytes"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [formatBytesBn(Number(value || 0)), 'আকার']}
                    contentStyle={{
                      backgroundColor: 'var(--mj-elevated)',
                      borderColor: 'var(--mj-border)',
                      borderRadius: '8px',
                      color: 'var(--mj-text)',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Category jump strip */}
      {onOpenCategory && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {categoryData.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onOpenCategory(item.key)}
              className="mj-card-lively rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-3 text-left hover:border-[var(--mj-primary)]/50 cursor-pointer space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                <span>{item.name}</span>
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                {formatNumberBn(item.count)} টি · {formatBytesBn(item.bytes)}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Largest / Untagged files */}
      <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--mj-border)] flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold">
            {listMode === 'largest' ? 'সবচেয়ে বড় ফাইলসমূহ' : 'ট্যাগহীন ফাইলসমূহ'}
          </h2>
          <div className="inline-flex rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setListMode('largest')}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                listMode === 'largest' ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)] font-medium' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              সবচেয়ে বড়
            </button>
            <button
              type="button"
              onClick={() => setListMode('untagged')}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                listMode === 'untagged' ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)] font-medium' : 'text-[var(--mj-text-muted)]'
              }`}
            >
              ট্যাগহীন
            </button>
          </div>
        </div>
        {displayFiles.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--mj-text-muted)]">
            {listMode === 'untagged' ? 'সব ফাইলেই ট্যাগ যুক্ত আছে!' : 'কোনো ফাইল পাওয়া যায়নি।'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--mj-border)]/70">
            {displayFiles.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => onPreviewFile(file)}
                className="w-full flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--mj-elevated)]/60 transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{file.name}</div>
                    <div className="text-xs text-[var(--mj-text-muted)]">
                      {CATEGORY_LABELS_BN[file.category]} · {formatDateBn(file.createdAt)}
                    </div>
                  </div>
                </div>
                <span className="text-sm font-medium tabular-nums shrink-0">
                  {formatBytesBn(file.size)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

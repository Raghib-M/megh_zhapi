import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Copy,
  Database,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import type { ActivityLog, FileCategory, FileItem, Folder, NavSection, QuickNote, StorageStats } from '../types/cloud';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { AnimatedText } from '../components/AnimatedText';
import { StorageTreemap } from '../components/StorageTreemap';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import {
  CATEGORY_LABELS_BN,
  formatBytesBn,
  formatDateBn,
  formatNumberBn,
  formatPercentBn,
} from '../utils/formatBn';
import {
  computeExtensionBreakdown,
  computeSizeBuckets,
  computeUploadTimeline,
  computeVaultHealthScore,
  findDuplicateGroups,
  findEmptyFolders,
} from '../utils/storageHubHelpers';
import {
  buildCategoryRadarData,
  buildCsvInventory,
  buildDemoPreviewData,
  buildJsonBackupPayload,
  triggerBrowserDownload,
} from '../utils/vaultExport';

interface StorageAnalyticsPageProps {
  files: FileItem[];
  folders?: Folder[];
  notes?: QuickNote[];
  activities?: ActivityLog[];
  stats: StorageStats;
  onPreviewFile: (file: FileItem) => void;
  onOpenCategory?: (cat: FileCategory) => void;
  onNavigate?: (section: NavSection, folderId?: string, category?: FileCategory) => void;
  onTrashFile?: (file: FileItem) => Promise<void>;
  onTrashFolder?: (folder: Folder) => Promise<void>;
}

const CATEGORIES: FileCategory[] = ['image', 'video', 'document', 'audio', 'archive', 'other'];

type AuditTab = 'largest' | 'untagged' | 'duplicates' | 'empty_folders';

function getHealthColor(score: number): string {
  if (score >= 85) return '#62D6C5';
  if (score >= 65) return '#91A8FF';
  if (score >= 45) return '#EBC77C';
  return '#F07676';
}

export const StorageAnalyticsPage: React.FC<StorageAnalyticsPageProps> = ({
  files,
  folders = [],
  notes = [],
  activities = [],
  stats,
  onPreviewFile,
  onOpenCategory,
  onNavigate,
  onTrashFile,
  onTrashFolder,
}) => {
  const [auditTab, setAuditTab] = useState<AuditTab>('largest');
  const [timelineMetric, setTimelineMetric] = useState<'count' | 'kb'>('count');
  const [hoveredCat, setHoveredCat] = useState<FileCategory | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  const realActiveCount = useMemo(() => files.filter((f) => !f.trashed).length, [files]);
  const demoBundle = useMemo(() => buildDemoPreviewData(), []);

  const viewFiles = demoMode ? demoBundle.files : files;
  const viewFolders = demoMode ? demoBundle.folders : folders;
  const viewActivities = demoMode ? demoBundle.activities : activities;
  const viewStats = demoMode ? demoBundle.stats : stats;

  const activeFiles = useMemo(() => viewFiles.filter((f) => !f.trashed), [viewFiles]);

  const categoryData = useMemo(
    () =>
      CATEGORIES.map((cat) => ({
        key: cat,
        name: CATEGORY_LABELS_BN[cat],
        bytes: viewStats.byCategory[cat].bytes,
        mb: Number((viewStats.byCategory[cat].bytes / (1024 * 1024)).toFixed(2)),
        count: viewStats.byCategory[cat].count,
        color: CATEGORY_ACCENTS[cat].hex,
      })),
    [viewStats]
  );

  const pieData = useMemo(() => categoryData.filter((d) => d.bytes > 0), [categoryData]);
  const radarData = useMemo(() => buildCategoryRadarData(viewStats), [viewStats]);
  const sizeBuckets = useMemo(() => computeSizeBuckets(viewFiles), [viewFiles]);
  const timelineData = useMemo(() => computeUploadTimeline(viewFiles, 14), [viewFiles]);
  const extensionStats = useMemo(() => computeExtensionBreakdown(viewFiles, 6), [viewFiles]);
  const duplicateGroups = useMemo(() => findDuplicateGroups(viewFiles), [viewFiles]);
  const emptyFolders = useMemo(() => findEmptyFolders(viewFolders, viewFiles), [viewFolders, viewFiles]);
  const health = useMemo(
    () => computeVaultHealthScore(viewFiles, viewFolders, viewStats),
    [viewFiles, viewFolders, viewStats]
  );

  const largestFiles = useMemo(() => [...activeFiles].sort((a, b) => b.size - a.size).slice(0, 8), [activeFiles]);
  const untaggedFiles = useMemo(() => activeFiles.filter((f) => f.tags.length === 0).slice(0, 8), [activeFiles]);
  const totalDupWasted = useMemo(() => duplicateGroups.reduce((s, g) => s + g.wastedBytes, 0), [duplicateGroups]);
  const maxExtBytes = useMemo(() => Math.max(1, ...extensionStats.map((e) => e.bytes)), [extensionStats]);

  const gaugeRadius = 46;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - health.score / 100);
  const healthColor = getHealthColor(health.score);

  const handleExportJson = () => {
    const payload = buildJsonBackupPayload({ files, folders, notes, stats });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBrowserDownload(
      `meghjhanpi-backup-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const csv = buildCsvInventory(files, folders);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBrowserDownload(`meghjhanpi-files-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleTrashFileClick = async (file: FileItem) => {
    if (!onTrashFile || demoMode) return;
    setBusyId(file.id);
    try {
      await onTrashFile(file);
    } finally {
      setBusyId(null);
    }
  };

  const handleTrashFolderClick = async (folder: Folder) => {
    if (!onTrashFolder || demoMode) return;
    setBusyId(folder.id);
    try {
      await onTrashFolder(folder);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 mj-page-enter">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="mj-font-display text-2xl sm:text-3xl leading-tight">
            <AnimatedText mode="ink" text="জায়গার বিশ্লেষণ ও ভল্ট স্টুডিও" staggerMs={50} />
          </h1>
          <p className="text-sm text-[var(--mj-text-muted)] mt-0.5">
            ট্রি-ম্যাপ, ৯১ দিনের সক্রিয়তা হিটম্যাপ, রেডার চার্ট, ডুপ্লিকেট অডিট ও নিরাপদ ব্যাকআপ এক্সপোর্ট।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDemoMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              demoMode
                ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/15 text-[var(--mj-accent)]'
                : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text)] hover:border-[var(--mj-accent)]/60'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>{demoMode ? 'ডেমো বন্ধ করুন' : 'নমুনা প্রিভিউ'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs font-medium hover:border-[var(--mj-primary)]/60 transition cursor-pointer whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5 text-[var(--mj-primary)] shrink-0" />
            <span>JSON ব্যাকআপ</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs font-medium hover:border-[var(--mj-secondary)]/60 transition cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--mj-secondary)] shrink-0" />
            <span>CSV তালিকা</span>
          </button>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('storage-pools')}
              className="mj-btn-sheen inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>স্টোরেজ পুল</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {demoMode && (
        <div className="rounded-xl border border-[var(--mj-accent)]/45 bg-[var(--mj-accent)]/12 px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2 text-[var(--mj-text)]">
            <Sparkles className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
            <span>
              <strong className="font-semibold text-[var(--mj-accent)]">ডেমো প্রিভিউ — আসল ফাইল নয়।</strong>{' '}
              সব চার্ট, ট্রি-ম্যাপ ও হিটম্যাপ নমুনা ডেটা দিয়ে দেখানো হচ্ছে। JSON/CSV ব্যাকআপ সবসময় আপনার আসল ভল্ট থেকেই ডাউনলোড হবে।
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDemoMode(false)}
            className="text-[var(--mj-accent)] font-semibold hover:underline cursor-pointer shrink-0"
          >
            আসল ভল্টে ফিরুন
          </button>
        </div>
      )}

      {!demoMode && realActiveCount === 0 && (
        <div className="rounded-xl border border-dashed border-[var(--mj-primary)]/45 bg-[var(--mj-primary)]/8 px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
          <span className="text-[var(--mj-text)]">
            আপনার ভল্ট এখন খালি থাকায় চার্টগুলোতে শূন্য দেখাচ্ছে। সব ভিজ্যুয়ালাইজেশন এক ক্লিকে পরখ করে দেখুন!
          </span>
          <button
            type="button"
            onClick={() => setDemoMode(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>নমুনা প্রিভিউ চালু করুন</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5">
          <div className="relative w-28 h-28 shrink-0">
            <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90" aria-hidden="true">
              <circle cx="56" cy="56" r={gaugeRadius} fill="none" stroke="var(--mj-bg)" strokeWidth="10" />
              <circle
                cx="56"
                cy="56"
                r={gaugeRadius}
                fill="none"
                stroke={healthColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={gaugeCircumference}
                strokeDashoffset={gaugeDashOffset}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold tabular-nums leading-none" style={{ color: healthColor }}>
                {formatNumberBn(health.score)}
              </span>
              <span className="text-[10px] text-[var(--mj-text-muted)] mt-1">১০০-এর মধ্যে</span>
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-2.5 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: healthColor }} />
              <h2 className="mj-font-display text-lg leading-tight">
                ভল্ট স্বাস্থ্য: <span style={{ color: healthColor }}>{health.gradeBn}</span>
              </h2>
            </div>
            <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">{health.tips[0]}</p>
            <div className="flex items-center justify-center sm:justify-start gap-3 text-[11px] text-[var(--mj-text-muted)] tabular-nums pt-0.5">
              <span>খোপে: {formatPercentBn(health.folderedRatio * 100)}</span>
              <span aria-hidden="true">·</span>
              <span>ট্যাগযুক্ত: {formatPercentBn(health.taggedRatio * 100)}</span>
              <span aria-hidden="true">·</span>
              <span>ডুপ্লিকেট: {formatNumberBn(health.duplicateCount)}</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--mj-primary)]" />
                <span>আনুপাতিক জায়গার মানচিত্র</span>
              </h2>
              <p className="text-xs text-[var(--mj-text-muted)] mt-0.5 tabular-nums">
                {formatBytesBn(viewStats.usedBytes)} ব্যবহৃত · {formatBytesBn(viewStats.availableBytes)} খালি ({formatBytesBn(viewStats.quotaBytes)} মোট)
              </p>
            </div>
            <span className="text-lg font-semibold tabular-nums text-[var(--mj-primary)]">
              {formatPercentBn(viewStats.usagePercent)}
            </span>
          </div>

          <div className="h-5 w-full rounded-xl bg-[var(--mj-bg)] p-0.5 flex gap-1 overflow-hidden border border-[var(--mj-border)]/60">
            {viewStats.usedBytes > 0 ? (
              categoryData
                .filter((d) => d.bytes > 0)
                .map((d) => {
                  const pct = Math.max(3, (d.bytes / viewStats.usedBytes) * 100);
                  const dimmed = hoveredCat !== null && hoveredCat !== d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onMouseEnter={() => setHoveredCat(d.key)}
                      onMouseLeave={() => setHoveredCat(null)}
                      onClick={() => !demoMode && onOpenCategory?.(d.key)}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: d.color,
                        opacity: dimmed ? 0.3 : 1,
                      }}
                      title={`${d.name}: ${formatBytesBn(d.bytes)} (${formatNumberBn(d.count)} টি)`}
                      className="h-full rounded-md transition-all duration-300 cursor-pointer"
                    />
                  );
                })
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[10px] text-[var(--mj-text-muted)]">
                এখনও কোনো ফাইল সংরক্ষিত নেই
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
            {categoryData.map((d) => (
              <button
                key={d.key}
                type="button"
                onMouseEnter={() => setHoveredCat(d.key)}
                onMouseLeave={() => setHoveredCat(null)}
                onClick={() => !demoMode && onOpenCategory?.(d.key)}
                className={`flex items-center justify-between gap-2 px-2 py-1 -mx-2 rounded-md transition cursor-pointer ${
                  hoveredCat === d.key ? 'bg-[var(--mj-elevated)]' : 'hover:bg-[var(--mj-elevated)]/60'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} />
                  <span className="truncate">{d.name}</span>
                </span>
                <span className="text-[var(--mj-text-muted)] tabular-nums shrink-0">{formatBytesBn(d.bytes)}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="mj-card-lively rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">মোট সক্রিয় ফাইল</div>
          <div className="text-2xl font-semibold tabular-nums">
            <AnimatedCounter value={viewStats.totalFiles} format={formatNumberBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            ফেলে রাখা: {formatNumberBn(viewStats.trashedFiles)} টি
          </div>
        </div>
        <div className="mj-card-lively rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">ব্যবহৃত জায়গা</div>
          <div className="text-2xl font-semibold tabular-nums text-[var(--mj-primary)]">
            <AnimatedCounter value={viewStats.usedBytes} format={formatBytesBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            কোটার {formatPercentBn(viewStats.usagePercent)}
          </div>
        </div>
        <div className="mj-card-lively rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">খালি জায়গা</div>
          <div className="text-2xl font-semibold tabular-nums text-[var(--mj-secondary)]">
            <AnimatedCounter value={viewStats.availableBytes} format={formatBytesBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(viewStats.totalFolders)} টি খোপ
          </div>
        </div>
        <div className="mj-card-lively rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[var(--mj-text-muted)]">সম্ভাব্য সাশ্রয় (ডুপ্লিকেট)</div>
          <div className="text-2xl font-semibold tabular-nums text-[var(--mj-accent)]">
            <AnimatedCounter value={totalDupWasted} format={formatBytesBn} />
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {formatNumberBn(duplicateGroups.length)} টি গ্রুপ · {formatNumberBn(emptyFolders.length)} খালি খোপ
          </div>
        </div>
      </div>

      <StorageTreemap
        files={viewFiles}
        isDemo={demoMode}
        onSelectCategory={(cat) => {
          if (!demoMode) onOpenCategory?.(cat);
        }}
        onPreviewFile={(file) => {
          if (!demoMode) onPreviewFile(file);
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold">গত ১৪ দিনের আপলোড গতিবিধি</h2>
              <p className="text-xs text-[var(--mj-text-muted)]">প্রতিদিন কতগুলো ফাইল বা কী পরিমাণ ডেটা ভল্টে যুক্ত হয়েছে।</p>
            </div>
            <div className="inline-flex rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTimelineMetric('count')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                  timelineMetric === 'count' ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)] font-medium' : 'text-[var(--mj-text-muted)]'
                }`}
              >
                সংখ্যা
              </button>
              <button
                type="button"
                onClick={() => setTimelineMetric('kb')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                  timelineMetric === 'kb' ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)] font-medium' : 'text-[var(--mj-text-muted)]'
                }`}
              >
                আকার (KB)
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="mjUploadGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#91A8FF" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#91A8FF" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--mj-border)" opacity={0.4} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  formatter={(value) =>
                    timelineMetric === 'count'
                      ? [`${formatNumberBn(Number(value || 0))} টি`, 'ফাইল']
                      : [`${formatNumberBn(Number(value || 0))} KB`, 'মোট আকার']
                  }
                  contentStyle={{
                    backgroundColor: 'var(--mj-elevated)',
                    borderColor: 'var(--mj-border)',
                    borderRadius: '10px',
                    color: 'var(--mj-text)',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: 'var(--mj-text)' }}
                  labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                />
                <Area
                  type="monotone"
                  dataKey={timelineMetric}
                  stroke="#91A8FF"
                  strokeWidth={2.5}
                  fill="url(#mjUploadGrad)"
                  activeDot={{ r: 5, fill: '#62D6C5', stroke: 'var(--mj-bg)', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">শ্রেণিভিত্তিক অনুপাত</h2>
            <p className="text-xs text-[var(--mj-text-muted)]">মোট ব্যবহৃত জায়গার ভাগ।</p>
          </div>
          {pieData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-sm text-[var(--mj-text-muted)]">
              <Sparkles className="w-6 h-6 opacity-50" />
              <span>এখনও কোনো ফাইল সংরক্ষিত নেই।</span>
            </div>
          ) : (
            <div className="relative h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="bytes" nameKey="name" innerRadius={62} outerRadius={94} paddingAngle={2.5} cornerRadius={5}>
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [formatBytesBn(Number(value || 0)), 'আকার']}
                    contentStyle={{
                      backgroundColor: 'var(--mj-elevated)',
                      borderColor: 'var(--mj-border)',
                      borderRadius: '10px',
                      color: 'var(--mj-text)',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: 'var(--mj-text)' }}
                    labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-semibold tabular-nums leading-tight">{formatBytesBn(viewStats.usedBytes)}</span>
                <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">{formatNumberBn(viewStats.totalFiles)} টি ফাইল</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">ভল্ট ভারসাম্য রেডার (৬-অক্ষ)</h2>
              <p className="text-xs text-[var(--mj-text-muted)]">ফাইলের সংখ্যা বনাম দখলকৃত জায়গার তুলনামূলক চিত্র।</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#91A8FF]" /> আকার
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#62D6C5]" /> সংখ্যা
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
                <PolarGrid stroke="var(--mj-border)" opacity={0.65} />
                <PolarAngleAxis dataKey="label" tick={{ fill: 'var(--mj-text-muted)', fontSize: 11.5 }} />
                <Tooltip
                  formatter={(value, name) => [
                    `${formatNumberBn(Number(value || 0))}%`,
                    name === 'sizeScore' ? 'আকারের সূচক' : 'সংখ্যার সূচক',
                  ]}
                  contentStyle={{
                    backgroundColor: 'var(--mj-elevated)',
                    borderColor: 'var(--mj-border)',
                    borderRadius: '10px',
                    color: 'var(--mj-text)',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: 'var(--mj-text)' }}
                  labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                />
                <Radar name="sizeScore" dataKey="sizeScore" stroke="#91A8FF" strokeWidth={2} fill="#91A8FF" fillOpacity={0.28} />
                <Radar name="countScore" dataKey="countScore" stroke="#62D6C5" strokeWidth={2} fill="#62D6C5" fillOpacity={0.22} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">ফাইলের আকার অনুযায়ী বণ্টন</h2>
            <p className="text-xs text-[var(--mj-text-muted)]">ছোট বনাম বড় ফাইলের সংখ্যা তুলনা।</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sizeBuckets} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--mj-border)" opacity={0.35} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(145, 168, 255, 0.08)' }}
                  formatter={(value) => [`${formatNumberBn(Number(value || 0))} টি`, 'ফাইল সংখ্যা']}
                  contentStyle={{
                    backgroundColor: 'var(--mj-elevated)',
                    borderColor: 'var(--mj-border)',
                    borderRadius: '10px',
                    color: 'var(--mj-text)',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: 'var(--mj-text)' }}
                  labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                />
                <Bar dataKey="count" radius={[7, 7, 0, 0]} maxBarSize={52}>
                  {sizeBuckets.map((entry) => (
                    <Cell key={entry.label} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <ActivityHeatmap files={viewFiles} activities={viewActivities} days={91} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">শীর্ষ ফাইল ফরম্যাট</h2>
            <p className="text-xs text-[var(--mj-text-muted)]">কোন ধরনের ফাইল সবচেয়ে বেশি জায়গা নিচ্ছে।</p>
          </div>
          {extensionStats.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-sm text-[var(--mj-text-muted)]">
              ফরম্যাট বিশ্লেষণের জন্য ফাইল যোগ করুন।
            </div>
          ) : (
            <div className="space-y-3.5 pt-1">
              {extensionStats.map((ext) => {
                const widthPct = Math.max(4, (ext.bytes / maxExtBytes) * 100);
                const color = CATEGORY_ACCENTS[ext.category].hex;
                return (
                  <div key={ext.extension} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 font-medium">
                        <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                        <span className="font-mono">.{ext.extension.toLowerCase()}</span>
                        <span className="text-[var(--mj-text-muted)] font-normal tabular-nums">({formatNumberBn(ext.count)} টি)</span>
                      </span>
                      <span className="text-[var(--mj-text-muted)] tabular-nums">{formatBytesBn(ext.bytes)}</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${widthPct}%`, backgroundColor: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="text-sm font-semibold text-[var(--mj-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>স্মার্ট ব্যবস্থাপনা ও পরামর্শ</span>
            </div>
            <div className="space-y-2">
              {health.tips.map((tip) => (
                <div key={tip} className="text-xs text-[var(--mj-text-muted)] flex items-start gap-2 leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--mj-secondary)] mt-1.5 shrink-0" />
                  <span>{tip}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--mj-border)]/60 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--mj-text-muted)]">নিরাপদ অফলাইন ব্যাকআপ</span>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-xs font-medium hover:border-[var(--mj-primary)] transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
              <span>JSON ডাউনলোড</span>
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--mj-border)] flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold">ভল্ট অডিট ও পরিষ্কার</h2>
          <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] p-0.5 text-xs">
            {(
              [
                { id: 'largest', label: 'সবচেয়ে বড়', count: largestFiles.length },
                { id: 'untagged', label: 'ট্যাগহীন', count: untaggedFiles.length },
                { id: 'duplicates', label: 'ডুপ্লিকেট', count: duplicateGroups.length },
                { id: 'empty_folders', label: 'খালি খোপ', count: emptyFolders.length },
              ] as Array<{ id: AuditTab; label: string; count: number }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAuditTab(tab.id)}
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                  auditTab === tab.id ? 'bg-[var(--mj-elevated)] text-[var(--mj-primary)] font-medium' : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && <span className="tabular-nums opacity-75">({formatNumberBn(tab.count)})</span>}
              </button>
            ))}
          </div>
        </div>

        {auditTab === 'largest' &&
          (largestFiles.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--mj-text-muted)]">কোনো ফাইল পাওয়া যায়নি।</div>
          ) : (
            <div className="divide-y divide-[var(--mj-border)]/70">
              {largestFiles.map((file) => (
                <div key={file.id} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--mj-elevated)]/60 transition">
                  <button
                    type="button"
                    onClick={() => !demoMode && onPreviewFile(file)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{file.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)]">
                        {CATEGORY_LABELS_BN[file.category]} · {formatDateBn(file.createdAt)}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-medium tabular-nums">{formatBytesBn(file.size)}</span>
                    {!demoMode && onTrashFile && (
                      <button
                        type="button"
                        disabled={busyId === file.id}
                        onClick={() => void handleTrashFileClick(file)}
                        aria-label={`${file.name} ফেলে রাখুন`}
                        className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}

        {auditTab === 'untagged' &&
          (untaggedFiles.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--mj-text-muted)] flex flex-col items-center gap-2">
              <Tag className="w-5 h-5 text-[var(--mj-secondary)]" />
              <span>সব ফাইলেই ট্যাগ যুক্ত আছে!</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--mj-border)]/70">
              {untaggedFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => !demoMode && onPreviewFile(file)}
                  className="w-full flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--mj-elevated)]/60 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{file.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)]">{CATEGORY_LABELS_BN[file.category]} · প্রিভিউ খুলে ট্যাগ যোগ করুন</div>
                    </div>
                  </div>
                  <span className="text-sm font-medium tabular-nums shrink-0">{formatBytesBn(file.size)}</span>
                </button>
              ))}
            </div>
          ))}

        {auditTab === 'duplicates' &&
          (duplicateGroups.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--mj-text-muted)] flex flex-col items-center gap-2">
              <Copy className="w-5 h-5 text-[var(--mj-secondary)]" />
              <span>কোনো ডুপ্লিকেট ফাইল পাওয়া যায়নি। দারুণ পরিষ্কার!</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--mj-border)]/70">
              {duplicateGroups.map((group) => (
                <div key={group.key} className="p-4 sm:px-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold truncate">{group.label}</span>
                    <span className="text-[var(--mj-accent)] tabular-nums shrink-0">
                      {formatNumberBn(group.files.length)} টি কপি · সাশ্রয় {formatBytesBn(group.wastedBytes)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.files.map((file, idx) => (
                      <div key={file.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 px-3 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => !demoMode && onPreviewFile(file)}
                          className="min-w-0 flex-1 text-left cursor-pointer hover:text-[var(--mj-primary)] transition"
                        >
                          <div className="font-medium truncate">
                            {idx === 0 ? 'মূল: ' : 'কপি: '}
                            {file.name}
                          </div>
                          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                            {formatBytesBn(file.size)} · {formatDateBn(file.createdAt)}
                          </div>
                        </button>
                        {idx > 0 && !demoMode && onTrashFile && (
                          <button
                            type="button"
                            disabled={busyId === file.id}
                            onClick={() => void handleTrashFileClick(file)}
                            className="p-1.5 rounded-md text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/15 transition cursor-pointer shrink-0 disabled:opacity-50"
                            title="অতিরিক্ত কপিটি ফেলে রাখুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}

        {auditTab === 'empty_folders' &&
          (emptyFolders.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--mj-text-muted)] flex flex-col items-center gap-2">
              <FolderOpen className="w-5 h-5 text-[var(--mj-secondary)]" />
              <span>কোনো খালি খোপ নেই — সব খোপই ব্যবহৃত হচ্ছে।</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--mj-border)]/70">
              {emptyFolders.map((folder) => (
                <div key={folder.id} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--mj-elevated)]/60 transition">
                  <button
                    type="button"
                    onClick={() => !demoMode && onNavigate?.('files', folder.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <FolderGlyph color={folder.color} icon={folder.icon} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{folder.name}</div>
                      <div className="text-xs text-[var(--mj-text-muted)]">তৈরি: {formatDateBn(folder.createdAt)} · খালি খোপ</div>
                    </div>
                  </button>
                  {!demoMode && onTrashFolder && (
                    <button
                      type="button"
                      disabled={busyId === folder.id}
                      onClick={() => void handleTrashFolderClick(folder)}
                      aria-label={`${folder.name} ফেলে রাখুন`}
                      className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
};

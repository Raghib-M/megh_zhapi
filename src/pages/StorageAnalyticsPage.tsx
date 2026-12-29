import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import type {
  ActivityLog,
  FileCategory,
  FileItem,
  Folder,
  NavSection,
  QuickNote,
  StorageStats,
} from '../types/cloud';
import { CATEGORY_ACCENTS, FileTypeIcon } from '../components/FileTypeIcon';
import { FolderGlyph } from '../components/FolderGlyph';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { AnimatedText } from '../components/AnimatedText';
import { StorageTreemap } from '../components/StorageTreemap';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { VaultAuraVisualizer } from '../components/VaultAuraVisualizer';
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
import { computeStorageForecast } from '../utils/spatialHelpers';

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

type StudioTab = 'overview' | 'deep' | 'audit';
type AuditTab = 'largest' | 'untagged' | 'duplicates' | 'empty_folders';

function getHealthColor(score: number): string {
  if (score >= 85) return '#7EF0D4';
  if (score >= 65) return '#8EA2FF';
  if (score >= 45) return '#F2C66D';
  return '#FB7185';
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
  const [studioTab, setStudioTab] = useState<StudioTab>('overview');
  const [auditTab, setAuditTab] = useState<AuditTab>('largest');
  const [timelineRange, setTimelineRange] = useState<14 | 30>(14);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const demoData = useMemo(
    () => (demoMode ? buildDemoPreviewData() : null),
    [demoMode]
  );

  const viewFiles = demoData ? demoData.files : files;
  const viewFolders = demoData ? demoData.folders : folders;
  const viewActivities = demoData ? demoData.activities : activities;
  const viewStats = demoData ? demoData.stats : stats;

  const activeFiles = useMemo(() => viewFiles.filter((f) => !f.trashed), [viewFiles]);
  const largestFiles = useMemo(
    () => [...activeFiles].sort((a, b) => b.size - a.size).slice(0, 8),
    [activeFiles]
  );
  const untaggedFiles = useMemo(
    () =>
      activeFiles
        .filter((f) => !f.tags || f.tags.length === 0)
        .sort((a, b) => b.size - a.size)
        .slice(0, 12),
    [activeFiles]
  );
  const duplicateGroups = useMemo(() => findDuplicateGroups(viewFiles), [viewFiles]);
  const emptyFolders = useMemo(() => findEmptyFolders(viewFolders, viewFiles), [viewFolders, viewFiles]);
  const sizeBuckets = useMemo(() => computeSizeBuckets(viewFiles), [viewFiles]);
  const timelineData = useMemo(
    () => computeUploadTimeline(viewFiles, timelineRange),
    [viewFiles, timelineRange]
  );
  const extensions = useMemo(() => computeExtensionBreakdown(viewFiles, 7), [viewFiles]);
  const health = useMemo(
    () => computeVaultHealthScore(viewFiles, viewFolders, viewStats),
    [viewFiles, viewFolders, viewStats]
  );
  const radarData = useMemo(() => buildCategoryRadarData(viewStats), [viewStats]);
  const forecast = useMemo(
    () => computeStorageForecast(viewFiles, viewStats.usedBytes, viewStats.quotaBytes),
    [viewFiles, viewStats.usedBytes, viewStats.quotaBytes]
  );

  const auraSegments = useMemo(
    () =>
      CATEGORIES.map((category) => ({
        category,
        label: CATEGORY_LABELS_BN[category],
        bytes: viewStats.byCategory[category]?.bytes || 0,
        count: viewStats.byCategory[category]?.count || 0,
        color: CATEGORY_ACCENTS[category].hex,
      })),
    [viewStats.byCategory]
  );

  const healthColor = getHealthColor(health.score);

  const handleExportJson = () => {
    const payload = buildJsonBackupPayload({
      files,
      folders,
      notes,
      stats,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBrowserDownload(
      JSON.stringify(payload, null, 2),
      `meghjhanpi-backup-${stamp}.json`,
      'application/json;charset=utf-8'
    );
    setExportNotice(`JSON ব্যাকআপ (${formatNumberBn(files.length)} টি আসল ফাইল) ডাউনলোড হয়েছে।`);
    window.setTimeout(() => setExportNotice(null), 4500);
  };

  const handleExportCsv = () => {
    const csv = buildCsvInventory(files, folders);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBrowserDownload(
      csv,
      `meghjhanpi-files-${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
    setExportNotice(`CSV তালিকা (${formatNumberBn(files.length)} টি আসল ফাইল) ডাউনলোড হয়েছে।`);
    window.setTimeout(() => setExportNotice(null), 4500);
  };

  const handleTrashFileAction = async (file: FileItem) => {
    if (!onTrashFile || demoMode) return;
    setBusyId(file.id);
    try {
      await onTrashFile(file);
    } finally {
      setBusyId(null);
    }
  };

  const handleTrashFolderAction = async (folder: Folder) => {
    if (!onTrashFolder || demoMode) return;
    setBusyId(folder.id);
    try {
      await onTrashFolder(folder);
    } finally {
      setBusyId(null);
    }
  };

  const maxExtBytes = Math.max(1, extensions[0]?.bytes || 1);

  return (
    <div className="space-y-8">
      {/* Header row with calm segmented tab control */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">
            <AnimatedText mode="shimmer" text="জায়গার হিসাব" />
          </h1>
          <p className="text-xs sm:text-sm text-[var(--mj-text-muted)]">
            {demoMode
              ? 'ডেমো প্রিভিউ চালু — আসল ভল্টের তথ্য অপরিবর্তিত আছে'
              : `${formatNumberBn(activeFiles.length)} টি ফাইল · ${formatBytesBn(viewStats.usedBytes)} ব্যবহৃত · ${formatBytesBn(viewStats.availableBytes)} ফাঁকা`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 3-Tab Studio Switcher */}
          <div
            role="tablist"
            aria-label="বিশ্লেষণ বিভাগ"
            className="inline-flex rounded-xl border border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/80 p-1 text-xs"
          >
            {(
              [
                { id: 'overview', label: 'দৃশ্যমানতা' },
                { id: 'deep', label: 'গভীর বিশ্লেষণ' },
                { id: 'audit', label: 'অডিট ও ব্যাকআপ' },
              ] as const
            ).map((tab) => {
              const active = studioTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setStudioTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                      : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDemoMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs transition cursor-pointer whitespace-nowrap ${
              demoMode
                ? 'border-[var(--mj-accent)]/60 bg-[var(--mj-accent)]/14 text-[var(--mj-accent)] font-medium'
                : 'border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/70 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>{demoMode ? 'আসল ডেটায় ফিরুন' : 'নমুনা প্রিভিউ'}</span>
          </button>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('storage-pools')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/70 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-secondary)] hover:border-[var(--mj-secondary)]/45 transition cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">স্টোরেজ পুল</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Demo Notice */}
      {demoMode && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[var(--mj-accent)]/40 bg-[var(--mj-accent)]/8 px-4 py-3 text-xs"
        >
          <span className="inline-flex items-center gap-2 text-[var(--mj-accent)] font-medium">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>ডেমো প্রিভিউ — আসল ফাইল নয়। সব চার্ট ও হিটম্যাপ নমুনা হিসেবে দেখাচ্ছে।</span>
          </span>
          <button
            type="button"
            onClick={() => setDemoMode(false)}
            className="text-left sm:text-right text-[var(--mj-text)] underline hover:text-[var(--mj-accent)] cursor-pointer shrink-0"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {exportNotice && (
        <div className="rounded-xl border border-[var(--mj-secondary)]/45 bg-[var(--mj-secondary)]/10 px-4 py-2.5 text-xs text-[var(--mj-secondary)]">
          {exportNotice}
        </div>
      )}

      {/* TAB 1: দৃশ্যমানতা (Aura Spotlight + Treemap + Upload Stream) */}
      {studioTab === 'overview' && (
        <div className="space-y-8 mj-page-enter">
          <section className="rounded-3xl border border-[var(--mj-border)]/75 bg-[var(--mj-surface)]/80 p-6 sm:p-8 lg:p-10">
            <VaultAuraVisualizer
              segments={auraSegments}
              usedBytes={viewStats.usedBytes}
              quotaBytes={viewStats.quotaBytes}
              healthScore={health.score}
              fileCount={activeFiles.length}
              mode="studio"
              onSelectCategory={demoMode ? undefined : onOpenCategory}
            />
          </section>

          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--mj-border)]/65 divide-y lg:divide-y-0 lg:divide-x divide-[var(--mj-border)]/55">
            <div className="py-5 px-4 sm:px-6 space-y-1">
              <div className="text-xs text-[var(--mj-text-muted)]">মোট ব্যবহৃত</div>
              <div className="text-2xl font-semibold tabular-nums">
                {formatBytesBn(viewStats.usedBytes)}
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                {formatPercentBn(viewStats.usagePercent)} পূর্ণ
              </div>
            </div>
            <div className="py-5 px-4 sm:px-6 space-y-1">
              <div className="text-xs text-[var(--mj-text-muted)]">মোট ফাঁকা</div>
              <div className="text-2xl font-semibold tabular-nums text-[var(--mj-secondary)]">
                {formatBytesBn(viewStats.availableBytes)}
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                কোটা {formatBytesBn(viewStats.quotaBytes)}
              </div>
            </div>
            <div className="py-5 px-4 sm:px-6 space-y-1">
              <div className="text-xs text-[var(--mj-text-muted)]">ভল্ট স্বাস্থ্য</div>
              <div
                className="text-2xl font-semibold tabular-nums"
                style={{ color: healthColor }}
              >
                <AnimatedCounter value={health.score} format={formatNumberBn} />
                <span className="text-sm font-normal text-[var(--mj-text-muted)]">/১০০</span>
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)]">{health.gradeBn}</div>
            </div>
            <div className="py-5 px-4 sm:px-6 space-y-1">
              <div className="text-xs text-[var(--mj-text-muted)]">পরিচ্ছন্নতার সুযোগ</div>
              <div className="text-2xl font-semibold tabular-nums text-[var(--mj-accent)]">
                <AnimatedCounter value={duplicateGroups.length + emptyFolders.length} format={formatNumberBn} />
              </div>
              <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                {formatNumberBn(duplicateGroups.length)} ডুপ্লিকেট · {formatNumberBn(emptyFolders.length)} খালি খোপ
              </div>
            </div>
          </div>

          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6">
            <StorageTreemap
              files={viewFiles}
              onSelectCategory={demoMode ? undefined : onOpenCategory}
              onPreviewFile={demoMode ? undefined : onPreviewFile}
              isDemo={demoMode}
            />
          </section>

          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">আপলোডের প্রবাহ</h2>
                <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                  গত {formatNumberBn(timelineRange)} দিনে দৈনিক আপলোড ছন্দ
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--mj-border)]/80 bg-[var(--mj-bg)]/70 p-0.5 text-xs">
                {([14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setTimelineRange(days)}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                      timelineRange === days
                        ? 'bg-[var(--mj-elevated)] text-[var(--mj-text)] font-medium'
                        : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    {formatNumberBn(days)} দিন
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mjStudioStream" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7EF0D4" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#7EF0D4" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--mj-border)" opacity={0.35} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ stroke: '#4FD1B8', strokeWidth: 1, strokeDasharray: '4 4' }}
                    contentStyle={{
                      backgroundColor: 'var(--mj-elevated)',
                      border: '1px solid var(--mj-border)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--mj-text)',
                    }}
                    itemStyle={{ color: 'var(--mj-text)' }}
                    labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                    formatter={(val) => [`${formatNumberBn(Number(val) || 0)} টি আপলোড`, 'পরিমাণ']}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#7EF0D4"
                    strokeWidth={2.2}
                    fill="url(#mjStudioStream)"
                    activeDot={{ r: 5, fill: '#7EF0D4', stroke: 'var(--mj-bg)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: গভীর বিশ্লেষণ (Radar + Size Buckets + 91-day Heatmap + Extensions) */}
      {studioTab === 'deep' && (
        <div className="space-y-8 mj-page-enter">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-6 rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">ক্যাটাগরি ভারসাম্য রাডার</h2>
                <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                  কোন ধরনের ফাইলে ভল্ট সবচেয়ে বেশি সমৃদ্ধ
                </p>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
                    <PolarGrid stroke="var(--mj-border)" opacity={0.55} />
                    <PolarAngleAxis
                      dataKey="label"
                      tick={{ fill: 'var(--mj-text-muted)', fontSize: 11.5 }}
                    />
                    <Radar
                      name="আকারের অনুপাত"
                      dataKey="sizeScore"
                      stroke="#7FA5F8"
                      strokeWidth={2}
                      fill="#7FA5F8"
                      fillOpacity={0.28}
                    />
                    <Radar
                      name="ফাইলের সংখ্যা"
                      dataKey="countScore"
                      stroke="#4FD1B8"
                      strokeWidth={1.8}
                      fill="#4FD1B8"
                      fillOpacity={0.18}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--mj-elevated)',
                        border: '1px solid var(--mj-border)',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: 'var(--mj-text)',
                      }}
                      itemStyle={{ color: 'var(--mj-text)' }}
                      labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                      formatter={(val, name) => [`${formatNumberBn(Number(val) || 0)}/১০০`, String(name)]}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-6 rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">ফাইল সাইজ বিভাজন</h2>
                <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                  ছোট, মাঝারি ও বড় ফাইলের ঘনত্ব
                </p>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sizeBuckets} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--mj-border)" opacity={0.35} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(127, 165, 248, 0.08)' }}
                      contentStyle={{
                        backgroundColor: 'var(--mj-elevated)',
                        border: '1px solid var(--mj-border)',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: 'var(--mj-text)',
                      }}
                      itemStyle={{ color: 'var(--mj-text)' }}
                      labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                      formatter={(val) => [`${formatNumberBn(Number(val) || 0)} টি ফাইল`, 'সংখ্যা']}
                    />
                    <Bar dataKey="count" radius={[8, 8, 2, 2]} maxBarSize={44}>
                      {sizeBuckets.map((entry) => (
                        <Cell key={entry.label} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">স্টোরেজ বৃদ্ধির প্রবণতা ও পূর্বাভাস</h2>
                <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                  গত ৪ সপ্তাহের প্রকৃত আপলোড গতির ভিত্তিতে আগামী ৩ সপ্তাহের সম্ভাব্য ব্যবহার (MB)
                </p>
              </div>
              <div className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                গড় গতি{' '}
                <strong className="text-[var(--mj-secondary)] font-medium">
                  {formatNumberBn(forecast.weeklyAvgMb)} MB/সপ্তাহ
                </strong>
                {forecast.daysToFull !== null && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>আনুমানিক {formatNumberBn(forecast.daysToFull)} দিনে পূর্ণ</span>
                  </>
                )}
              </div>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast.points} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mjForecastFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7FA5F8" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="#7FA5F8" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--mj-border)" opacity={0.35} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'var(--mj-text-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--mj-elevated)',
                      border: '1px solid var(--mj-border)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--mj-text)',
                    }}
                    itemStyle={{ color: 'var(--mj-text)' }}
                    labelStyle={{ color: 'var(--mj-text-muted)', marginBottom: '2px' }}
                    formatter={(val, name) => [
                      `${formatNumberBn(Number(val) || 0)} MB`,
                      name === 'actualMb' ? 'প্রকৃত ব্যবহার' : 'সম্ভাব্য পূর্বাভাস',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="actualMb"
                    stroke="#7FA5F8"
                    strokeWidth={2.2}
                    fill="url(#mjForecastFill)"
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="projectedMb"
                    stroke="#4FD1B8"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ r: 3.5, fill: '#4FD1B8' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6">
            <ActivityHeatmap files={viewFiles} activities={viewActivities} days={91} />
          </section>

          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">শীর্ষ ফাইল এক্সটেনশন</h2>
              <span className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                মোট {formatNumberBn(extensions.length)} টি ধরন
              </span>
            </div>

            {extensions.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-4">কোনো ফাইল নেই।</p>
            ) : (
              <div className="space-y-3">
                {extensions.map((ext) => {
                  const pct = Math.max(4, Math.round((ext.bytes / maxExtBytes) * 100));
                  return (
                    <div key={ext.extension} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold uppercase tracking-wide">
                          .{ext.extension}
                        </span>
                        <span className="text-[var(--mj-text-muted)] tabular-nums">
                          {formatNumberBn(ext.count)} টি · {formatBytesBn(ext.bytes)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#8EA2FF] to-[#7EF0D4] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: অডিট ও ব্যাকআপ (Backups + Health Insights + 4-tab Cleanup Console) */}
      {studioTab === 'audit' && (
        <div className="space-y-8 mj-page-enter">
          {/* Clean offline backup bar */}
          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Download className="w-4 h-4 text-[var(--mj-secondary)]" />
                <span>অফলাইন মেটাডেটা ব্যাকআপ</span>
              </h2>
              <p className="text-xs text-[var(--mj-text-muted)]">
                সর্বদা আপনার আসল ভল্ট ({formatNumberBn(files.length)} টি ফাইল) থেকে নিরাপদ কপি তৈরি হয় — কোনো পাসওয়ার্ড বা কী থাকে না।
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--mj-primary)]/40 bg-[var(--mj-primary)]/12 text-[var(--mj-primary)] text-xs font-medium hover:bg-[var(--mj-primary)]/20 transition cursor-pointer whitespace-nowrap"
              >
                <FileJson className="w-4 h-4" />
                <span>JSON ব্যাকআপ</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--mj-secondary)]/40 bg-[var(--mj-secondary)]/12 text-[var(--mj-secondary)] text-xs font-medium hover:bg-[var(--mj-secondary)]/20 transition cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>CSV তালিকা</span>
              </button>
            </div>
          </section>

          {/* Vault Health Insights */}
          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" style={{ color: healthColor }} />
                <h2 className="text-sm font-semibold">ভল্ট স্বাস্থ্য পরামর্শ</h2>
              </div>
              <span className="text-xs font-semibold tabular-nums" style={{ color: healthColor }}>
                স্কোর {formatNumberBn(health.score)}/১০০ · {health.gradeBn}
              </span>
            </div>
            <div className="divide-y divide-[var(--mj-border)]/45">
              {health.tips.map((tip, idx) => (
                <div key={idx} className="py-2.5 text-xs sm:text-sm text-[var(--mj-text-muted)] leading-relaxed">
                  {tip}
                </div>
              ))}
            </div>
          </section>

          {/* 4-Tab Cleanup Audit Console */}
          <section className="rounded-3xl border border-[var(--mj-border)]/70 bg-[var(--mj-surface)]/75 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">স্মার্ট অডিট ও পরিচ্ছন্নতা</h2>
              <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl border border-[var(--mj-border)]/80 bg-[var(--mj-bg)]/65 p-1 text-xs">
                {(
                  [
                    { id: 'largest', label: `বড় ফাইল (${formatNumberBn(largestFiles.length)})` },
                    { id: 'untagged', label: `ট্যাগহীন (${formatNumberBn(untaggedFiles.length)})` },
                    { id: 'duplicates', label: `ডুপ্লিকেট (${formatNumberBn(duplicateGroups.length)})` },
                    { id: 'empty_folders', label: `খালি খোপ (${formatNumberBn(emptyFolders.length)})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAuditTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                      auditTab === t.id
                        ? 'bg-[var(--mj-elevated)] text-[var(--mj-text)] font-medium'
                        : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {auditTab === 'largest' && (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {largestFiles.length === 0 ? (
                  <p className="text-xs text-[var(--mj-text-muted)] py-6 text-center">কোনো ফাইল নেই।</p>
                ) : (
                  largestFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-3 py-3 px-2 rounded-xl hover:bg-[var(--mj-bg)]/50 transition"
                    >
                      <FileTypeIcon category={file.category} extension={file.extension} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{file.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {formatBytesBn(file.size)} · {formatDateBn(file.updatedAt)}
                        </div>
                      </div>
                      {!demoMode && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] hover:bg-[var(--mj-elevated)] cursor-pointer"
                            aria-label="প্রিভিউ"
                          >
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          {onTrashFile && (
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => void handleTrashFileAction(file)}
                              className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 cursor-pointer disabled:opacity-50"
                              aria-label="ফেলে রাখুন"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {auditTab === 'untagged' && (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {untaggedFiles.length === 0 ? (
                  <p className="text-xs text-[var(--mj-secondary)] py-6 text-center">
                    সব ফাইলে ট্যাগ যোগ করা আছে!
                  </p>
                ) : (
                  untaggedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-3 py-3 px-2 rounded-xl hover:bg-[var(--mj-bg)]/50 transition"
                    >
                      <Tag className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{file.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                          {CATEGORY_LABELS_BN[file.category]} · {formatBytesBn(file.size)}
                        </div>
                      </div>
                      {!demoMode && (
                        <button
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="text-xs text-[var(--mj-primary)] hover:underline cursor-pointer shrink-0"
                        >
                          ট্যাগ যোগ করুন
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {auditTab === 'duplicates' && (
              <div className="space-y-3">
                {duplicateGroups.length === 0 ? (
                  <p className="text-xs text-[var(--mj-secondary)] py-6 text-center">
                    কোনো সম্ভাব্য ডুপ্লিকেট ফাইল পাওয়া যায়নি।
                  </p>
                ) : (
                  duplicateGroups.map((group) => (
                    <div
                      key={group.key}
                      className="rounded-2xl border border-[var(--mj-border)]/65 bg-[var(--mj-bg)]/45 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Copy className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
                          <span>{group.files[0]?.name}</span>
                        </span>
                        <span className="text-[var(--mj-accent)] tabular-nums">
                          বাঁচতে পারে {formatBytesBn(group.wastedBytes)}
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--mj-border)]/40">
                        {group.files.map((file) => (
                          <div key={file.id} className="flex items-center justify-between py-1.5 text-xs">
                            <span className="text-[var(--mj-text-muted)] tabular-nums truncate">
                              {formatBytesBn(file.size)} · {formatDateBn(file.updatedAt)}
                            </span>
                            {!demoMode && onTrashFile && (
                              <button
                                type="button"
                                disabled={busyId === file.id}
                                onClick={() => void handleTrashFileAction(file)}
                                className="text-[var(--mj-danger)] hover:underline cursor-pointer disabled:opacity-50"
                              >
                                সরান
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {auditTab === 'empty_folders' && (
              <div className="divide-y divide-[var(--mj-border)]/45">
                {emptyFolders.length === 0 ? (
                  <p className="text-xs text-[var(--mj-secondary)] py-6 text-center">
                    কোনো খালি খোপ নেই।
                  </p>
                ) : (
                  emptyFolders.map((folder) => (
                    <div
                      key={folder.id}
                      className="flex items-center gap-3 py-3 px-2 rounded-xl hover:bg-[var(--mj-bg)]/50 transition"
                    >
                      <FolderGlyph icon={folder.icon} color={folder.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{folder.name}</div>
                        <div className="text-xs text-[var(--mj-text-muted)]">কোনো ফাইল নেই</div>
                      </div>
                      {!demoMode && (
                        <div className="flex items-center gap-2 shrink-0">
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('files', folder.id)}
                              className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-primary)] cursor-pointer"
                              aria-label="খোপ খুলুন"
                            >
                              <FolderOpen className="w-4 h-4" />
                            </button>
                          )}
                          {onTrashFolder && (
                            <button
                              type="button"
                              disabled={busyId === folder.id}
                              onClick={() => void handleTrashFolderAction(folder)}
                              className="p-2 rounded-lg text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] cursor-pointer disabled:opacity-50"
                              aria-label="খোপ সরান"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

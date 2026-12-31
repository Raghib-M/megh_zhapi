import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Droplets, Moon, Sun, Table2, Grid3x3, Tv, X } from 'lucide-react';
import {
  buildSampleKanthaFiles,
  getDensityLabelBn,
  getMotifForCategory,
  getStitchDensityTier,
  groupFilesByMonthRows,
  KANTHA_MOTIF_ORDER,
  KANTHA_MOTIFS,
  type KanthaMotifKind,
  type KanthaSampleFile,
  type KanthaStitchNode,
} from '../utils/kanthaLayout';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';
import { describeAlpanaBn, generateFolderAlpana } from '../utils/alpanaGenerator';
import { getCulturalDayLook } from '../utils/livingCalendar';
import { AlpanaCover } from '../components/AlpanaCover';
import { JamdaniHomeSky } from '../components/prototype/JamdaniHomeSky';
import {
  exportKanthaToPng,
  KanthaMotifSvg,
  KanthaPlatePreview,
} from '../components/prototype/KanthaMotifSvg';

const LivingPlacesPreview = React.lazy(() =>
  import('./LivingPlacesPreview').then((m) => ({ default: m.LivingPlacesPreview }))
);
const Step6Preview = React.lazy(() =>
  import('./Step6Preview').then((m) => ({ default: m.Step6Preview }))
);
const Step7Preview = React.lazy(() =>
  import('./Step7Preview').then((m) => ({ default: m.Step7Preview }))
);
const Step8Preview = React.lazy(() =>
  import('./Step8Preview').then((m) => ({ default: m.Step8Preview }))
);

interface MidnightJamdaniPrototypeProps {
  onExit: () => void;
  initialTab?: 'sky' | 'kantha' | 'places' | 'step6' | 'step7' | 'step8';
}

const DEMO_NEW_STITCHES: KanthaSampleFile[] = [
  {
    id: 'demo-drop-1',
    name: 'সদ্য-বৃষ্টিভেজা-শিউলি.jpg',
    category: 'image',
    folderName: 'আজকের আকাশ',
    sizeBytes: 24_200_000,
    dateIso: '2026-12-30',
    capturedLabelBn: 'এইমাত্র বোনা হয়েছে',
    noteBn: 'বৃষ্টির ফোঁটা হয়ে নেমে এসে কাঁথার নতুন ফুলের ফোঁড় হিসেবে যুক্ত হলো।',
    starred: true,
    plateTone: 'shiuli',
  },
  {
    id: 'demo-drop-2',
    name: 'মাঝরাতের-বাঁশির-সুর.m4a',
    category: 'audio',
    folderName: 'শব্দের খাতা',
    sizeBytes: 8_700_000,
    dateIso: '2026-12-30',
    capturedLabelBn: 'এইমাত্র বোনা হয়েছে',
    noteBn: 'নতুন অডিও স্মৃতি ঢেউয়ের ফোঁড় হয়ে ডিসেম্বর সারিতে বসল।',
    plateTone: 'indigo',
  },
  {
    id: 'demo-drop-3',
    name: 'নববর্ষের-চিঠি-২০২৭.pdf',
    category: 'document',
    folderName: 'ব্যক্তিগত নথি',
    sizeBytes: 3_400_000,
    dateIso: '2026-12-29',
    capturedLabelBn: 'এইমাত্র বোনা হয়েছে',
    noteBn: 'নতুন চিঠিটি কলকার ফোঁড় হিসেবে কাঁথার কিনারায় যুক্ত হলো।',
    plateTone: 'brass',
  },
];

export const MidnightJamdaniPrototype: React.FC<MidnightJamdaniPrototypeProps> = ({
  onExit,
  initialTab = 'sky',
}) => {
  const [activeTab, setActiveTab] = useState<'sky' | 'kantha' | 'places' | 'step6' | 'step7' | 'step8'>(initialTab);
  const [dayMode, setDayMode] = useState(false);
  const [calmMode, setCalmMode] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [tvMode, setTvMode] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-tv-mode') === 'on'
  );
  const [files, setFiles] = useState<KanthaSampleFile[]>(() => buildSampleKanthaFiles());
  const [motifFilter, setMotifFilter] = useState<'all' | KanthaMotifKind>('all');
  const [displayMode, setDisplayMode] = useState<'quilt' | 'table'>('quilt');
  const [selectedNode, setSelectedNode] = useState<KanthaStitchNode | null>(null);
  const [dropAnimating, setDropAnimating] = useState(false);
  const [newStitchId, setNewStitchId] = useState<string | null>(null);
  const [demoCursor, setDemoCursor] = useState(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const monthRows = useMemo(() => groupFilesByMonthRows(files), [files]);
  const culturalDay = useMemo(() => getCulturalDayLook(new Date()), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-tv-mode', tvMode ? 'on' : 'off');
  }, [tvMode]);

  useEffect(() => {
    if (!selectedNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedNode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNode]);

  const filteredRows = useMemo(() => {
    if (motifFilter === 'all') return monthRows;
    return monthRows
      .map((row) => ({
        ...row,
        nodes: row.nodes.filter((n) => n.motif === motifFilter),
      }))
      .filter((row) => row.nodes.length > 0);
  }, [monthRows, motifFilter]);

  const totalFiles = files.length;
  const totalBytes = useMemo(() => files.reduce((s, f) => s + f.sizeBytes, 0), [files]);

  const sampleAlpanaFolders = useMemo(() => {
    const groups = new Map<string, KanthaSampleFile[]>();
    for (const file of files) {
      const list = groups.get(file.folderName);
      if (list) list.push(file);
      else groups.set(file.folderName, [file]);
    }
    const items = Array.from(groups.entries())
      .slice(0, 4)
      .map(([name, list]) => ({
        name,
        count: list.length,
        spec: generateFolderAlpana(
          `proto-${name}`,
          list.map((f) => ({ category: f.category, size: f.sizeBytes, createdAt: f.dateIso }))
        ),
      }));
    return items;
  }, [files]);

  const bg = dayMode ? '#F6F1E7' : '#0B1026';
  const surface = dayMode ? '#EFE8D9' : '#10233A';
  const textMain = dayMode ? '#141B2D' : '#F6F1E7';
  const textMuted = dayMode ? '#4F586C' : 'rgba(246, 241, 231, 0.72)';
  const brass = dayMode ? '#8D6720' : '#C9A45C';
  const hairline = dayMode ? 'rgba(141, 103, 32, 0.28)' : 'rgba(201, 164, 92, 0.26)';

  const handleSimulateUploadStitch = () => {
    if (dropAnimating) return;
    setDropAnimating(true);
    const template = DEMO_NEW_STITCHES[demoCursor % DEMO_NEW_STITCHES.length];
    const nextFile: KanthaSampleFile = {
      ...template,
      id: `${template.id}-${demoCursor}`,
    };
    setDemoCursor((c) => c + 1);

    const delayMs = calmMode ? 120 : 620;
    window.setTimeout(() => {
      setFiles((prev) => [nextFile, ...prev]);
      setNewStitchId(nextFile.id);
      setDropAnimating(false);
      window.setTimeout(() => setNewStitchId(null), 1600);
    }, delayMs);
  };

  const handleExport = (mode: 'poster' | 'wallpaper') => {
    exportKanthaToPng(filteredRows.length > 0 ? filteredRows : monthRows, mode, dayMode);
    setExportNotice(
      mode === 'poster'
        ? 'পোস্টার (১২০০×১৬০০) ডাউনলোড শুরু হয়েছে।'
        : 'ওয়ালপেপার (১৯২০×১০৮০) ডাউনলোড শুরু হয়েছে।'
    );
    window.setTimeout(() => setExportNotice(null), 3200);
  };

  return (
    <div
      className={`min-h-screen relative transition-colors duration-500 ${
        dayMode ? 'mj-cotton-grain-day' : 'mj-cotton-grain-night'
      }`}
      style={{ backgroundColor: bg, color: textMain }}
    >
      {/* Clean 3-Zone Prototype Header */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          borderColor: hairline,
          backgroundColor: dayMode ? 'rgba(246, 241, 231, 0.88)' : 'rgba(11, 16, 38, 0.86)',
        }}
      >
        <div className="mj-tv-main max-w-[1220px] xl:max-w-[1440px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-7 2xl:px-12 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('sky')}
            className="mj-font-display text-lg sm:text-2xl whitespace-nowrap shrink-0 cursor-pointer"
            style={{ color: textMain }}
          >
            মেঘঝাঁপি
          </button>

          {/* Zone 2: Clean single-line prototype tabs */}
          <nav
            className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm min-w-0 overflow-x-auto no-scrollbar"
            aria-label="প্রোটোটাইপ স্থানসমূহ"
          >
            <button
              type="button"
              onClick={() => setActiveTab('sky')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'sky' ? textMain : textMuted }}
            >
              আকাশ
              {activeTab === 'sky' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('kantha')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'kantha' ? textMain : textMuted }}
            >
              <span className="sm:hidden">কাঁথা</span>
              <span className="hidden sm:inline">নকশি কাঁথা</span>
              {activeTab === 'kantha' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('places')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'places' ? textMain : textMuted }}
            >
              <span className="sm:hidden">স্থান</span>
              <span className="hidden sm:inline">তিনটি স্থান</span>
              {activeTab === 'places' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('step6')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'step6' ? textMain : textMuted }}
            >
              <span className="sm:hidden">তারা</span>
              <span className="hidden sm:inline">তারামণ্ডল</span>
              {activeTab === 'step6' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('step7')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'step7' ? textMain : textMuted }}
            >
              খোঁজ
              {activeTab === 'step7' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('step8')}
              className="relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
              style={{ color: activeTab === 'step8' ? textMain : textMuted }}
            >
              <span className="sm:hidden">ঘর</span>
              <span className="hidden sm:inline">ঘর ও সিন্দুক</span>
              {activeTab === 'step8' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[1px] h-[2px]"
                  style={{ backgroundColor: brass }}
                />
              )}
            </button>
          </nav>

          {/* Zone 3: Primary exit control + quiet icon toggles */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTvMode((v) => !v)}
              aria-pressed={tvMode}
              className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center border cursor-pointer transition-colors"
              style={{
                borderColor: tvMode ? brass : hairline,
                backgroundColor: tvMode ? 'rgba(201,164,92,0.16)' : 'transparent',
                color: tvMode ? textMain : brass,
              }}
              aria-label={tvMode ? 'টিভি মোড বন্ধ করুন' : 'টিভি মোড চালু করুন'}
              title={tvMode ? 'টিভি মোড: চালু' : 'টিভি মোড (বড় পর্দা)'}
            >
              <Tv className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setDayMode((v) => !v)}
              className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center border cursor-pointer transition-colors"
              style={{ borderColor: hairline, color: brass }}
              aria-label={dayMode ? 'রাতের জামদানি রঙে ফিরুন' : 'দিনের কাগজের রঙে দেখুন'}
              title={dayMode ? 'নীল রাত' : 'শিউলি সাদা'}
            >
              {dayMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onExit}
              className="min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-4 text-xs sm:text-sm border cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              style={{ borderColor: hairline, color: textMain }}
              aria-label="মূল ঝাঁপিতে ফিরুন"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">মূল ঝাঁপি</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mj-tv-main max-w-[1220px] xl:max-w-[1440px] 2xl:max-w-[1760px] mx-auto px-4 sm:px-7 2xl:px-12 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {/* Quiet prototype notice strip (unboxed typographic line — no pills!) */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b text-xs"
          style={{ borderColor: hairline, color: textMuted }}
        >
          <p className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: culturalDay.accentHex }}
            />
            <span>
              {culturalDay.titleBn} · {culturalDay.whisperBn}
            </span>
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setCalmMode((v) => !v)}
              className="underline-offset-4 hover:underline cursor-pointer whitespace-nowrap"
              style={{ color: calmMode ? '#F0803C' : brass }}
            >
              {calmMode ? 'শান্ত মোড: চালু' : 'শান্ত মোড: বন্ধ'}
            </button>
            <span className="tabular-nums hidden sm:inline">
              {formatNumberBn(totalFiles)} টি ফাইল · {formatBytesBn(totalBytes)}
            </span>
          </div>
        </div>

        {/* View 1: Midnight Jamdani Home Sky (আকাশ) */}
        {activeTab === 'sky' && (
          <JamdaniHomeSky
            dayMode={dayMode}
            calmMode={calmMode}
            onJumpToKantha={() => setActiveTab('kantha')}
          />
        )}

        {/* View 2: Live নকশি কাঁথা Signature Quilt */}
        {activeTab === 'kantha' && (
          <div className="space-y-8">
            {/* Exhibition Heading & Primary Actions */}
            <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs" style={{ color: brass }}>
                  বোনা স্মৃতির সংগ্রহশালা · জুলাই – ডিসেম্বর ২০২৬
                </p>
                <h1 className="mj-font-display text-4xl sm:text-5xl leading-[1.12] text-balance">
                  নকশি কাঁথা
                </h1>
                <p className="text-[15px] leading-relaxed" style={{ color: textMuted }}>
                  প্রতিটি ফাইল এখানে একটি হাতে বোনা ফোঁড়। প্রতিটি মাস একটি সারি, আর ফাইলের আকার অনুযায়ী
                  বুননের ঘনত্ব বাড়ে — যেকোনো নকশায় ছুঁয়ে স্মৃতিটি খুলে দেখুন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSimulateUploadStitch}
                  disabled={dropAnimating}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 text-sm font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: '#5FC9BC',
                    color: '#0B1026',
                  }}
                >
                  <Droplets className="w-4 h-4 shrink-0" />
                  <span>{dropAnimating ? 'বৃষ্টি পড়ছে…' : 'নতুন ফোঁড় যোগ করুন'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('poster')}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 text-sm border cursor-pointer whitespace-nowrap"
                  style={{ borderColor: hairline, color: textMain }}
                >
                  <Download className="w-4 h-4 shrink-0" style={{ color: brass }} />
                  <span>পোস্টার</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('wallpaper')}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 text-sm border cursor-pointer whitespace-nowrap"
                  style={{ borderColor: hairline, color: textMain }}
                >
                  <Download className="w-4 h-4 shrink-0" style={{ color: brass }} />
                  <span>ওয়ালপেপার</span>
                </button>
              </div>
            </section>

            {exportNotice && (
              <p className="text-sm" style={{ color: dayMode ? '#187569' : '#5FC9BC' }}>
                {exportNotice}
              </p>
            )}

            {/* Motif Filter Toolbar & Quilt/Table Switch */}
            <div
              className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b"
              style={{ borderColor: hairline }}
            >
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="নকশার ধরন অনুযায়ী ছাঁকুন">
                <button
                  type="button"
                  role="tab"
                  aria-selected={motifFilter === 'all'}
                  onClick={() => setMotifFilter('all')}
                  className="min-h-[38px] px-3.5 text-sm cursor-pointer whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: motifFilter === 'all' ? (dayMode ? '#141B2D' : '#C9A45C') : 'transparent',
                    color: motifFilter === 'all' ? (dayMode ? '#F6F1E7' : '#0B1026') : textMuted,
                  }}
                >
                  সব ({formatNumberBn(totalFiles)})
                </button>
                {KANTHA_MOTIF_ORDER.map((kind) => {
                  const meta = KANTHA_MOTIFS[kind];
                  const active = motifFilter === kind;
                  const count = files.filter((f) => getMotifForCategory(f.category) === kind).length;
                  return (
                    <button
                      key={kind}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMotifFilter(kind)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-sm cursor-pointer whitespace-nowrap transition-colors"
                      style={{
                        backgroundColor: active ? (dayMode ? '#141B2D' : '#C9A45C') : 'transparent',
                        color: active ? (dayMode ? '#F6F1E7' : '#0B1026') : textMuted,
                      }}
                    >
                      <span>{meta.labelBn}</span>
                      <span className="text-xs opacity-75 tabular-nums">({formatNumberBn(count)})</span>
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center border" style={{ borderColor: hairline }}>
                <button
                  type="button"
                  onClick={() => setDisplayMode('quilt')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: displayMode === 'quilt' ? (dayMode ? '#141B2D' : '#1A3454') : 'transparent',
                    color: displayMode === 'quilt' ? '#F6F1E7' : textMuted,
                  }}
                >
                  <Grid3x3 className="w-3.5 h-3.5" />
                  <span>কাঁথা</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('table')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: displayMode === 'table' ? (dayMode ? '#141B2D' : '#1A3454') : 'transparent',
                    color: displayMode === 'table' ? '#F6F1E7' : textMuted,
                  }}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>তালিকা</span>
                </button>
              </div>
            </div>

            {/* The Live Framed Quilt Cloth */}
            {displayMode === 'quilt' ? (
              <section
                className={`relative p-4 sm:p-8 border overflow-hidden ${
                  calmMode ? '' : 'mj-kantha-cloth-breathe'
                }`}
                style={{
                  backgroundColor: surface,
                  borderColor: brass,
                  boxShadow: dayMode
                    ? '0 24px 56px -34px rgba(20,27,45,0.28)'
                    : '0 28px 68px -32px rgba(0,0,0,0.75)',
                }}
              >
                {/* Inner kantha running-stitch border */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2 sm:inset-3 border border-dashed"
                  style={{ borderColor: dayMode ? 'rgba(141,103,32,0.52)' : 'rgba(201,164,92,0.48)' }}
                />

                {/* Simulated raindrop-to-stitch upload animation (ঝরা → ঢেউ → ফোঁড়) */}
                {dropAnimating && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center pt-4"
                  >
                    <span
                      className="mj-verb-jhora-drop w-2.5 h-6 rounded-full"
                      style={{
                        background: 'linear-gradient(180deg, transparent, #5FC9BC)',
                        boxShadow: '0 0 12px rgba(95,201,188,0.65)',
                      }}
                    />
                    <span
                      className="mj-verb-dheu-ring w-16 h-5 rounded-full border mt-10"
                      style={{ borderColor: '#5FC9BC' }}
                    />
                  </div>
                )}

                <div className="relative z-10 divide-y" style={{ borderColor: hairline }}>
                  {filteredRows.map((row) => (
                    <div
                      key={row.monthKey}
                      className="py-5 sm:py-6 first:pt-2 last:pb-2 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-center"
                      style={{ borderColor: hairline }}
                    >
                      {/* Month Row Header */}
                      <div className="md:col-span-3 space-y-1 pr-2">
                        <div className="mj-font-display text-2xl sm:text-[1.65rem] leading-tight">
                          {row.labelBn}
                        </div>
                        <div className="text-xs tabular-nums" style={{ color: textMuted }}>
                          {row.seasonBn}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatNumberBn(row.nodes.length)} টি ফোঁড়
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {formatBytesBn(row.totalBytes)}
                        </div>
                      </div>

                      {/* Stitched Motifs in this Month Row */}
                      <div className="md:col-span-9 grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 2xl:grid-cols-10 gap-2 sm:gap-2.5 items-start">
                        {row.nodes.map((node) => {
                          const isSelected = selectedNode?.file.id === node.file.id;
                          const isJustStitched = newStitchId === node.file.id;
                          return (
                            <button
                              key={node.file.id}
                              type="button"
                              onClick={() => setSelectedNode(node)}
                              className={`group relative flex flex-col items-center gap-1.5 py-2 px-1 cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none ${
                                isJustStitched ? 'mj-verb-phor' : ''
                              }`}
                              style={{
                                outline: isSelected ? `1.5px solid ${brass}` : 'none',
                                backgroundColor: isSelected
                                  ? dayMode
                                    ? 'rgba(141,103,32,0.10)'
                                    : 'rgba(201,164,92,0.12)'
                                  : 'transparent',
                              }}
                              aria-label={`${node.file.name} — ${KANTHA_MOTIFS[node.motif].labelBn}, ${node.densityLabelBn}`}
                            >
                              <KanthaMotifSvg
                                motif={node.motif}
                                densityTier={node.densityTier}
                                size={56}
                                dayMode={dayMode}
                                className="transition-transform duration-200 group-hover:scale-105"
                              />
                              <span
                                className="max-w-[74px] truncate text-[11px]"
                                style={{ color: isSelected ? brass : textMuted }}
                              >
                                {node.file.name.replace(/\.[a-z0-9]+$/i, '')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              /* Readable Table Equivalent for Accessibility & Data Clarity */
              <section className="overflow-x-auto border" style={{ borderColor: hairline, backgroundColor: surface }}>
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b text-xs" style={{ borderColor: hairline, color: brass }}>
                      <th className="py-3.5 px-4 font-medium">মাস</th>
                      <th className="py-3.5 px-4 font-medium">নকশা</th>
                      <th className="py-3.5 px-4 font-medium">ফাইলের নাম</th>
                      <th className="py-3.5 px-4 font-medium">ফোল্ডার</th>
                      <th className="py-3.5 px-4 font-medium">বুনন</th>
                      <th className="py-3.5 px-4 font-medium text-right">আকার</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.flatMap((row) =>
                      row.nodes.map((node) => (
                        <tr
                          key={node.file.id}
                          onClick={() => setSelectedNode(node)}
                          className="border-b cursor-pointer transition-colors hover:opacity-90"
                          style={{ borderColor: hairline }}
                        >
                          <td className="py-3 px-4 whitespace-nowrap" style={{ color: textMuted }}>
                            {row.labelBn}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {KANTHA_MOTIFS[node.motif].labelBn} · {KANTHA_MOTIFS[node.motif].categoryBn}
                          </td>
                          <td className="py-3 px-4 font-medium">{node.file.name}</td>
                          <td className="py-3 px-4 whitespace-nowrap" style={{ color: textMuted }}>
                            {node.file.folderName}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap" style={{ color: textMuted }}>
                            {node.densityLabelBn}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {formatBytesBn(node.file.sizeBytes)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>
            )}

            {/* Quiet Motif & Stitch-Density Legend */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 pt-2">
              {KANTHA_MOTIF_ORDER.map((kind) => {
                const meta = KANTHA_MOTIFS[kind];
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setMotifFilter((cur) => (cur === kind ? 'all' : kind))}
                    className="text-left flex items-start gap-3 pb-3 border-b cursor-pointer transition-opacity hover:opacity-100"
                    style={{
                      borderColor: motifFilter === kind ? brass : hairline,
                      opacity: motifFilter === 'all' || motifFilter === kind ? 1 : 0.55,
                    }}
                  >
                    <KanthaMotifSvg motif={kind} densityTier={2} size={36} dayMode={dayMode} className="shrink-0" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-medium">
                        {meta.labelBn}
                        <span className="mx-1.5 text-xs" style={{ color: brass }} aria-hidden="true">·</span>
                        <span className="text-xs font-normal" style={{ color: textMuted }}>{meta.categoryBn}</span>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: textMuted }}>
                        {meta.meaningBn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Stitch Density Scale */}
            <div className="flex flex-wrap items-center gap-6 text-xs pt-1" style={{ color: textMuted }}>
              <span style={{ color: brass }}>ফোঁড়ের ঘনত্ব (ফাইলের আকার):</span>
              {([1, 2, 3] as const).map((tier) => (
                <span key={tier} className="inline-flex items-center gap-2">
                  <KanthaMotifSvg motif="phul" densityTier={tier} size={24} dayMode={dayMode} />
                  <span>
                    {getDensityLabelBn(tier)} (
                    {tier === 1 ? '২ এমবি এর কম' : tier === 2 ? '২–২০ এমবি' : '২০ এমবি+'})
                  </span>
                </span>
              ))}
            </div>

            {/* Deterministic Folder আলপনা Specimen Strip */}
            <section className="pt-4 space-y-4 border-t" style={{ borderColor: hairline }}>
              <div className="space-y-1">
                <p className="text-xs" style={{ color: brass }}>
                  খোপের আলপনা · প্রতিটি খোপের নিজস্ব নকশা
                </p>
                <h2 className="mj-font-display text-2xl sm:text-3xl leading-tight">
                  একই ফাইলে সর্বদা একই আলপনা
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {sampleAlpanaFolders.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center gap-3.5 p-4 border"
                    style={{ borderColor: hairline, backgroundColor: surface }}
                  >
                    <AlpanaCover spec={item.spec} size={58} dayMode={dayMode} />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-medium truncate">{item.name}</div>
                      <div className="text-xs tabular-nums" style={{ color: textMuted }}>
                        {formatNumberBn(item.count)} টি ফাইল · {item.spec.ageLabelBn}
                      </div>
                      <div className="text-[11px] leading-snug" style={{ color: brass }}>
                        {describeAlpanaBn(item.spec)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'places' && (
          <React.Suspense
            fallback={<div className="py-12 text-center text-sm opacity-75">দৃশ্যগুলো তৈরি হচ্ছে…</div>}
          >
            <LivingPlacesPreview dayMode={dayMode} calmMode={calmMode} />
          </React.Suspense>
        )}

        {activeTab === 'step6' && (
          <React.Suspense
            fallback={<div className="py-12 text-center text-sm opacity-75">তারামণ্ডল ও পদ্মপুকুর তৈরি হচ্ছে…</div>}
          >
            <Step6Preview dayMode={dayMode} calmMode={calmMode} />
          </React.Suspense>
        )}

        {activeTab === 'step7' && (
          <React.Suspense
            fallback={<div className="py-12 text-center text-sm opacity-75">খোঁজ ও সংগ্রহ স্টুডিও তৈরি হচ্ছে…</div>}
          >
            <Step7Preview dayMode={dayMode} calmMode={calmMode} />
          </React.Suspense>
        )}

        {activeTab === 'step8' && (
          <React.Suspense
            fallback={<div className="py-12 text-center text-sm opacity-75">ঘর, সিন্দুক ও পোস্টকার্ড তৈরি হচ্ছে…</div>}
          >
            <Step8Preview dayMode={dayMode} calmMode={calmMode} />
          </React.Suspense>
        )}
      </main>

      {/* Museum Accession Detail Drawer for Clicked Kantha Motif */}
      {selectedNode && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          style={{ backgroundColor: 'rgba(6, 9, 20, 0.62)' }}
          onClick={() => setSelectedNode(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={selectedNode.file.name}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full overflow-y-auto p-6 sm:p-8 flex flex-col justify-between gap-6 border-l"
            style={{
              backgroundColor: bg,
              borderColor: brass,
            }}
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs" style={{ color: brass }}>
                    নকশি কাঁথা · ফোঁড় বিবরণী
                  </p>
                  <h2 className="mj-font-display text-2xl sm:text-3xl leading-snug break-words">
                    {selectedNode.file.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center border cursor-pointer"
                  style={{ borderColor: hairline, color: textMain }}
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <KanthaPlatePreview
                file={selectedNode.file}
                motif={selectedNode.motif}
                densityTier={selectedNode.densityTier}
                dayMode={dayMode}
              />

              <p className="text-[15px] leading-relaxed" style={{ color: textMuted }}>
                {selectedNode.file.noteBn}
              </p>

              {/* Accession definition list with brass hairline dividers */}
              <dl className="divide-y text-sm border-y" style={{ borderColor: hairline }}>
                <div className="py-3 flex justify-between gap-4">
                  <dt style={{ color: textMuted }}>নকশার ধরন</dt>
                  <dd className="font-medium">
                    {KANTHA_MOTIFS[selectedNode.motif].labelBn} ({KANTHA_MOTIFS[selectedNode.motif].categoryBn})
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt style={{ color: textMuted }}>বুননের ঘনত্ব</dt>
                  <dd className="font-medium">
                    {getDensityLabelBn(getStitchDensityTier(selectedNode.file.sizeBytes))}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt style={{ color: textMuted }}>ফাইলের আকার</dt>
                  <dd className="tabular-nums font-medium">{formatBytesBn(selectedNode.file.sizeBytes)}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt style={{ color: textMuted }}>সংরক্ষিত খোপ</dt>
                  <dd className="font-medium">{selectedNode.file.folderName}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt style={{ color: textMuted }}>তারিখ</dt>
                  <dd className="tabular-nums font-medium">{selectedNode.file.capturedLabelBn}</dd>
                </div>
              </dl>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="w-full min-h-[44px] text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: dayMode ? '#141B2D' : '#8C9EFF',
                  color: dayMode ? '#F6F1E7' : '#0B1026',
                }}
              >
                কাঁথায় ফিরে যান
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

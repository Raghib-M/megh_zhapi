import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  CloudRain,
  Copy,
  FileSearch,
  HardDrive,
  Keyboard,
  KeyRound,
  Lock,
  Moon,
  Shield,
  Sun,
  Tv,
  Type,
  User,
} from 'lucide-react';
import type { AutoLockMinutes, BnFontStyle, FileItem, StorageStats, ThemeMode, UserPreferences } from '../types/cloud';
import { formatBytesBn, formatNumberBn, formatPercentBn } from '../utils/formatBn';
import {
  isValidPinOrPassphrase,
  MAX_PIN_LENGTH,
  MIN_PIN_LENGTH,
  toAsciiDigits,
  toBengaliDigits,
} from '../utils/phoneHelpers';
import { extractImageOcrText, extractPdfTextSnippet } from '../utils/findHelpers';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { GoogleDriveSettingsCard } from '../components/GoogleDriveSettingsCard';
import {
  MeghjhanpiWordmark,
  WORDMARK_STYLE_OPTIONS,
  type WordmarkStyle,
} from '../components/MeghjhanpiWordmark';

interface SettingsPageProps {
  preferences: UserPreferences;
  stats: StorageStats;
  storageBackend?: 'b2' | 'local' | 'unconfigured';
  bnFont?: BnFontStyle;
  onChangeBnFont?: (font: BnFontStyle) => void;
  wordmarkStyle?: WordmarkStyle;
  onChangeWordmarkStyle?: (style: WordmarkStyle) => void;
  tvMode?: boolean;
  onToggleTvMode?: () => void;
  ambientEnabled: boolean;
  onToggleAmbient: () => void;
  onOpenShortcuts: () => void;
  onUpdateTheme: (theme: ThemeMode) => Promise<void>;
  onUpdateDisplayName: (name: string) => Promise<void>;
  onUpdateAiConsent: (consent: boolean) => Promise<void>;
  onUpdateAutoLock: (minutes: AutoLockMinutes) => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<void>;
  onLockVault: () => Promise<void>;
  onFetchCorsConfig?: () => Promise<{ rules: Array<Record<string, unknown>>; bucket: string | null; configured: boolean }>;
  files?: FileItem[];
  onFetchFileBlob?: (fileId: string) => Promise<Blob>;
  onSaveIndexedText?: (fileId: string, text: string) => Promise<void>;
  token?: string;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  onError?: (err: unknown, fallback: string) => void;
  onFileUploaded?: (file: FileItem) => void;
}

const FONT_GROUPS: Array<{
  title: string;
  options: Array<{
    value: BnFontStyle;
    label: string;
    sample: string;
    note: string;
    fontFamily: string;
  }>;
}> = [
  {
    title: 'তিনটি বাছাই করা বাংলা ফন্ট',
    options: [
      {
        value: 'shishir',
        label: 'আলিনুর শিশির',
        sample: 'আমার নিজের আকাশ',
        note: 'শিরোনামে শিশির, মূল লেখায় হিন্দ শিলিগুড়ি (প্রস্তাবিত)',
        fontFamily: "'AlinurShishir', 'Noto Serif Bengali', sans-serif",
      },
      {
        value: 'tatsama',
        label: 'আলিনুর তৎসম',
        sample: 'আমার নিজের আকাশ',
        note: 'শিরোনামে ধ্রুপদি তৎসম, মূল লেখায় হিন্দ শিলিগুড়ি',
        fontFamily: "'AlinurTatsama', 'Noto Serif Bengali', serif",
      },
      {
        value: 'sorolota',
        label: 'হিন্দ শিলিগুড়ি / সরলতা',
        sample: 'আমার নিজের আকাশ',
        note: 'পুরো অ্যাপজুড়ে পরিষ্কার ও হালকা অক্ষর',
        fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', sans-serif",
      },
    ],
  },
];

const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockMinutes; label: string }> = [
  { value: 0, label: 'কখনো না' },
  { value: 5, label: '৫ মিনিট পর' },
  { value: 15, label: '১৫ মিনিট পর' },
  { value: 30, label: '৩০ মিনিট পর' },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  preferences,
  stats,
  storageBackend = 'local',
  bnFont = 'shishir',
  onChangeBnFont,
  wordmarkStyle = 'symbol-cloud',
  onChangeWordmarkStyle,
  tvMode = false,
  onToggleTvMode,
  ambientEnabled,
  onToggleAmbient,
  onOpenShortcuts,
  onUpdateTheme,
  onUpdateDisplayName,
  onUpdateAiConsent,
  onUpdateAutoLock,
  onChangePin,
  onLockVault,
  onFetchCorsConfig,
  files = [],
  onFetchFileBlob,
  onSaveIndexedText,
  token,
  onNotify,
  onError,
  onFileUploaded,
}) => {
  const [nameDraft, setNameDraft] = useState(preferences.ownerDisplayName || '');
  const [savingName, setSavingName] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [indexingBusy, setIndexingBusy] = useState(false);
  const [indexingStatus, setIndexingStatus] = useState<string | null>(null);

  const [corsOpen, setCorsOpen] = useState(false);
  const [corsJson, setCorsJson] = useState('');
  const [corsCopied, setCorsCopied] = useState(false);
  const [corsLoading, setCorsLoading] = useState(false);

  const indexableFiles = files.filter((f) => {
    if (f.trashed) return false;
    const ext = f.extension.toLowerCase();
    return ext === 'pdf' || (f.category === 'image' && ext !== 'svg');
  });
  const unindexedFiles = indexableFiles.filter((f) => !f.indexedText);

  const handleRunBatchIndex = async () => {
    if (!onFetchFileBlob || !onSaveIndexedText || unindexedFiles.length === 0) return;
    setIndexingBusy(true);
    let done = 0;
    let saved = 0;
    try {
      for (const file of unindexedFiles) {
        done += 1;
        const ext = file.extension.toLowerCase();
        setIndexingStatus(
          `প্রক্রিয়াকরণ চলছে (${formatNumberBn(done)}/${formatNumberBn(unindexedFiles.length)}): ${file.name}`
        );
        try {
          const blob = await onFetchFileBlob(file.id);
          const extracted =
            ext === 'pdf'
              ? await extractPdfTextSnippet(blob, 6)
              : await extractImageOcrText(blob, 'ben+eng');
          const clean = extracted.trim();
          if (clean) {
            await onSaveIndexedText(file.id, clean);
            saved += 1;
          }
        } catch {
          // continue indexing remaining files
        }
      }
      setIndexingStatus(
        `সম্পন্ন হয়েছে — ${formatNumberBn(done)} টি ফাইলের মধ্যে ${formatNumberBn(saved)} টি থেকে লেখা সংরক্ষণ করা হয়েছে।`
      );
    } finally {
      setIndexingBusy(false);
    }
  };

  const buildFallbackCorsJson = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://megh-zhapi.pages.dev';
    const origins = Array.from(new Set([origin, 'https://megh-zhapi.pages.dev', 'http://localhost:3000']));
    return JSON.stringify(
      [
        {
          corsRuleName: 'meghjhanpi-direct-multipart-upload',
          allowedOrigins: origins,
          allowedOperations: ['s3_put', 's3_get', 's3_head'],
          allowedHeaders: ['content-type', 'x-amz-*'],
          exposeHeaders: ['ETag', 'x-amz-request-id'],
          maxAgeSeconds: 3600,
        },
      ],
      null,
      2
    );
  };

  const handleToggleCorsPanel = async () => {
    const nextOpen = !corsOpen;
    setCorsOpen(nextOpen);
    if (nextOpen && !corsJson) {
      if (onFetchCorsConfig) {
        setCorsLoading(true);
        try {
          const data = await onFetchCorsConfig();
          setCorsJson(JSON.stringify(data.rules, null, 2));
        } catch {
          setCorsJson(buildFallbackCorsJson());
        } finally {
          setCorsLoading(false);
        }
      } else {
        setCorsJson(buildFallbackCorsJson());
      }
    }
  };

  const handleCopyCors = async () => {
    const text = corsJson || buildFallbackCorsJson();
    try {
      await navigator.clipboard.writeText(text);
      setCorsCopied(true);
      window.setTimeout(() => setCorsCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSavingName(true);
    try {
      await onUpdateDisplayName(nameDraft.trim());
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFeedback(null);
    const cur = toAsciiDigits(currentPin).trim();
    const nxt = toAsciiDigits(newPin).trim();
    const cfm = toAsciiDigits(confirmPin).trim();

    if (!isValidPinOrPassphrase(cur) || !isValidPinOrPassphrase(nxt)) {
      setPinFeedback({
        tone: 'err',
        text: `বর্তমান এবং নতুন পিন/পাসফ্রেজ ${toBengaliDigits(MIN_PIN_LENGTH)} থেকে ${toBengaliDigits(MAX_PIN_LENGTH)} অক্ষরের মধ্যে হতে হবে।`,
      });
      return;
    }
    if (nxt !== cfm) {
      setPinFeedback({ tone: 'err', text: 'নতুন পিন এবং নিশ্চিত পিন মেলেনি।' });
      return;
    }
    setPinBusy(true);
    try {
      await onChangePin(cur, nxt);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinFeedback({ tone: 'ok', text: 'নতুন সিকিউরিটি পিন সফলভাবে সংরক্ষিত হয়েছে।' });
    } catch (err) {
      setPinFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'পিন পরিবর্তন করা যায়নি।',
      });
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl 2xl:max-w-[1440px] mx-auto mj-page-enter">
      <div className="space-y-1">
        <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">সেটিংস</h1>
        <p className="text-xs sm:text-sm text-[var(--mj-text-muted)]">
          প্রোফাইল, সিকিউরিটি পিন, অটো-লক, থিম ও ব্যক্তিগত ভল্টের নিয়ন্ত্রণ।
        </p>
      </div>

      {/* Profile */}
      <section className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <User className="w-4 h-4 text-[var(--mj-primary)]" />
          <h2>মালিকের প্রোফাইল</h2>
        </div>
        <form onSubmit={(e) => void handleSaveName(e)} className="space-y-3">
          <div className="max-w-md space-y-1.5">
            <label htmlFor="owner-name-field" className="text-xs text-[var(--mj-text-muted)]">
              প্রদর্শনের নাম
            </label>
            <input
              id="owner-name-field"
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={120}
              className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={savingName}
            className="px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {savingName ? 'সংরক্ষণ হচ্ছে…' : 'নাম সংরক্ষণ করুন'}
          </button>
        </form>
      </section>

      {/* Change Security PIN / Passphrase */}
      <section className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="w-4 h-4 text-[var(--mj-primary)]" />
          <h2>সিকিউরিটি পিন / পাসফ্রেজ পরিবর্তন</h2>
        </div>
        <p className="text-xs text-[var(--mj-text-muted)]">
          ৪ সংখ্যার পিন অথবা ৪–৬৪ অক্ষরের নিরাপদ পাসফ্রেজ (বাংলা, ইংরেজি বা চিহ্নসহ) ব্যবহার করা যাবে।
        </p>
        <form onSubmit={(e) => void handleChangePinSubmit(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="pin-current" className="text-xs text-[var(--mj-text-muted)]">
                বর্তমান পিন / পাসফ্রেজ
              </label>
              <input
                id="pin-current"
                type="password"
                autoComplete="current-password"
                maxLength={MAX_PIN_LENGTH}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.slice(0, MAX_PIN_LENGTH))}
                placeholder="••••"
                className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="pin-new" className="text-xs text-[var(--mj-text-muted)]">
                নতুন পিন / পাসফ্রেজ
              </label>
              <input
                id="pin-new"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_PIN_LENGTH}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.slice(0, MAX_PIN_LENGTH))}
                placeholder="৪–৬৪ অক্ষর"
                className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="pin-confirm" className="text-xs text-[var(--mj-text-muted)]">
                নতুন পিন / পাসফ্রেজ নিশ্চিত করুন
              </label>
              <input
                id="pin-confirm"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_PIN_LENGTH}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.slice(0, MAX_PIN_LENGTH))}
                placeholder="আবার লিখুন"
                className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)]"
              />
            </div>
          </div>

          {pinFeedback && (
            <div
              role="alert"
              className={`rounded-lg border px-3 py-2 text-xs ${
                pinFeedback.tone === 'ok'
                  ? 'border-[var(--mj-secondary)]/40 bg-[var(--mj-secondary)]/10 text-[var(--mj-secondary)]'
                  : 'border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 text-[var(--mj-danger)]'
              }`}
            >
              {pinFeedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={pinBusy}
            className="px-4 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-sm font-medium hover:border-[var(--mj-primary)] disabled:opacity-60 cursor-pointer"
          >
            {pinBusy ? 'পরিবর্তন হচ্ছে…' : 'পিন পরিবর্তন করুন'}
          </button>
        </form>
      </section>

      {/* Theme & Atmosphere */}
      <section className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
        <h2 className="mj-font-display text-base font-bold">রঙের থিম ও পরিবেশ</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => void onUpdateTheme('dark')}
            className={`group flex flex-col gap-3 p-4 rounded-2xl border text-left transition cursor-pointer ${
              preferences.theme === 'dark'
                ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/10 ring-1 ring-[var(--mj-primary)]/30'
                : 'border-[var(--mj-border)] hover:bg-[var(--mj-elevated)]/60'
            }`}
          >
            {/* Mini live preview swatch for মেঘরাত */}
            <div className="h-16 w-full rounded-xl bg-[#070B14] border border-[#8EA2FF]/22 p-2.5 flex gap-2 overflow-hidden">
              <div className="w-8 rounded-lg bg-[#0D1524] border border-[#8EA2FF]/16 p-1 space-y-1">
                <div className="h-1.5 w-full rounded bg-[#8EA2FF]/70" />
                <div className="h-1 w-4/5 rounded bg-[#94A3C4]/35" />
                <div className="h-1 w-3/5 rounded bg-[#7EF0D4]/55" />
              </div>
              <div className="flex-1 rounded-lg bg-[#121E33] border border-[#8EA2FF]/12 p-1.5 flex flex-col justify-between">
                <div className="h-2 w-1/2 rounded bg-[#EEF2FF]/75" />
                <div className="flex gap-1">
                  <div className="h-4 flex-1 rounded bg-[#182740]" />
                  <div className="h-4 flex-1 rounded bg-[#182740]" />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Moon className="w-4 h-4 text-[#8EA2FF] shrink-0" />
              <div>
                <div className="text-sm font-semibold">মেঘরাত</div>
                <div className="text-xs text-[var(--mj-text-muted)]">গভীর কালির রাত ও বর্ষার আলো</div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void onUpdateTheme('light')}
            className={`group flex flex-col gap-3 p-4 rounded-2xl border text-left transition cursor-pointer ${
              preferences.theme === 'light'
                ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/10 ring-1 ring-[var(--mj-primary)]/30'
                : 'border-[var(--mj-border)] hover:bg-[var(--mj-elevated)]/60'
            }`}
          >
            {/* Mini live preview swatch for কাগজবেলা */}
            <div className="h-16 w-full rounded-xl bg-[#F4F1E8] border border-[#1D2739]/14 p-2.5 flex gap-2 overflow-hidden">
              <div className="w-8 rounded-lg bg-[#FFFEF9] border border-[#1D2739]/10 p-1 space-y-1">
                <div className="h-1.5 w-full rounded bg-[#5B74E8]/80" />
                <div className="h-1 w-4/5 rounded bg-[#1D2739]/25" />
                <div className="h-1 w-3/5 rounded bg-[#129178]/65" />
              </div>
              <div className="flex-1 rounded-lg bg-[#FFFEF9] border border-[#1D2739]/10 p-1.5 flex flex-col justify-between">
                <div className="h-2 w-1/2 rounded bg-[#1D2739]/75" />
                <div className="flex gap-1">
                  <div className="h-4 flex-1 rounded bg-[#EDE8DC]" />
                  <div className="h-4 flex-1 rounded bg-[#EDE8DC]" />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Sun className="w-4 h-4 text-[#C28A20] shrink-0" />
              <div>
                <div className="text-sm font-semibold">কাগজবেলা</div>
                <div className="text-xs text-[var(--mj-text-muted)]">উষ্ণ কাগজের স্নিগ্ধ দিনের থিম</div>
              </div>
            </div>
          </button>
        </div>

        {/* Meghjhanpi Symbol-Typography Wordmark Selector */}
        {onChangeWordmarkStyle && (
          <div className="pt-3 border-t border-[var(--mj-border)]/70 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mj-text)]">
                <Type className="w-4 h-4 text-[var(--mj-accent)]" />
                <span>মেঘঝাঁপি প্রতীকী ও ক্যালিগ্রাফি লোগো</span>
              </div>
              <span className="text-[11px] text-[var(--mj-text-muted)]">
                ৩টি সিম্বল ফন্ট ও ৬টি ক্যালিগ্রাফি শৈলী
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {WORDMARK_STYLE_OPTIONS.map((opt) => {
                const active = wordmarkStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeWordmarkStyle(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-2.5 ${
                      active
                        ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/12 ring-1 ring-[var(--mj-accent)]/40'
                        : 'border-[var(--mj-border)] hover:bg-[var(--mj-elevated)]'
                    }`}
                  >
                    <div className="h-20 flex items-center justify-center px-2">
                      <MeghjhanpiWordmark
                        variant={opt.id}
                        size="md"
                        animated={active}
                        align="center"
                        className="max-w-full max-h-16"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[var(--mj-text)] flex items-center justify-between gap-2">
                        <span>{opt.label}</span>
                        <span className="text-[10px] font-normal text-[var(--mj-text-muted)]">{opt.fontLabel}</span>
                      </div>
                      <div className="text-[10px] text-[var(--mj-text-muted)] leading-snug line-clamp-2">{opt.note}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Bengali Font Mood Selector — 3 curated fonts */}
        {onChangeBnFont && (
          <div className="pt-3 border-t border-[var(--mj-border)]/70 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mj-text)]">
                <Type className="w-4 h-4 text-[var(--mj-secondary)]" />
                <span>বাংলা ফন্টের শৈলী (৩টি বাছাই করা ফন্ট)</span>
              </div>
              <span className="text-[11px] text-[var(--mj-text-muted)]">
                সৌজন্যে: লিপিঘর ও গুগল ফন্টস
              </span>
            </div>

            {FONT_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {group.options.map((opt) => {
                    const active = bnFont === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeBnFont(opt.value)}
                        className={`p-3.5 rounded-[10px] border text-left transition cursor-pointer space-y-1.5 ${
                          active
                            ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/12 ring-1 ring-[var(--mj-primary)]/35'
                            : 'border-[var(--mj-border)] hover:bg-[var(--mj-elevated)]'
                        }`}
                      >
                        <div className="text-xs font-medium text-[var(--mj-text-muted)] truncate">{opt.label}</div>
                        <div
                          className="text-lg xl:text-xl leading-snug text-[var(--mj-text)]"
                          style={{ fontFamily: opt.fontFamily, fontWeight: 400 }}
                        >
                          {opt.sample}
                        </div>
                        <div className="text-[11px] text-[var(--mj-text-muted)] leading-snug line-clamp-2">{opt.note}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--mj-border)]/70">
          <div className="flex flex-wrap items-center gap-2.5">
            {onToggleTvMode && (
              <button
                type="button"
                onClick={onToggleTvMode}
                aria-pressed={tvMode}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${
                  tvMode
                    ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/15 text-[var(--mj-accent)]'
                    : 'border-[var(--mj-border)] bg-[var(--mj-elevated)] hover:border-[var(--mj-accent)]'
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>টিভি মোড (বড় পর্দা ও রিমোট): {tvMode ? 'চালু' : 'বন্ধ'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAmbient}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer"
            >
              <CloudRain className={`w-4 h-4 ${ambientEnabled ? 'text-[var(--mj-secondary)]' : 'text-[var(--mj-text-muted)]'}`} />
              <span>বৃষ্টি ও মেঘের অ্যানিমেশন: {ambientEnabled ? 'চালু' : 'বন্ধ'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenShortcuts}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-medium hover:border-[var(--mj-primary)] cursor-pointer"
          >
            <Keyboard className="w-4 h-4 text-[var(--mj-primary)]" />
            <span>কিবোর্ড শর্টকাট দেখুন (?)</span>
          </button>
        </div>
      </section>

      {/* Auto-Lock & Privacy */}
      <section className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Shield className="w-4 h-4 text-[var(--mj-primary)]" />
          <h2>অটো-লক ও গোপনীয়তা</h2>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-medium">স্বয়ংক্রিয় ভল্ট লক</div>
            <p className="text-xs text-[var(--mj-text-muted)]">
              নির্দিষ্ট সময় কোনো কাজ না করলে ভল্টটি আবার পিন পর্দায় লক হয়ে যাবে।
            </p>
          </div>
          <select
            aria-label="অটো-লক সময়"
            value={preferences.autoLockMinutes ?? 15}
            onChange={(e) => void onUpdateAutoLock(Number(e.target.value) as AutoLockMinutes)}
            className="rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--mj-primary)] shrink-0"
          >
            {AUTO_LOCK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-start justify-between gap-4 pt-3 border-t border-[var(--mj-border)]/70 cursor-pointer">
          <div className="space-y-1">
            <div className="text-sm font-medium">ঐচ্ছিক AI খোঁজের অনুমতি</div>
            <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
              চালু থাকলে আপনি স্পষ্টভাবে বোতাম চাপলেই কেবল ফাইলের নাম, ট্যাগ ও বিবরণ AI খোঁজে পাঠানো হবে। ফাইলের ভেতরের মূল বিষয়বস্তু কখনোই পাঠানো হয় না।
            </p>
          </div>
          <input
            type="checkbox"
            checked={preferences.aiSearchConsent}
            onChange={(e) => void onUpdateAiConsent(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[var(--mj-primary)] cursor-pointer"
          />
        </label>

        <div className="pt-2">
          <PWAInstallButton variant="settings" />
        </div>
      </section>

      {/* Vault Storage Summary */}
      <section className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <HardDrive className="w-4 h-4 text-[var(--mj-secondary)]" />
          <h2>স্টোরেজ সারসংক্ষেপ</h2>
        </div>
        <div className="text-xs text-[var(--mj-text-muted)] tabular-nums space-y-1">
          <div>
            ব্যবহৃত জায়গা: {formatBytesBn(stats.usedBytes)} / {formatBytesBn(stats.quotaBytes)} ({formatPercentBn(stats.usagePercent)})
          </div>
          <div>
            খালি জায়গা: {formatBytesBn(stats.availableBytes)}
          </div>
          <div className="pt-1 flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                storageBackend === 'b2'
                  ? 'bg-[var(--mj-secondary)]'
                  : storageBackend === 'unconfigured'
                  ? 'bg-[var(--mj-danger)]'
                  : 'bg-[var(--mj-accent)]'
              }`}
              aria-hidden="true"
            />
            <span>
              {storageBackend === 'b2'
                ? 'সংরক্ষণের জায়গা: Backblaze B2 ক্লাউড (স্থায়ী ও নিরাপদ)'
                : storageBackend === 'unconfigured'
                ? 'সংরক্ষণের জায়গা: Backblaze B2 এখনো যুক্ত করা হয়নি'
                : 'সংরক্ষণের জায়গা: অস্থায়ী প্রিভিউ স্টোরেজ (ডিপ্লয়ের সময় Backblaze B2 যুক্ত করুন)'}
            </span>
          </div>
        </div>
        <div className="h-2 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--mj-primary)] mj-progress-shimmer transition-all"
            style={{ width: `${Math.min(100, stats.usagePercent)}%` }}
          />
        </div>

        {/* Real PDF text + Bangla/English image OCR indexing into D1 */}
        {onFetchFileBlob && onSaveIndexedText && (
          <div className="pt-3 mt-2 border-t border-[var(--mj-border)]/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mj-text)]">
                <FileSearch className="w-4 h-4 text-[var(--mj-secondary)]" />
                <span>PDF ও ছবির ভেতরের লেখা ইনডেক্স (বাংলা ও ইংরেজি OCR)</span>
              </div>
              <span className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                ইনডেক্স হয়েছে: {formatNumberBn(indexableFiles.length - unindexedFiles.length)} /{' '}
                {formatNumberBn(indexableFiles.length)}
              </span>
            </div>
            <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
              বিদ্যমান PDF ও ছবির ভেতরের লেখা ব্রাউজারে বের করে D1 ডেটাবেসে সংরক্ষণ করা হয়, যাতে Ctrl+K দিয়ে যেকোনো শব্দ খুঁজে পাওয়া যায়।
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={indexingBusy || unindexedFiles.length === 0}
                onClick={() => void handleRunBatchIndex()}
                className="min-h-[36px] px-4 rounded-lg border border-[var(--mj-secondary)]/55 bg-[var(--mj-secondary)]/10 text-xs font-medium text-[var(--mj-text)] hover:bg-[var(--mj-secondary)]/20 disabled:opacity-50 cursor-pointer"
              >
                {indexingBusy
                  ? 'ইনডেক্স হচ্ছে…'
                  : unindexedFiles.length === 0
                    ? 'সব ফাইল ইনডেক্স করা হয়েছে'
                    : `বাকি ${formatNumberBn(unindexedFiles.length)} টি ফাইল ইনডেক্স করুন`}
              </button>
              {indexingStatus && (
                <span className="text-xs text-[var(--mj-text-muted)]">{indexingStatus}</span>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Backblaze B2 Streaming Multipart explanation (no CORS setup needed) */}
        <div className="pt-3 mt-2 border-t border-[var(--mj-border)]/60">
          <button
            type="button"
            onClick={() => void handleToggleCorsPanel()}
            aria-expanded={corsOpen}
            className="w-full flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--mj-text)] hover:text-[var(--mj-primary)] transition cursor-pointer py-1"
          >
            <span>বড় ফাইল আপলোড ও Backblaze B2 সংযোগ (CORS ছাড়াই)</span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--mj-text-muted)] transition-transform ${corsOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {corsOpen && (
            <div className="mt-2.5 space-y-2.5">
              <p className="text-xs text-[var(--mj-secondary)] leading-relaxed">
                ৫ এমবি বা তার বড় ফাইলগুলো এখন ১৬ MiB খণ্ডে আমাদের নিজস্ব Cloudflare Functions দিয়ে স্ট্রিম হয়ে B2-তে যায় (UNSIGNED-PAYLOAD, একসাথে ৩টি পার্ট ও অটো-রিট্রাই)। এর জন্য বাকেটে কোনো CORS সেটআপ করার প্রয়োজন নেই।
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[var(--mj-text-muted)]">
                  ঐচ্ছিক রেফারেন্স: b2-cors.json
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCors()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)] text-xs hover:border-[var(--mj-secondary)] cursor-pointer"
                >
                  {corsCopied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--mj-text-muted)]" />
                  )}
                  <span>{corsCopied ? 'কপি হয়েছে' : 'JSON কপি করুন'}</span>
                </button>
              </div>
              <pre className="max-h-56 overflow-auto rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-bg)] p-3 text-[11px] font-mono leading-relaxed text-[var(--mj-text)]">
                {corsLoading ? 'তথ্য লোড হচ্ছে…' : corsJson || buildFallbackCorsJson()}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* Google Drive OAuth & Connected Accounts */}
      {token && onNotify && onError && (
        <GoogleDriveSettingsCard
          token={token}
          onNotify={onNotify}
          onError={onError}
          onFileUploaded={onFileUploaded}
        />
      )}

      {/* Lock Vault */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => void onLockVault()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--mj-danger)]/40 text-[var(--mj-danger)] text-sm font-medium hover:bg-[var(--mj-danger)]/10 transition cursor-pointer"
        >
          <Lock className="w-4 h-4" />
          <span>ভল্ট লক করুন</span>
        </button>
      </div>
    </div>
  );
};

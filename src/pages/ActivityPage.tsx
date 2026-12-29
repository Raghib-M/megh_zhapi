import React, { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  Edit3,
  FolderInput,
  FolderPlus,
  KeyRound,
  LogIn,
  RotateCcw,
  Star,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ActivityAction, ActivityLog } from '../types/cloud';
import { ACTIVITY_LABELS_BN, formatDateTimeBn, formatNumberBn } from '../utils/formatBn';

const ACTION_FILTERS: Array<{ value: ActivityAction | 'all'; label: string }> = [
  { value: 'all', label: 'সব কাজ' },
  { value: 'upload', label: 'আপলোড' },
  { value: 'download', label: 'ডাউনলোড' },
  { value: 'rename', label: 'নাম পরিবর্তন' },
  { value: 'move', label: 'স্থানান্তর' },
  { value: 'star', label: 'প্রিয়' },
  { value: 'delete', label: 'ফেলে রাখা' },
  { value: 'restore', label: 'পুনরুদ্ধার' },
  { value: 'folder_create', label: 'খোপ তৈরি' },
  { value: 'note_create', label: 'নোট তৈরি' },
  { value: 'pin_change', label: 'পিন পরিবর্তন' },
  { value: 'login', label: 'ভল্টে প্রবেশ' },
];

const ACTION_ICON_MAP: Partial<Record<ActivityAction, { Icon: React.FC<{ className?: string }>; tone: string }>> = {
  upload: { Icon: Upload, tone: 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/14' },
  download: { Icon: Download, tone: 'text-[var(--mj-primary)] bg-[var(--mj-primary)]/14' },
  rename: { Icon: Edit3, tone: 'text-[var(--mj-primary)] bg-[var(--mj-primary)]/12' },
  move: { Icon: FolderInput, tone: 'text-[var(--mj-primary)] bg-[var(--mj-primary)]/12' },
  star: { Icon: Star, tone: 'text-[var(--mj-accent)] bg-[var(--mj-accent)]/14' },
  delete: { Icon: Trash2, tone: 'text-[var(--mj-danger)] bg-[var(--mj-danger)]/14' },
  restore: { Icon: RotateCcw, tone: 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/14' },
  folder_create: { Icon: FolderPlus, tone: 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/14' },
  note_create: { Icon: StickyNote, tone: 'text-[var(--mj-accent)] bg-[var(--mj-accent)]/14' },
  pin_change: { Icon: KeyRound, tone: 'text-[var(--mj-primary)] bg-[var(--mj-primary)]/14' },
  login: { Icon: LogIn, tone: 'text-[var(--mj-secondary)] bg-[var(--mj-secondary)]/14' },
};

interface ActivityPageProps {
  activities: ActivityLog[];
  onClearHistory?: () => Promise<void>;
}

function downloadTextBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const ActivityPage: React.FC<ActivityPageProps> = ({ activities, onClearHistory }) => {
  const [filter, setFilter] = useState<ActivityAction | 'all'>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const filtered = useMemo(() => {
    if (filter === 'all') return activities;
    return activities.filter((a) => a.action === filter);
  }, [activities, filter]);

  const handleExportJson = () => {
    const payload = filtered.map((a) => ({
      time: a.createdAt.toISOString(),
      action: a.action,
      actionBn: ACTIVITY_LABELS_BN[a.action] || a.action,
      targetName: a.targetName,
      targetType: a.targetType,
      details: a.details || '',
    }));
    downloadTextBlob(JSON.stringify(payload, null, 2), 'meghjhanpi-activity.json', 'application/json');
  };

  const handleExportCsv = () => {
    const escape = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [
      ['Time', 'Action', 'Target', 'Type', 'Details'].join(','),
      ...filtered.map((a) =>
        [
          escape(a.createdAt.toISOString()),
          escape(ACTIVITY_LABELS_BN[a.action] || a.action),
          escape(a.targetName),
          escape(a.targetType),
          escape(a.details || ''),
        ].join(',')
      ),
    ];
    downloadTextBlob(rows.join('\n'), 'meghjhanpi-activity.csv', 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">কাজের ইতিহাস</h1>
          <p className="text-xs sm:text-sm text-[var(--mj-text-muted)] tabular-nums">
            আপনার মেঘঝাঁপিতে করা প্রতিটি কাজের সময়ভিত্তিক ধারাবাহিকতা ({formatNumberBn(filtered.length)} টি ঘটনা)।
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="কাজের ধরন ফিল্টার"
            value={filter}
            onChange={(e) => setFilter(e.target.value as ActivityAction | 'all')}
            className="min-h-[40px] rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--mj-primary)] cursor-pointer"
          >
            {ACTION_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          {filtered.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </>
          )}

          {onClearHistory && activities.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>মুছে ফেলুন</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[26px] border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-3">
          <Clock className="w-9 h-9 mx-auto text-[var(--mj-text-muted)] opacity-55" />
          <p className="mj-font-display text-lg font-bold">কোনো কাজের ইতিহাস পাওয়া যায়নি</p>
          <p className="text-xs text-[var(--mj-text-muted)]">
            ফাইল আপলোড, নাম পরিবর্তন, নোট লেখা বা খোপ তৈরি করলে এখানে তা সাজানো থাকবে।
          </p>
        </div>
      ) : (
        <div className="relative rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-4 sm:p-6">
          {/* Vertical timeline rail */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-8 bottom-8 left-[35px] sm:left-[43px] w-px bg-[var(--mj-border)]"
          />

          <div className="space-y-1">
            {filtered.map((item, idx) => {
              const meta = ACTION_ICON_MAP[item.action] || {
                Icon: Clock,
                tone: 'text-[var(--mj-primary)] bg-[var(--mj-primary)]/12',
              };
              const Icon = meta.Icon;
              return (
                <div
                  key={item.id}
                  className="mj-stagger-item relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pl-12 pr-2 py-3 rounded-2xl hover:bg-[var(--mj-elevated)]/45 transition-colors"
                  style={{ '--mj-delay': `${Math.min(260, idx * 28)}ms` } as React.CSSProperties}
                >
                  <span
                    className={`absolute left-1.5 top-3.5 w-8 h-8 rounded-full border border-[var(--mj-border)] flex items-center justify-center ${meta.tone}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-semibold truncate">{item.targetName}</div>
                    <div className="text-xs text-[var(--mj-text-muted)]">
                      {ACTIVITY_LABELS_BN[item.action] || item.action}
                      {item.details ? (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          {item.details}
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums shrink-0">
                    {formatDateTimeBn(item.createdAt)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {confirmClear && onClearHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 mj-backdrop-in">
          <div className="mj-modal-in w-full max-w-sm rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/96 backdrop-blur-xl p-6 space-y-4 shadow-2xl">
            <h2 className="mj-font-display text-lg font-bold">ইতিহাস মুছে ফেলবেন?</h2>
            <p className="text-sm text-[var(--mj-text-muted)]">
              সব কাজের ইতিহাস তালিকা থেকে মুছে যাবে। আপনার ফাইল ও নোটগুলো নিরাপদ থাকবে।
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-4 py-2 rounded-full border border-[var(--mj-border)] text-sm cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={async () => {
                  setClearing(true);
                  try {
                    await onClearHistory();
                    setConfirmClear(false);
                  } finally {
                    setClearing(false);
                  }
                }}
                className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--mj-danger)] text-white text-sm font-semibold cursor-pointer"
              >
                {clearing ? 'মুছে ফেলা হচ্ছে…' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

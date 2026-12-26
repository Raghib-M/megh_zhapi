import React, { useMemo, useState } from 'react';
import { Clock, Download, Trash2 } from 'lucide-react';
import type { ActivityAction, ActivityLog } from '../types/cloud';
import { ACTIVITY_LABELS_BN, formatDateTimeBn } from '../utils/formatBn';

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
    <div className="space-y-6 mj-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold">কাজের ইতিহাস</h1>
          <p className="text-sm text-[var(--mj-text-muted)]">
            আপনার মেঘঝাঁপিতে করা প্রতিটি কাজের সময়ভিত্তিক বিবরণ।
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="কাজের ধরন ফিল্টার"
            value={filter}
            onChange={(e) => setFilter(e.target.value as ActivityAction | 'all')}
            className="rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-3 py-2 text-xs outline-none focus:border-[var(--mj-primary)]"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs hover:border-[var(--mj-primary)] cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>মুছে ফেলুন</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] py-16 px-6 text-center space-y-2">
          <Clock className="w-8 h-8 mx-auto text-[var(--mj-text-muted)] opacity-60" />
          <p className="text-sm font-medium">কোনো কাজের ইতিহাস পাওয়া যায়নি।</p>
          <p className="text-xs text-[var(--mj-text-muted)]">
            ফাইল আপলোড, নাম পরিবর্তন, নোট লেখা বা খোপ তৈরি করলে এখানে তা দেখা যাবে।
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 divide-y divide-[var(--mj-border)]/70 overflow-hidden">
          {filtered.map((item, idx) => (
            <div
              key={item.id}
              className="mj-stagger-item flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-3.5 hover:bg-[var(--mj-elevated)]/55 transition-colors"
              style={{ '--mj-delay': `${Math.min(320, idx * 35)}ms` } as React.CSSProperties}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-medium truncate">{item.targetName}</div>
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
              <div className="text-xs text-[var(--mj-text-muted)] tabular-nums shrink-0">
                {formatDateTimeBn(item.createdAt)}
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmClear && onClearHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 mj-backdrop-in">
          <div className="mj-modal-in w-full max-w-sm rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl">
            <h2 className="text-base font-semibold">ইতিহাস মুছে ফেলবেন?</h2>
            <p className="text-sm text-[var(--mj-text-muted)]">
              সব কাজের ইতিহাস তালিকা থেকে মুছে যাবে। আপনার ফাইল ও নোটগুলো নিরাপদ থাকবে।
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-sm cursor-pointer"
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
                className="px-4 py-2 rounded-lg bg-[var(--mj-danger)] text-white text-sm font-semibold cursor-pointer"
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

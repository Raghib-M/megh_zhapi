import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], label: 'স্মার্ট খোঁজ ও কমান্ড প্যালেট খুলুন' },
  { keys: ['N'], label: 'নতুন খোপ তৈরি করুন' },
  { keys: ['U'], label: 'ডিভাইস থেকে ফাইল যোগ করুন' },
  { keys: ['L'], label: 'ভল্ট তাৎক্ষণিকভাবে লক করুন' },
  { keys: ['?'], label: 'এই শর্টকাট তালিকা দেখুন' },
  { keys: ['←', '→'], label: 'প্রিভিউতে আগের বা পরের ফাইলে যান' },
  { keys: ['Esc'], label: 'খোলা পর্দা বা প্রিভিউ বন্ধ করুন' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] mj-backdrop-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="কিবোর্ড শর্টকাট"
        onClick={(e) => e.stopPropagation()}
        className="mj-modal-in w-full max-w-md rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-5 h-5 text-[var(--mj-primary)]" />
            <h2 className="text-base font-semibold">কিবোর্ড শর্টকাট</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-1.5 rounded-lg hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-[var(--mj-border)]/70">
          {SHORTCUTS.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="text-[var(--mj-text-muted)]">{item.label}</span>
              <span className="flex items-center gap-1 shrink-0">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-0.5 rounded-md border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-mono text-[var(--mj-text)]"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-[var(--mj-text-muted)] pt-1">
          কোনো লেখার ঘরে (input) টাইপ করার সময় একক অক্ষরের শর্টকাটগুলো বন্ধ থাকে।
        </p>
      </div>
    </div>
  );
};

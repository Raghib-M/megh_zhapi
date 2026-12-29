import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastNotice } from '../types/cloud';

export const ToastStack: React.FC<{
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-20 right-4 md:right-6 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error' || toast.tone === 'warning'
            ? AlertCircle
            : Info;
        const toneColor =
          toast.tone === 'success'
            ? 'text-[var(--mj-secondary)] border-[var(--mj-secondary)]/35'
            : toast.tone === 'error'
            ? 'text-[var(--mj-danger)] border-[var(--mj-danger)]/35'
            : toast.tone === 'warning'
            ? 'text-[var(--mj-accent)] border-[var(--mj-accent)]/35'
            : 'text-[var(--mj-primary)] border-[var(--mj-primary)]/35';
        const barColor =
          toast.tone === 'success'
            ? 'bg-[var(--mj-secondary)]'
            : toast.tone === 'error'
            ? 'bg-[var(--mj-danger)]'
            : toast.tone === 'warning'
            ? 'bg-[var(--mj-accent)]'
            : 'bg-[var(--mj-primary)]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto relative overflow-hidden flex items-start gap-2.5 rounded-[18px] border bg-[var(--mj-sidebar)]/94 backdrop-blur-xl px-4 py-3 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.6)] text-sm mj-toast-slide ${toneColor}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5 mj-check-pop" />
            <div className="flex-1 min-w-0 space-y-2">
              <span className="block text-[var(--mj-text)] leading-snug">{toast.message}</span>
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    onDismiss(toast.id);
                  }}
                  className="inline-flex items-center px-2.5 py-1 rounded-[10px] border border-[var(--mj-primary)]/45 bg-[var(--mj-primary)]/12 text-xs font-semibold text-[var(--mj-primary)] hover:bg-[var(--mj-primary)]/20 transition-colors cursor-pointer"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="বার্তা বন্ধ করুন"
              className="p-0.5 rounded-[10px] hover:bg-[var(--mj-elevated)] text-[var(--mj-text-muted)] cursor-pointer transition-transform hover:scale-110 active:scale-90 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <span
              aria-hidden="true"
              className={`absolute bottom-0 left-0 right-0 h-[2px] opacity-70 mj-toast-timer ${barColor}`}
            />
          </div>
        );
      })}
    </div>
  );
};

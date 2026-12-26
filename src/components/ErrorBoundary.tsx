import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'অপ্রত্যাশিত একটি সমস্যা দেখা দিয়েছে। অনুগ্রহ করে পৃষ্ঠাটি রিলোড করুন।';
    if (error.message.includes('permission-denied') || error.message.includes('insufficient permissions')) {
      readable = 'আপনার অ্যাকাউন্টে এই তথ্য দেখার অনুমতি নেই। সঠিক মালিকের অ্যাকাউন্ট দিয়ে লগইন করুন।';
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error.message);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--mj-bg)] text-[var(--mj-text)]">
          <div className="max-w-md w-full rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[var(--mj-elevated)] border border-[var(--mj-border)] flex items-center justify-center text-[var(--mj-accent)]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold">একটু সমস্যা হয়েছে</h1>
            <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[#0C1220] font-medium text-sm hover:opacity-90 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              পৃষ্ঠা রিলোড করুন
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'sidebar' | 'settings' }> = ({
  variant = 'settings',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <p className="text-sm text-[var(--mj-secondary)]">
          এই ডিভাইসে মেঘঝাঁপি অ্যাপ হিসেবে ইন্সটল করা রয়েছে।
        </p>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'sidebar'
            ? 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] text-[var(--mj-text)] transition cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[var(--mj-primary)] text-[#0C1220] hover:opacity-90 transition cursor-pointer whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>অ্যাপ হিসেবে ইন্সটল করুন</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm border border-[var(--mj-border)] bg-[var(--mj-surface)] hover:bg-[var(--mj-elevated)] text-[var(--mj-text)] transition cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>iPhone/iPad-এ ইন্সটল করুন</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">হোম স্ক্রিনে যোগ করুন</h3>
                <button
                  type="button"
                  aria-label="বন্ধ করুন"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-md hover:bg-[var(--mj-elevated)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-[var(--mj-text-muted)] space-y-2 list-decimal list-inside leading-relaxed">
                <li>Safari ব্রাউজারের নিচে থাকা Share বোতামে ট্যাপ করুন।</li>
                <li>নিচে স্ক্রল করে Add to Home Screen বেছে নিন।</li>
                <li>Add চাপলেই মেঘঝাঁপি অ্যাপ হিসেবে যুক্ত হয়ে যাবে।</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-sm font-medium cursor-pointer"
              >
                বুঝেছি
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <p className="text-sm text-[var(--mj-text-muted)] leading-relaxed">
        ব্রাউজারের ঠিকানা বারের ইন্সটল আইকন অথবা মেনু থেকে &ldquo;Install app&rdquo; বেছে নিয়ে এই ডিভাইসে মেঘঝাঁপি ইন্সটল করা যাবে।
      </p>
    );
  }

  return null;
};

import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[var(--mj-accent)]/40 bg-[var(--mj-surface)] px-3.5 py-2 text-xs text-[var(--mj-text)] shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
      <span>অফলাইন মোড — সংরক্ষিত ইন্টারফেস দেখানো হচ্ছে। ফাইল আপলোড ও ডাউনলোডের জন্য ইন্টারনেট প্রয়োজন।</span>
    </div>
  );
};

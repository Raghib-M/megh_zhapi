import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      style={{ boxShadow: 'var(--mj-elev-2)' }}
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-[10px] border border-[var(--mj-accent)]/40 bg-[var(--mj-surface)] px-3.5 py-2.5 text-xs text-[var(--mj-text)]"
    >
      <WifiOff className="w-4 h-4 text-[var(--mj-accent)] shrink-0" />
      <span>অফলাইন মোড — সংরক্ষিত প্রিয় ফাইলগুলো দেখা ও নামানো যাবে। নতুন আপলোডের জন্য ইন্টারনেট প্রয়োজন।</span>
    </div>
  );
};

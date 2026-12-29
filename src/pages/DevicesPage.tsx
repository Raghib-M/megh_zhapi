import React from 'react';
import { Monitor, ShieldCheck, Smartphone, Tablet, XCircle } from 'lucide-react';
import type { DeviceSession } from '../types/cloud';
import { formatDateTimeBn } from '../utils/formatBn';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface DevicesPageProps {
  devices: DeviceSession[];
  currentDeviceId: string;
  onRevokeDevice: (deviceId: string) => Promise<void>;
}

export const DevicesPage: React.FC<DevicesPageProps> = ({
  devices,
  currentDeviceId,
  onRevokeDevice,
}) => {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="mj-font-display text-3xl sm:text-4xl font-bold leading-tight">আমার ডিভাইস</h1>
        <p className="text-xs sm:text-sm text-[var(--mj-text-muted)]">
          একই অ্যাকাউন্টে কম্পিউটার, মোবাইল বা ট্যাবলেট থেকে একই ব্যক্তিগত আকাশ ব্যবহার করুন।
        </p>
      </div>

      {/* Browser & PWA note */}
      <div className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5 max-w-2xl">
          <ShieldCheck className="w-5 h-5 text-[var(--mj-secondary)] shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <div className="font-semibold">ব্রাউজার ও PWA ভিত্তিক ক্লাউড</div>
            <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
              মেঘঝাঁপি আপনার কম্পিউটারের স্থানীয় ফোল্ডার স্বয়ংক্রিয়ভাবে সিঙ্ক করে না। আপনি এই ওয়েবসাইট বা ইন্সটল করা PWA অ্যাপের মাধ্যমে ফাইল আপলোড করলে তা সব ডিভাইসে সাথে সাথে পাওয়া যাবে।
            </p>
          </div>
        </div>
        <div className="shrink-0">
          <PWAInstallButton variant="settings" />
        </div>
      </div>

      {/* Device session list */}
      <div className="rounded-[24px] border border-[var(--mj-border)] bg-[var(--mj-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--mj-border)]">
          <h2 className="mj-font-display text-base font-bold">সক্রিয় ও পূর্ববর্তী সেশনসমূহ</h2>
        </div>

        {devices.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--mj-text-muted)]">
            কোনো নিবন্ধিত ডিভাইস পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-[var(--mj-border)]/55">
            {devices.map((device, idx) => {
              const Icon =
                device.deviceType === 'mobile'
                  ? Smartphone
                  : device.deviceType === 'tablet'
                  ? Tablet
                  : Monitor;
              const isCurrent = device.id === currentDeviceId;

              return (
                <div
                  key={device.id}
                  className="mj-stagger-item flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 hover:bg-[var(--mj-elevated)]/45 transition-colors"
                  style={{ '--mj-delay': `${Math.min(240, idx * 45)}ms` } as React.CSSProperties}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[var(--mj-panel)] border border-[var(--mj-border)] flex items-center justify-center text-[var(--mj-primary)] shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold truncate">{device.deviceLabel}</span>
                        {isCurrent && (
                          <span className="text-xs font-medium text-[var(--mj-secondary)]">এই ডিভাইস</span>
                        )}
                        {device.revoked && (
                          <span className="text-xs text-[var(--mj-danger)]">বাতিল করা হয়েছে</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--mj-text-muted)] tabular-nums mt-0.5">
                        সর্বশেষ ব্যবহার: {formatDateTimeBn(device.lastSeenAt)}
                      </div>
                    </div>
                  </div>

                  {!isCurrent && !device.revoked && (
                    <button
                      type="button"
                      onClick={() => void onRevokeDevice(device.id)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--mj-danger)]/35 text-[var(--mj-danger)] text-xs hover:bg-[var(--mj-danger)]/10 transition cursor-pointer self-start sm:self-center"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>সেশন বাতিল করুন</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

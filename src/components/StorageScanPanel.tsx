import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  SearchCheck,
} from 'lucide-react';
import type { ToastNotice } from '../types/cloud';
import {
  importOrphanObjectsApi,
  scanStorageAccountApi,
  type StorageAccountItem,
  type StorageScanResultDto,
} from '../services/vaultApi';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';

interface StorageScanPanelProps {
  token: string;
  accounts: StorageAccountItem[];
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
  onVaultChanged?: () => void;
}

export const StorageScanPanel: React.FC<StorageScanPanelProps> = ({
  token,
  accounts,
  onNotify,
  onError,
  onVaultChanged,
}) => {
  const [selectedStorageId, setSelectedStorageId] = useState(accounts[0]?.id || '');
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<StorageScanResultDto | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());

  const activeStorageId = selectedStorageId || accounts[0]?.id || '';

  const handleScan = async () => {
    if (!activeStorageId) return;
    setScanning(true);
    setResult(null);
    setSelectedPaths(new Set());
    try {
      const scan = await scanStorageAccountApi(token, activeStorageId);
      setResult(scan);
      setSelectedPaths(new Set(scan.orphans.map((o) => o.storagePath)));
      onNotify(
        `স্ক্যান সম্পন্ন: ${formatNumberBn(scan.orphans.length)} টি ডেটাবেস-বহির্ভূত ফাইল ও ${formatNumberBn(scan.missingFromStorage.length)} টি অনুপস্থিত রেকর্ড পাওয়া গেছে।`,
        'info'
      );
    } catch (err) {
      onError(err, 'স্টোরেজ স্ক্যান করা যায়নি।');
    } finally {
      setScanning(false);
    }
  };

  const togglePath = (sp: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(sp)) next.delete(sp);
      else next.add(sp);
      return next;
    });
  };

  const handleImport = async () => {
    if (!result || selectedPaths.size === 0) return;
    const items = result.orphans
      .filter((o) => selectedPaths.has(o.storagePath))
      .map((o) => ({
        storagePath: o.storagePath,
        name: o.name,
        size: o.size,
        mimeType: o.mimeType,
      }));
    setImporting(true);
    try {
      const res = await importOrphanObjectsApi(token, result.storageId, items);
      onNotify(
        `${formatNumberBn(res.imported.length)} টি ফাইল ডেটাবেসে ইমপোর্ট হয়েছে।`,
        'success'
      );
      setResult((prev) =>
        prev
          ? {
              ...prev,
              orphans: prev.orphans.filter((o) => !selectedPaths.has(o.storagePath)),
            }
          : null
      );
      setSelectedPaths(new Set());
      onVaultChanged?.();
    } catch (err) {
      onError(err, 'অবশিষ্ট ফাইল ইমপোর্ট করা যায়নি।');
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="mj-font-display text-lg flex items-center gap-2">
            <SearchCheck className="w-5 h-5 text-[var(--mj-accent)]" />
            <span>স্টোরেজ স্ক্যান ও হারানো ফাইল উদ্ধার</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            স্টোরেজে থাকা কিন্তু ডেটাবেসে নেই এমন ফাইল খুঁজে প্রিভিউ ও ইমপোর্ট করুন এবং হারিয়ে যাওয়া রেকর্ডগুলো দেখুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="স্ক্যান করার অ্যাকাউন্ট"
            value={activeStorageId}
            onChange={(e) => setSelectedStorageId(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 text-xs"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={scanning || !activeStorageId}
            onClick={() => void handleScan()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--mj-accent)] text-[#0B1026] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {scanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <SearchCheck className="w-3.5 h-3.5" />
            )}
            <span>স্টোরেজ স্ক্যান করুন</span>
          </button>
        </div>
      </div>

      {result && (
        <div className="space-y-4 text-xs">
          <div className="text-[11px] text-[var(--mj-text-muted)]">
            অ্যাকাউন্ট: <strong className="text-[var(--mj-text)]">{result.accountName}</strong> · স্ক্যান করা অবজেক্ট:{' '}
            <strong>{formatNumberBn(result.scannedObjectCount)}</strong>
            {result.truncated ? ' (প্রথম দিকের সীমার মধ্যে)' : ''}
          </div>

          {/* Orphans found in storage */}
          <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/45 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-[var(--mj-text)]">
                ডেটাবেসে নেই এমন স্টোরেজ ফাইল ({formatNumberBn(result.orphans.length)})
              </h3>
              {result.orphans.length > 0 && (
                <button
                  type="button"
                  disabled={importing || selectedPaths.size === 0}
                  onClick={() => void handleImport()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mj-secondary)] text-[#0B1026] font-semibold cursor-pointer disabled:opacity-45"
                >
                  {importing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>নির্বাচিতগুলো ইমপোর্ট করুন ({formatNumberBn(selectedPaths.size)})</span>
                </button>
              )}
            </div>

            {result.orphans.length === 0 ? (
              <p className="text-[var(--mj-text-muted)] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#5FC9BC]" />
                <span>কোনো অবশিষ্ট (orphan) ফাইল পাওয়া যায়নি।</span>
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--mj-border)]/50">
                {result.orphans.map((o) => (
                  <label
                    key={o.storagePath}
                    className="flex items-center justify-between gap-3 py-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedPaths.has(o.storagePath)}
                        onChange={() => togglePath(o.storagePath)}
                        className="accent-[var(--mj-secondary)] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium truncate">{o.name}</span>
                        <span className="block text-[10px] font-mono text-[var(--mj-text-muted)] truncate">
                          {o.storagePath}
                        </span>
                      </span>
                    </span>
                    <span className="tabular-nums text-[var(--mj-text-muted)] shrink-0">
                      {formatBytesBn(o.size)}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Missing from storage (read-only warning) */}
          <div className="rounded-xl border border-[#F0803C]/35 bg-[#F0803C]/8 p-4 space-y-2.5">
            <h3 className="font-semibold text-[#F0803C] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>স্টোরেজে অনুপস্থিত রেকর্ড ({formatNumberBn(result.missingFromStorage.length)})</span>
            </h3>
            {result.missingCheckNoteBn ? (
              <p className="text-[var(--mj-text-muted)]">{result.missingCheckNoteBn}</p>
            ) : result.missingFromStorage.length === 0 ? (
              <p className="text-[var(--mj-text-muted)]">সব ডেটাবেস রেকর্ডের ফাইল স্টোরেজে অক্ষত আছে।</p>
            ) : (
              <>
                <p className="text-[11px] text-[var(--mj-text-muted)]">
                  নিরাপত্তার জন্য এই রেকর্ডগুলো স্বয়ংক্রিয়ভাবে মোছা হয় না—যাচাই করে সিদ্ধান্ত নিন।
                </p>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#F0803C]/20">
                  {result.missingFromStorage.map((m) => (
                    <div key={m.id} className="py-1.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{m.name}</div>
                        <div className="text-[10px] font-mono text-[var(--mj-text-muted)] truncate">
                          {m.storagePath}
                        </div>
                      </div>
                      <span className="tabular-nums text-[var(--mj-text-muted)] shrink-0">
                        {formatBytesBn(m.size)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

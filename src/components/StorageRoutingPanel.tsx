import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CopyCheck,
  Loader2,
  Plus,
  Route,
  Save,
  Trash2,
} from 'lucide-react';
import type { Folder, ToastNotice } from '../types/cloud';
import {
  fetchStorageRouting,
  saveStorageRouting,
  type FolderBackupRuleItem,
  type RoutingCategory,
  type RoutingRuleItem,
  type StorageAccountItem,
  type UploadRoutingConfigDto,
} from '../services/vaultApi';

interface StorageRoutingPanelProps {
  token: string;
  accounts: StorageAccountItem[];
  folders: Folder[];
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
}

const CATEGORY_OPTIONS: Array<{ value: RoutingCategory; label: string }> = [
  { value: 'any', label: 'যেকোনো ধরন' },
  { value: 'image', label: 'ছবি' },
  { value: 'video', label: 'ভিডিও' },
  { value: 'document', label: 'ডকুমেন্ট / PDF' },
  { value: 'audio', label: 'অডিও' },
  { value: 'archive', label: 'আর্কাইভ (ZIP/RAR)' },
  { value: 'other', label: 'অন্যান্য' },
];

const MB = 1024 * 1024;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const EMPTY_CONFIG: UploadRoutingConfigDto = {
  mode: 'auto',
  manualStorageId: '',
  autoStrategy: 'most_free',
  priorityOrder: [],
  rules: [],
  folderBackups: [],
};

export const StorageRoutingPanel: React.FC<StorageRoutingPanelProps> = ({
  token,
  accounts,
  folders,
  onNotify,
  onError,
}) => {
  const [config, setConfig] = useState<UploadRoutingConfigDto>(EMPTY_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await fetchStorageRouting(token);
      setConfig(cfg);
    } catch (err) {
      onError(err, 'আপলোড রাউটিং নিয়ম লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  // Keep priorityOrder in sync with current account list
  const orderedAccountIds = React.useMemo(() => {
    const existingIds = new Set(accounts.map((a) => a.id));
    const kept = config.priorityOrder.filter((id) => existingIds.has(id));
    const keptSet = new Set(kept);
    const missing = accounts.map((a) => a.id).filter((id) => !keptSet.has(id));
    return [...kept, ...missing];
  }, [accounts, config.priorityOrder]);

  const activeFolders = folders.filter((f) => !f.trashed);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  const movePriority = (index: number, delta: -1 | 1) => {
    const next = [...orderedAccountIds];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setConfig((prev) => ({ ...prev, priorityOrder: next }));
  };

  const addRule = () => {
    const firstAcct = accounts[0]?.id || '';
    if (!firstAcct) return;
    const rule: RoutingRuleItem = {
      id: makeId('rule'),
      label: '',
      enabled: true,
      category: 'image',
      folderId: '',
      minSizeBytes: 0,
      maxSizeBytes: 0,
      targetStorageId: firstAcct,
    };
    setConfig((prev) => ({ ...prev, rules: [...prev.rules, rule] }));
  };

  const updateRule = (id: string, patch: Partial<RoutingRuleItem>) => {
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const removeRule = (id: string) => {
    setConfig((prev) => ({ ...prev, rules: prev.rules.filter((r) => r.id !== id) }));
  };

  const addBackupRule = () => {
    const fallbackTarget = accounts[1]?.id || accounts[0]?.id || '';
    if (!fallbackTarget) return;
    const rule: FolderBackupRuleItem = {
      id: makeId('bkp'),
      folderId: activeFolders[0]?.id || '',
      targetStorageId: fallbackTarget,
      enabled: true,
    };
    setConfig((prev) => ({ ...prev, folderBackups: [...prev.folderBackups, rule] }));
  };

  const updateBackupRule = (id: string, patch: Partial<FolderBackupRuleItem>) => {
    setConfig((prev) => ({
      ...prev,
      folderBackups: prev.folderBackups.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const removeBackupRule = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      folderBackups: prev.folderBackups.filter((b) => b.id !== id),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveStorageRouting(token, {
        ...config,
        priorityOrder: orderedAccountIds,
      });
      setConfig(saved);
      onNotify('আপলোড গন্তব্য ও ব্যাকআপ নিয়ম সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      onError(err, 'রাউটিং নিয়ম সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5">
        <div className="h-28 rounded-xl bg-[var(--mj-bg)]/60 animate-pulse" />
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="mj-font-display text-lg flex items-center gap-2">
            <Route className="w-5 h-5 text-[var(--mj-primary)]" />
            <span>আপলোড গন্তব্য ও স্বয়ংক্রিয় ব্যাকআপ নিয়ম</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            পূর্ণ বা অসুস্থ অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে বাদ দিয়ে ফাইলের ধরন, আকার বা খোপ অনুযায়ী গন্তব্য বেছে নেয়।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-55 shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>নিয়ম সংরক্ষণ করুন</span>
        </button>
      </div>

      {/* Mode & strategy */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="rounded-xl border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/50 p-4 space-y-2.5">
          <span className="font-semibold text-[var(--mj-text)] block">ডিফল্ট আপলোড পদ্ধতি</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, mode: 'auto' }))}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium cursor-pointer transition ${
                config.mode === 'auto'
                  ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/15 text-[var(--mj-primary)]'
                  : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
              }`}
            >
              স্বয়ংক্রিয় (Auto)
            </button>
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, mode: 'manual' }))}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium cursor-pointer transition ${
                config.mode === 'manual'
                  ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/15 text-[var(--mj-primary)]'
                  : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
              }`}
            >
              নির্ধারিত অ্যাকাউন্ট
            </button>
          </div>

          {config.mode === 'manual' && (
            <label className="block space-y-1 pt-1">
              <span className="text-[11px] text-[var(--mj-text-muted)]">কোন অ্যাকাউন্টে আপলোড হবে</span>
              <select
                value={config.manualStorageId}
                onChange={(e) => setConfig((p) => ({ ...p, manualStorageId: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-3 text-xs"
              >
                <option value="">নির্বাচন করুন...</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.status === 'connected' ? 'সংযুক্ত' : a.status})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="rounded-xl border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/50 p-4 space-y-2.5">
          <span className="font-semibold text-[var(--mj-text)] block">স্বয়ংক্রিয় নির্বাচন কৌশল</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, autoStrategy: 'most_free' }))}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium cursor-pointer transition ${
                config.autoStrategy === 'most_free'
                  ? 'border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/15 text-[var(--mj-secondary)]'
                  : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
              }`}
            >
              সর্বাধিক ফাঁকা জায়গা
            </button>
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, autoStrategy: 'priority_order' }))}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium cursor-pointer transition ${
                config.autoStrategy === 'priority_order'
                  ? 'border-[var(--mj-secondary)] bg-[var(--mj-secondary)]/15 text-[var(--mj-secondary)]'
                  : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
              }`}
            >
              নির্ধারিত ক্রম
            </button>
          </div>

          {config.autoStrategy === 'priority_order' && orderedAccountIds.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {orderedAccountIds.map((id, idx) => {
                const acct = accountMap.get(id);
                if (!acct) return null;
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--mj-border)]/60 bg-[var(--mj-surface)] px-2.5 py-1.5"
                  >
                    <span className="truncate">
                      {idx + 1}. {acct.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`${acct.name} উপরে নিন`}
                        disabled={idx === 0}
                        onClick={() => movePriority(idx, -1)}
                        className="p-1 rounded hover:bg-[var(--mj-elevated)] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${acct.name} নিচে নিন`}
                        disabled={idx === orderedAccountIds.length - 1}
                        onClick={() => movePriority(idx, 1)}
                        className="p-1 rounded hover:bg-[var(--mj-elevated)] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Routing Rules by Type, Size, or Folder */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--mj-text)]">
            ধরন, আকার ও খোপ অনুযায়ী নিয়ম ({config.rules.length})
          </h3>
          <button
            type="button"
            disabled={accounts.length === 0}
            onClick={addRule}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs hover:border-[var(--mj-primary)] cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>নতুন নিয়ম</span>
          </button>
        </div>

        {config.rules.length === 0 ? (
          <p className="text-xs text-[var(--mj-text-muted)] rounded-xl border border-dashed border-[var(--mj-border)] px-4 py-3">
            কোনো বিশেষ নিয়ম নেই—সব আপলোড উপরের ডিফল্ট পদ্ধতি মেনে চলবে।
          </p>
        ) : (
          <div className="space-y-2.5">
            {config.rules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/45 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs items-center"
              >
                <input
                  type="text"
                  value={rule.label}
                  onChange={(e) => updateRule(rule.id, { label: e.target.value })}
                  placeholder="নিয়মের নাম (ঐচ্ছিক)"
                  className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2.5"
                />
                <select
                  aria-label="ফাইলের ধরন"
                  value={rule.category}
                  onChange={(e) => updateRule(rule.id, { category: e.target.value as RoutingCategory })}
                  className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="খোপ"
                  value={rule.folderId}
                  onChange={(e) => updateRule(rule.id, { folderId: e.target.value })}
                  className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2"
                >
                  <option value="">যেকোনো খোপ</option>
                  {activeFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  step={1}
                  aria-label="সর্বনিম্ন আকার (MB)"
                  value={rule.minSizeBytes > 0 ? Math.round(rule.minSizeBytes / MB) : ''}
                  onChange={(e) =>
                    updateRule(rule.id, {
                      minSizeBytes: Math.max(0, Number(e.target.value || 0)) * MB,
                    })
                  }
                  placeholder="ন্যূনতম MB"
                  className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2.5 tabular-nums"
                />
                <select
                  aria-label="গন্তব্য অ্যাকাউন্ট"
                  value={rule.targetStorageId}
                  onChange={(e) => updateRule(rule.id, { targetStorageId: e.target.value })}
                  className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-end gap-2">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                      className="accent-[var(--mj-primary)]"
                    />
                    <span>চালু</span>
                  </label>
                  <button
                    type="button"
                    aria-label="নিয়ম মুছুন"
                    onClick={() => removeRule(rule.id)}
                    className="p-1.5 rounded-lg text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optional Backup Copy Rules */}
      <div className="space-y-3 pt-2 border-t border-[var(--mj-border)]/60">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[var(--mj-text)] flex items-center gap-1.5">
              <CopyCheck className="w-4 h-4 text-[var(--mj-secondary)]" />
              <span>খোপের ঐচ্ছিক দ্বিতীয় ব্যাকআপ কপি ({config.folderBackups.length})</span>
            </h3>
            <p className="text-[11px] text-[var(--mj-text-muted)]">
              নির্বাচিত খোপের ফাইলের অতিরিক্ত কপি দ্বিতীয় অ্যাকাউন্টে রাখতে নির্ধারণ করুন।
            </p>
          </div>
          <button
            type="button"
            disabled={accounts.length < 2}
            onClick={addBackupRule}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs hover:border-[var(--mj-secondary)] cursor-pointer disabled:opacity-45 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ব্যাকআপ নিয়ম</span>
          </button>
        </div>

        {config.folderBackups.map((bkp) => (
          <div
            key={bkp.id}
            className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/45 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs items-center"
          >
            <select
              aria-label="ব্যাকআপ খোপ"
              value={bkp.folderId}
              onChange={(e) => updateBackupRule(bkp.id, { folderId: e.target.value })}
              className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2"
            >
              <option value="">সব খোপ / মূল ঝাঁপি</option>
              {activeFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              aria-label="ব্যাকআপ গন্তব্য অ্যাকাউন্ট"
              value={bkp.targetStorageId}
              onChange={(e) => updateBackupRule(bkp.id, { targetStorageId: e.target.value })}
              className="min-h-[36px] rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] px-2"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  → {a.name}
                </option>
              ))}
            </select>
            <div className="flex items-center justify-end gap-2">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bkp.enabled}
                  onChange={(e) => updateBackupRule(bkp.id, { enabled: e.target.checked })}
                  className="accent-[var(--mj-secondary)]"
                />
                <span>চালু</span>
              </label>
              <button
                type="button"
                aria-label="ব্যাকআপ নিয়ম মুছুন"
                onClick={() => removeBackupRule(bkp.id)}
                className="p-1.5 rounded-lg text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

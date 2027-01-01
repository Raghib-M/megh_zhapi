import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  HardDrive,
  Info,
  KeyRound,
  Layers,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EnvPoolStatus,
  FileItem,
  Folder,
  PoolRoutingRule,
  StoragePool,
  StoragePoolProvider,
  StorageStats,
  ToastNotice,
} from '../types/cloud';
import {
  createStoragePool,
  deleteStoragePool,
  fetchStoragePools,
  updateStoragePool,
  type PrimaryPoolInfo,
  type StorageAccountItem,
} from '../services/vaultApi';
import {
  buildEnvSnippet,
  computeCombinedCapacity,
  computeFreeComboGb,
  getProviderMeta,
  isSafeExternalUrl,
  ROUTING_RULE_LABELS,
  STORAGE_PROVIDERS,
} from '../utils/storageHubHelpers';
import { formatBytesBn, formatNumberBn, formatPercentBn } from '../utils/formatBn';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { AnimatedText } from '../components/AnimatedText';
import { CloudTopologyMap } from '../components/CloudTopologyMap';
import { StorageAccountsPanel } from '../components/StorageAccountsPanel';
import { MegaExperimentalPanel } from '../components/MegaExperimentalPanel';
import { StorageRoutingPanel } from '../components/StorageRoutingPanel';
import { TransferJobsPanel } from '../components/TransferJobsPanel';
import { StorageScanPanel } from '../components/StorageScanPanel';

const CloudTopology3D = React.lazy(() =>
  import('../components/three/CloudTopology3D').then((m) => ({ default: m.CloudTopology3D }))
);

interface StorageHubPageProps {
  token: string;
  stats: StorageStats;
  files?: FileItem[];
  folders?: Folder[];
  onVaultChanged?: () => void;
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
}

const GB = 1024 * 1024 * 1024;
const ROUTING_KEYS: PoolRoutingRule[] = ['all', 'image', 'video', 'document', 'audio', 'archive', 'backup'];

interface PoolFormState {
  name: string;
  provider: StoragePoolProvider;
  quotaGb: string;
  envPrefix: string;
  bucketName: string;
  endpointHost: string;
  externalUrl: string;
  routingRule: PoolRoutingRule;
  notes: string;
}

function emptyForm(provider: StoragePoolProvider = 'backblaze_b2'): PoolFormState {
  const meta = getProviderMeta(provider);
  return {
    name: provider === 'backblaze_b2' ? 'Backblaze B2 #2' : meta.shortLabel,
    provider,
    quotaGb: String(meta.freeQuotaGb),
    envPrefix: meta.envPrefixHint || '',
    bucketName: '',
    endpointHost: '',
    externalUrl: '',
    routingRule: 'backup',
    notes: '',
  };
}

export const StorageHubPage: React.FC<StorageHubPageProps> = ({
  token,
  stats,
  files = [],
  folders = [],
  onVaultChanged,
  onNotify,
  onError,
}) => {
  const [pools, setPools] = useState<StoragePool[]>([]);
  const [connectedAccounts, setConnectedAccounts] = useState<StorageAccountItem[]>([]);
  const [envPools, setEnvPools] = useState<EnvPoolStatus[]>([]);
  const [primaryPool, setPrimaryPool] = useState<PrimaryPoolInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPool, setEditingPool] = useState<StoragePool | null>(null);
  const [form, setForm] = useState<PoolFormState>(() => emptyForm('backblaze_b2'));

  const [snippetPool, setSnippetPool] = useState<{ prefix: string; provider: StoragePoolProvider; name: string } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Interactive free cloud combo planner state
  const [combo, setCombo] = useState({
    b2Accounts: 2,
    googleDriveAccounts: 1,
    megaAccounts: 1,
    r2Accounts: 0,
    protonAccounts: 1,
    mediafireAccounts: 0,
  });

  const loadPools = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchStoragePools(token);
      setPools(data.pools);
      setEnvPools(data.envPools);
      setPrimaryPool(data.primaryPool);
    } catch (err) {
      onError(err, 'স্টোরেজ পুলের তথ্য লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void loadPools();
  }, [loadPools]);

  const capacity = useMemo(
    () => computeCombinedCapacity(primaryPool?.quotaBytes || stats.quotaBytes, pools, envPools),
    [primaryPool?.quotaBytes, stats.quotaBytes, pools, envPools]
  );

  const envConfiguredMap = useMemo(() => {
    const map = new Map<string, EnvPoolStatus>();
    for (const ep of envPools) map.set(ep.prefix.toUpperCase(), ep);
    return map;
  }, [envPools]);

  const comboTotalGb = useMemo(() => computeFreeComboGb(combo), [combo]);
  const comboSegments = useMemo(
    () => [
      { label: 'Backblaze B2', gb: combo.b2Accounts * 10, color: '#7FA5F8' },
      { label: 'Google Drive', gb: combo.googleDriveAccounts * 15, color: '#4FD1B8' },
      { label: 'MEGA', gb: combo.megaAccounts * 20, color: '#E58A9E' },
      { label: 'Cloudflare R2', gb: combo.r2Accounts * 10, color: '#E6C17A' },
      { label: 'Proton Drive', gb: combo.protonAccounts * 5, color: '#B998F7' },
      { label: 'MediaFire', gb: combo.mediafireAccounts * 10, color: '#8C99B2' },
    ].filter((s) => s.gb > 0),
    [combo]
  );

  const openAddModal = (provider: StoragePoolProvider = 'backblaze_b2') => {
    setEditingPool(null);
    const meta = getProviderMeta(provider);
    const existingSame = pools.filter((p) => p.provider === provider).length;
    setForm({
      ...emptyForm(provider),
      name:
        provider === 'backblaze_b2'
          ? `Backblaze B2 #${existingSame + 2}`
          : existingSame > 0
            ? `${meta.shortLabel} #${existingSame + 1}`
            : meta.shortLabel,
      envPrefix:
        provider === 'backblaze_b2'
          ? `B2_POOL_${Math.min(5, existingSame + 2)}`
          : meta.envPrefixHint || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (pool: StoragePool) => {
    setEditingPool(pool);
    setForm({
      name: pool.name,
      provider: pool.provider,
      quotaGb: String(Math.max(1, Math.round((pool.quotaBytes / GB) * 10) / 10)),
      envPrefix: pool.envPrefix || '',
      bucketName: pool.bucketName || '',
      endpointHost: pool.endpointHost || '',
      externalUrl: pool.externalUrl || '',
      routingRule: pool.routingRule,
      notes: pool.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      onNotify('স্টোরেজ পুলের একটি নাম লিখুন।', 'warning');
      return;
    }
    const quotaNum = Number(form.quotaGb);
    if (!Number.isFinite(quotaNum) || quotaNum <= 0) {
      onNotify('সঠিক কোটা পরিমাণ (GB) লিখুন।', 'warning');
      return;
    }
    const rawUrl = form.externalUrl.trim();
    if (rawUrl && !isSafeExternalUrl(rawUrl)) {
      onNotify('শুধুমাত্র নিরাপদ https:// বা http:// লিংক দেওয়া যাবে।', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        provider: form.provider,
        quotaBytes: Math.round(quotaNum * GB),
        envPrefix: form.envPrefix.trim() || undefined,
        bucketName: form.bucketName.trim() || undefined,
        endpointHost: form.endpointHost.trim() || undefined,
        externalUrl: rawUrl || undefined,
        routingRule: form.routingRule,
        notes: form.notes.trim() || undefined,
      };
      if (editingPool) {
        const updated = await updateStoragePool(token, editingPool.id, payload);
        setPools((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        onNotify(`"${updated.name}" পুল হালনাগাদ হয়েছে।`, 'success');
      } else {
        const created = await createStoragePool(token, payload);
        setPools((prev) => [created, ...prev]);
        onNotify(`"${created.name}" পুল যুক্ত হয়েছে।`, 'success');
      }
      setModalOpen(false);
    } catch (err) {
      onError(err, 'স্টোরেজ পুল সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (pool: StoragePool) => {
    try {
      const updated = await updateStoragePool(token, pool.id, { enabled: !pool.enabled });
      setPools((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      onNotify(updated.enabled ? `"${updated.name}" সক্রিয় করা হয়েছে।` : `"${updated.name}" স্থগিত করা হয়েছে।`, 'info');
    } catch (err) {
      onError(err, 'পুলের অবস্থা বদলানো যায়নি।');
    }
  };

  const handleDeletePool = async (pool: StoragePool) => {
    try {
      await deleteStoragePool(token, pool.id);
      setPools((prev) => prev.filter((p) => p.id !== pool.id));
      onNotify(`"${pool.name}" পুল সরানো হয়েছে।`, 'info');
    } catch (err) {
      onError(err, 'পুল সরানো যায়নি।');
    }
  };

  const handleCopySnippet = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSnippet(true);
      onNotify('এনভায়রনমেন্ট ভ্যারিয়েবল নমুনা কপি করা হয়েছে।', 'success');
      window.setTimeout(() => setCopiedSnippet(false), 2200);
    } catch {
      onNotify('কপি করা যায়নি। ম্যানুয়ালি সিলেক্ট করে কপি করুন।', 'warning');
    }
  };

  const activeFormMeta = getProviderMeta(form.provider);
  const configuredEnvCount = envPools.filter((e) => e.configured).length;

  return (
    <div className="space-y-7 mj-page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="mj-font-display text-2xl sm:text-3xl leading-tight">
            <AnimatedText mode="ink" text="স্টোরেজ পুল ও ক্লাউড সংযোগ" staggerMs={45} />
          </h1>
          <p className="text-sm text-[var(--mj-text-muted)] mt-0.5 max-w-2xl">
            একাধিক Backblaze B2, Google Drive, MEGA, Proton Drive বা নিজস্ব S3/WebDAV স্টোরেজ এক জায়গা থেকে পরিকল্পনা ও পরিচালনা করুন।
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadPools()}
            disabled={loading}
            aria-label="তথ্য রিফ্রেশ করুন"
            className="p-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/50 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openAddModal('backblaze_b2')}
            className="mj-btn-sheen inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>নতুন পুল যোগ করুন</span>
          </button>
        </div>
      </div>

      {/* Phase 2 Storage Core: Real Encrypted Accounts */}
      <StorageAccountsPanel
        token={token}
        onNotify={onNotify}
        onError={onError}
        onAccountsChange={(list) => setConnectedAccounts(list)}
      />

      {/* Phase 6: Upload Routing & Backup Rules */}
      <StorageRoutingPanel
        token={token}
        accounts={connectedAccounts}
        folders={folders}
        onNotify={onNotify}
        onError={onError}
      />

      {/* Phase 6: Resumable Cross-Account Transfer Jobs */}
      <TransferJobsPanel
        token={token}
        accounts={connectedAccounts}
        files={files}
        onNotify={onNotify}
        onError={onError}
        onVaultChanged={onVaultChanged}
      />

      {/* Phase 6: Storage Scanner & Orphan Recovery */}
      <StorageScanPanel
        token={token}
        accounts={connectedAccounts}
        onNotify={onNotify}
        onError={onError}
        onVaultChanged={onVaultChanged}
      />

      {/* Combined Capacity Visualizer */}
      <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-[var(--mj-text-muted)] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
              <span>সম্মিলিত স্টোরেজ ক্ষমতা</span>
            </div>
            <div className="text-3xl font-bold tabular-nums tracking-tight">
              <AnimatedCounter value={capacity.totalCombinedBytes} format={formatBytesBn} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 text-left md:text-right">
            <div>
              <div className="text-[11px] text-[var(--mj-text-muted)]">প্রাথমিক সক্রিয়</div>
              <div className="text-sm sm:text-base font-semibold tabular-nums text-[var(--mj-primary)]">
                {formatBytesBn(capacity.primaryQuotaBytes)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--mj-text-muted)]">সার্ভার সংযুক্ত</div>
              <div className="text-sm sm:text-base font-semibold tabular-nums text-[var(--mj-secondary)]">
                {formatBytesBn(capacity.extraConfiguredBytes)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--mj-text-muted)]">লিংক / পরিকল্পিত</div>
              <div className="text-sm sm:text-base font-semibold tabular-nums text-[var(--mj-accent)]">
                {formatBytesBn(capacity.plannedExternalBytes)}
              </div>
            </div>
          </div>
        </div>

        {/* Stacked Pool Capacity Bar */}
        <div className="space-y-2">
          <div className="h-5 w-full rounded-xl bg-[var(--mj-bg)] p-0.5 flex gap-1 overflow-hidden border border-[var(--mj-border)]/70">
            <div
              className="h-full rounded-md bg-[var(--mj-primary)] transition-all duration-500"
              style={{
                width: `${Math.max(6, (capacity.primaryQuotaBytes / Math.max(1, capacity.totalCombinedBytes)) * 100)}%`,
              }}
              title={`প্রাথমিক ভল্ট: ${formatBytesBn(capacity.primaryQuotaBytes)}`}
            />
            {pools
              .filter((p) => p.enabled)
              .map((p) => {
                const meta = getProviderMeta(p.provider);
                const pct = Math.max(3, (p.quotaBytes / Math.max(1, capacity.totalCombinedBytes)) * 100);
                return (
                  <div
                    key={p.id}
                    style={{ width: `${pct}%`, backgroundColor: meta.color }}
                    className="h-full rounded-md opacity-90 transition-all duration-500"
                    title={`${p.name}: ${formatBytesBn(p.quotaBytes)}`}
                  />
                );
              })}
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)] tabular-nums flex-wrap gap-2">
            <span>মোট সক্রিয় পুল: {formatNumberBn(capacity.totalPoolCount)} টি (সার্ভারে প্রস্তুত: {formatNumberBn(capacity.activePoolCount)} টি)</span>
            <span>প্রাথমিক ভল্টে ব্যবহৃত: {formatBytesBn(stats.usedBytes)} ({formatPercentBn(stats.usagePercent)})</span>
          </div>
        </div>
      </section>

      {/* Interactive 3D Multi-Cloud Topology Map */}
      <React.Suspense
        fallback={
          <CloudTopologyMap
            primaryQuotaBytes={primaryPool?.quotaBytes || stats.quotaBytes}
            primaryUsedBytes={stats.usedBytes}
            primaryBackend={primaryPool?.backend || 'local'}
            primaryBucketName={primaryPool?.bucketName}
            pools={pools}
            envPools={envPools}
            onSelectPool={(pool) => openEditModal(pool)}
            onSelectEnvSlot={(ep) =>
              setSnippetPool({
                prefix: ep.prefix,
                provider: ep.provider,
                name: `${getProviderMeta(ep.provider).shortLabel} (${ep.prefix})`,
              })
            }
            onAddPool={() => openAddModal('backblaze_b2')}
          />
        }
      >
        <CloudTopology3D
          primaryQuotaBytes={primaryPool?.quotaBytes || stats.quotaBytes}
          primaryUsedBytes={stats.usedBytes}
          primaryBackend={primaryPool?.backend || 'local'}
          primaryBucketName={primaryPool?.bucketName}
          pools={pools}
          envPools={envPools}
          onSelectPool={(pool) => openEditModal(pool)}
          onSelectEnvSlot={(ep) =>
            setSnippetPool({
              prefix: ep.prefix,
              provider: ep.provider,
              name: `${getProviderMeta(ep.provider).shortLabel} (${ep.prefix})`,
            })
          }
          onAddPool={() => openAddModal('backblaze_b2')}
        />
      </React.Suspense>

      {/* Primary Pool Live Card + Server Env Discovery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-2xl border border-[var(--mj-primary)]/40 bg-[var(--mj-surface)]/95 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[var(--mj-primary)]/15 border border-[var(--mj-primary)]/30 flex items-center justify-center text-[var(--mj-primary)] shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold truncate">
                  প্রাথমিক ভল্ট পুল (Backblaze B2)
                </h2>
                <p className="text-xs text-[var(--mj-text-muted)] truncate">
                  {primaryPool?.backend === 'b2'
                    ? `সরাসরি সংযুক্ত বাকেট: ${primaryPool.bucketName}`
                    : 'স্থানীয় প্রিভিউ স্টোরেজ সক্রিয় (ডিপ্লয় করলে Backblaze B2 চালু হবে)'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mj-secondary)] shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>মূল পুল</span>
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span>ব্যবহৃত: {formatBytesBn(stats.usedBytes)}</span>
              <span className="text-[var(--mj-text-muted)]">
                কোটা: {formatBytesBn(primaryPool?.quotaBytes || stats.quotaBytes)}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--mj-primary)] transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(stats.usedBytes > 0 ? 1 : 0, stats.usagePercent))}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--mj-text-muted)] pt-1 border-t border-[var(--mj-border)]/60">
            <span>সকল নতুন ফাইল আপলোড এখন এই পুলে সংরক্ষিত হচ্ছে।</span>
            <span className="tabular-nums shrink-0">{formatNumberBn(stats.totalFiles)} ফাইল</span>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--mj-accent)]" />
              <span>অতিরিক্ত সার্ভার স্লট</span>
            </h2>
            <span className="text-xs text-[var(--mj-text-muted)] tabular-nums">
              {formatNumberBn(configuredEnvCount)} / {formatNumberBn(envPools.length)} চালু
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {envPools.map((ep) => (
              <button
                key={ep.prefix}
                type="button"
                onClick={() =>
                  setSnippetPool({
                    prefix: ep.prefix,
                    provider: ep.provider,
                    name: `${getProviderMeta(ep.provider).shortLabel} (${ep.prefix})`,
                  })
                }
                className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                  ep.configured
                    ? 'border-[var(--mj-secondary)]/50 bg-[var(--mj-secondary)]/10'
                    : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/60 hover:border-[var(--mj-primary)]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-xs font-mono font-medium">
                  <span className="truncate">{ep.prefix}</span>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      ep.configured ? 'bg-[var(--mj-secondary)]' : 'bg-[var(--mj-text-muted)]/40'
                    }`}
                  />
                </div>
                <div className="text-[10px] text-[var(--mj-text-muted)] mt-0.5 truncate">
                  {ep.configured ? ep.bucketName || 'সংযুক্ত' : 'সেটআপ নির্দেশিকা'}
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Connected / Planned Pools List */}
      <section className="space-y-3.5">
        {/* Experimental browser-only MEGA free account panel + Proton Drive link-only notice */}
        <MegaExperimentalPanel
          onNotify={onNotify}
          onSaveAsLinkPool={() => openAddModal('mega')}
        />

        <div className="flex items-center justify-between gap-2">
          <h2 className="mj-font-display text-lg">আপনার যুক্ত করা স্টোরেজ পুল ({formatNumberBn(pools.length)})</h2>
          <span className="text-xs text-[var(--mj-text-muted)]">এখানে যোগ, সম্পাদনা, সক্রিয়/স্থগিত ও মুছতে পারবেন</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="h-36 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
            <div className="h-36 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
          </div>
        ) : pools.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)]/70 p-8 text-center space-y-3">
            <Cloud className="w-8 h-8 text-[var(--mj-primary)]/70 mx-auto" />
            <div className="text-sm font-medium">এখনও কোনো অতিরিক্ত স্টোরেজ পুল যুক্ত করা হয়নি</div>
            <p className="text-xs text-[var(--mj-text-muted)] max-w-md mx-auto">
              দ্বিতীয় Backblaze B2 অ্যাকাউন্ট, Google Drive (১৫ জিবি), MEGA (২০ জিবি) বা Proton Drive (৫ জিবি) যুক্ত করে আপনার জায়গা সহজেই বাড়িয়ে নিন।
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openAddModal('backblaze_b2')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Backblaze B2 #2</span>
              </button>
              <button
                type="button"
                onClick={() => openAddModal('google_drive')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-medium hover:border-[var(--mj-secondary)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--mj-secondary)]" />
                <span>Google Drive</span>
              </button>
              <button
                type="button"
                onClick={() => openAddModal('mega')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-elevated)] text-xs font-medium hover:border-[var(--mj-primary)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--mj-accent)]" />
                <span>MEGA (২০ জিবি)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pools.map((pool) => {
              const meta = getProviderMeta(pool.provider);
              const envMatch = pool.envPrefix ? envConfiguredMap.get(pool.envPrefix.toUpperCase()) : undefined;
              const isServerReady = Boolean(envMatch?.configured);
              const hasSafeLink = isSafeExternalUrl(pool.externalUrl);

              return (
                <article
                  key={pool.id}
                  className={`mj-card-lively rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${
                    pool.enabled
                      ? 'border-[var(--mj-border)] bg-[var(--mj-surface)]/95'
                      : 'border-[var(--mj-border)]/50 bg-[var(--mj-surface)]/50 opacity-75'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3 h-10 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold truncate">{pool.name}</h3>
                          <div className="text-xs text-[var(--mj-text-muted)] truncate">
                            {meta.shortLabel} · {ROUTING_RULE_LABELS[pool.routingRule]}
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-semibold tabular-nums shrink-0" style={{ color: meta.color }}>
                        {formatBytesBn(pool.quotaBytes)}
                      </span>
                    </div>

                    <div className="text-[11px] space-y-1 text-[var(--mj-text-muted)]">
                      {isServerReady ? (
                        <div className="text-[var(--mj-secondary)] font-medium flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>সার্ভার ভ্যারিয়েবল ({pool.envPrefix}) সংযুক্ত</span>
                        </div>
                      ) : meta.s3Compatible ? (
                        <div className="flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 text-[var(--mj-accent)] shrink-0" />
                          <span>
                            {pool.envPrefix ? `${pool.envPrefix} কী সার্ভারে যোগ বাকি` : 'S3 কী সেটআপ নির্দেশিকা দেখুন'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Cloud className="w-3.5 h-3.5 shrink-0" />
                          <span>বাহ্যিক ক্লাউড পুল ও ব্যাকআপ লিংক</span>
                        </div>
                      )}
                      {pool.bucketName && <div className="font-mono text-[10px] truncate">বাকেট: {pool.bucketName}</div>}
                      {pool.notes && <p className="line-clamp-2 text-[var(--mj-text-muted)]">{pool.notes}</p>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--mj-border)]/60">
                    <div className="flex items-center gap-1.5">
                      {hasSafeLink && (
                        <a
                          href={pool.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-[11px] font-medium hover:border-[var(--mj-primary)] transition"
                        >
                          <span>খুলুন</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {meta.s3Compatible && (
                        <button
                          type="button"
                          onClick={() =>
                            setSnippetPool({
                              prefix: pool.envPrefix || meta.envPrefixHint || 'B2_POOL_2',
                              provider: pool.provider,
                              name: pool.name,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[var(--mj-elevated)] border border-[var(--mj-border)] text-[11px] font-medium hover:border-[var(--mj-accent)] transition cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-[var(--mj-accent)]" />
                          <span>কী নমুনা</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(pool)}
                        title={pool.enabled ? 'স্থগিত করুন' : 'সক্রিয় করুন'}
                        aria-label={pool.enabled ? `${pool.name} স্থগিত করুন` : `${pool.name} সক্রিয় করুন`}
                        className={`p-1.5 rounded-md transition cursor-pointer ${
                          pool.enabled
                            ? 'text-[var(--mj-secondary)] hover:bg-[var(--mj-secondary)]/10'
                            : 'text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(pool)}
                        title="সম্পাদনা করুন"
                        aria-label={`${pool.name} সম্পাদনা করুন`}
                        className="p-1.5 rounded-md text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePool(pool)}
                        title="মুছে ফেলুন"
                        aria-label={`${pool.name} মুছে ফেলুন`}
                        className="p-1.5 rounded-md text-[var(--mj-text-muted)] hover:text-[var(--mj-danger)] hover:bg-[var(--mj-danger)]/10 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Interactive Free Cloud Combo Capacity Planner */}
      <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="mj-font-display text-lg flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--mj-secondary)]" />
              <span>বিনামূল্যে ক্লাউড কম্বো ক্যালকুলেটর</span>
            </h2>
            <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
              কোনো ডুয়াল-কারেন্সি কার্ড ছাড়াই একাধিক ফ্রি অ্যাকাউন্ট মিলিয়ে মোট কত জিবি পাবেন তা হিসাব করুন।
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-[11px] text-[var(--mj-text-muted)]">সম্ভাব্য মোট ফ্রি জায়গা</div>
            <div className="text-2xl font-bold tabular-nums text-[var(--mj-secondary)]">
              {formatNumberBn(comboTotalGb)} জিবি
            </div>
          </div>
        </div>

        <div className="h-4 w-full rounded-xl bg-[var(--mj-bg)] p-0.5 flex gap-1 overflow-hidden">
          {comboSegments.map((seg) => (
            <div
              key={seg.label}
              style={{
                width: `${Math.max(2, (seg.gb / Math.max(1, comboTotalGb)) * 100)}%`,
                backgroundColor: seg.color,
              }}
              title={`${seg.label}: ${seg.gb} GB`}
              className="h-full rounded-md transition-all duration-300"
            />
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { key: 'b2Accounts' as const, label: 'Backblaze B2 (১০ জিবি/টি)', note: 'কার্ড লাগে না', max: 6, unit: 10, color: '#7FA5F8' },
            { key: 'googleDriveAccounts' as const, label: 'Google Drive (১৫ জিবি/টি)', note: 'কার্ড লাগে না', max: 5, unit: 15, color: '#4FD1B8' },
            { key: 'megaAccounts' as const, label: 'MEGA (২০ জিবি/টি)', note: 'কার্ড লাগে না', max: 4, unit: 20, color: '#E58A9E' },
            { key: 'protonAccounts' as const, label: 'Proton Drive (৫ জিবি/টি)', note: 'কার্ড লাগে না', max: 4, unit: 5, color: '#B998F7' },
            { key: 'mediafireAccounts' as const, label: 'MediaFire (১০ জিবি/টি)', note: 'কার্ড লাগে না', max: 4, unit: 10, color: '#8C99B2' },
            { key: 'r2Accounts' as const, label: 'Cloudflare R2 (১০ জিবি/টি)', note: 'কার্ড প্রয়োজন', max: 3, unit: 10, color: '#E6C17A' },
          ].map((item) => {
            const count = combo[item.key];
            return (
              <label key={item.key} className="block space-y-2 rounded-xl border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/50 p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span>{item.label}</span>
                  </span>
                  <span className="tabular-nums font-semibold" style={{ color: item.color }}>
                    {formatNumberBn(count)} টি ({formatNumberBn(count * item.unit)} জিবি)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={item.max}
                  step={1}
                  value={count}
                  onChange={(e) => setCombo((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))}
                  className="w-full accent-[var(--mj-primary)] cursor-pointer"
                />
                <div className="text-[10px] text-[var(--mj-text-muted)]">{item.note}</div>
              </label>
            );
          })}
        </div>
      </section>

      {/* Supported Provider Gallery */}
      <section className="space-y-3.5">
        <div>
          <h2 className="mj-font-display text-lg">যেইসব ক্লাউড সার্ভিস যুক্ত করা যাবে</h2>
          <p className="text-xs text-[var(--mj-text-muted)]">
            বাংলাদেশ থেকে কার্ড ছাড়া ও কার্ডসহ জনপ্রিয় সব স্টোরেজ বিকল্প — ক্লিক করে সরাসরি যোগ করুন।
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STORAGE_PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => openAddModal(p.id)}
              className="mj-card-lively text-left rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 hover:border-[var(--mj-primary)]/60 p-4 space-y-2.5 cursor-pointer flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="text-sm font-semibold truncate">{p.shortLabel}</span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums shrink-0" style={{ color: p.color }}>
                    ~{formatNumberBn(p.freeQuotaGb)} জিবি ফ্রি
                  </span>
                </div>
                <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">{p.description}</p>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2 border-t border-[var(--mj-border)]/50 text-[var(--mj-text-muted)]">
                <span>
                  {p.cardFree ? 'কার্ড ছাড়াই ফ্রি' : 'ডুয়াল-কারেন্সি কার্ড লাগে'}
                  {p.s3Compatible ? ' · S3 API' : ' · লিংক/ব্যাকআপ'}
                </span>
                <span className="text-[var(--mj-primary)] font-medium inline-flex items-center gap-0.5">
                  <Plus className="w-3 h-3" /> যুক্ত করুন
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Add / Edit Pool Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingPool ? 'স্টোরেজ পুল সম্পাদনা' : 'নতুন স্টোরেজ পুল যোগ'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-elevated)] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[var(--mj-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[var(--mj-primary)]" />
                <h2 className="text-base font-semibold">
                  {editingPool ? 'স্টোরেজ পুল সম্পাদনা করুন' : 'নতুন স্টোরেজ পুল যোগ করুন'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--mj-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--mj-text-muted)]">প্রোভাইডার</span>
                  <select
                    value={form.provider}
                    onChange={(e) => {
                      const next = e.target.value as StoragePoolProvider;
                      const meta = getProviderMeta(next);
                      setForm((prev) => ({
                        ...prev,
                        provider: next,
                        quotaGb: editingPool ? prev.quotaGb : String(meta.freeQuotaGb),
                        envPrefix: meta.envPrefixHint || '',
                      }));
                    }}
                    className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm focus:border-[var(--mj-primary)] outline-none"
                  >
                    {STORAGE_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortLabel} (~{p.freeQuotaGb} GB)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--mj-text-muted)]">কোটা (GB)</span>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    required
                    value={form.quotaGb}
                    onChange={(e) => setForm((prev) => ({ ...prev, quotaGb: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm tabular-nums focus:border-[var(--mj-primary)] outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--mj-text-muted)]">পুলের নাম</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="যেমন: Backblaze B2 #2 বা পারিবারিক Google Drive"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm focus:border-[var(--mj-primary)] outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--mj-text-muted)]">কোন ধরনের ফাইলের জন্য</span>
                <select
                  value={form.routingRule}
                  onChange={(e) => setForm((prev) => ({ ...prev, routingRule: e.target.value as PoolRoutingRule }))}
                  className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm focus:border-[var(--mj-primary)] outline-none"
                >
                  {ROUTING_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {ROUTING_RULE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </label>

              {activeFormMeta.s3Compatible ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[var(--mj-text-muted)]">সার্ভার ভ্যারিয়েবল প্রিফিক্স</span>
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="B2_POOL_2"
                      value={form.envPrefix}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, envPrefix: e.target.value.toUpperCase() }))
                      }
                      className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm font-mono focus:border-[var(--mj-primary)] outline-none"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[var(--mj-text-muted)]">বাকেটের নাম (ঐচ্ছিক)</span>
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="my-backup-bucket"
                      value={form.bucketName}
                      onChange={(e) => setForm((prev) => ({ ...prev, bucketName: e.target.value }))}
                      className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm font-mono focus:border-[var(--mj-primary)] outline-none"
                    />
                  </label>
                </div>
              ) : (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--mj-text-muted)]">ফোল্ডার / অ্যাকাউন্ট লিংক (HTTPS)</span>
                  <input
                    type="url"
                    maxLength={500}
                    placeholder="https://drive.google.com/drive/folders/..."
                    value={form.externalUrl}
                    onChange={(e) => setForm((prev) => ({ ...prev, externalUrl: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm focus:border-[var(--mj-primary)] outline-none"
                  />
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--mj-text-muted)]">মন্তব্য (ঐচ্ছিক — কোনো পাসওয়ার্ড লিখবেন না)</span>
                <textarea
                  rows={2}
                  maxLength={400}
                  placeholder="যেমন: বড় ভিডিও ও ছবির ব্যাকআপের জন্য"
                  value={form.notes}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] px-3 py-2 text-sm focus:border-[var(--mj-primary)] outline-none resize-none"
                />
              </label>

              <div className="rounded-lg border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/60 p-3 text-xs text-[var(--mj-text-muted)] space-y-1">
                <div className="font-medium text-[var(--mj-text)]">সংযোগের ধাপসমূহ:</div>
                {activeFormMeta.setupSteps.map((step, idx) => (
                  <div key={step}>
                    {formatNumberBn(idx + 1)}. {step}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[var(--mj-border)] text-xs font-medium hover:bg-[var(--mj-surface)] cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে…' : editingPool ? 'হালনাগাদ করুন' : 'পুল যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Env-Var Snippet Modal for S3 / Backblaze B2 / R2 */}
      {snippetPool && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => setSnippetPool(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="সার্ভার এনভায়রনমেন্ট ভ্যারিয়েবল নমুনা"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-elevated)] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--mj-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--mj-accent)]" />
                <h2 className="text-sm font-semibold">{snippetPool.name} — সেটআপ নির্দেশিকা</h2>
              </div>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setSnippetPool(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--mj-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-[var(--mj-text-muted)] leading-relaxed">
                <strong>Cloudflare Pages → Settings → Variables and Secrets</strong>-এ নিচের নামগুলো হুবহু যোগ করে <strong>Retry deployment</strong> দিন। <code className="font-mono">KEY_ID</code> ও <code className="font-mono">APPLICATION_KEY</code> অবশ্যই <strong>Secret</strong> হিসেবে রাখুন।
              </p>

              <div className="relative rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)] p-4 font-mono text-[11px] leading-relaxed overflow-x-auto">
                <pre>{buildEnvSnippet(snippetPool.prefix, snippetPool.provider)}</pre>
                <button
                  type="button"
                  onClick={() => void handleCopySnippet(buildEnvSnippet(snippetPool.prefix, snippetPool.provider))}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--mj-elevated)] border border-[var(--mj-border)] font-sans text-xs hover:border-[var(--mj-primary)] cursor-pointer"
                >
                  {copiedSnippet ? <Check className="w-3.5 h-3.5 text-[var(--mj-secondary)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSnippet ? 'কপি হয়েছে' : 'নমুনা কপি করুন'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

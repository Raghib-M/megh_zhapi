import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { ToastNotice } from '../types/cloud';
import {
  createStorageAccountApi,
  deleteStorageAccountApi,
  fetchStorageAccounts,
  reconnectGoogleDriveAccount,
  testDraftStorageAccountApi,
  testStorageAccountApi,
  updateStorageAccountApi,
  type StorageAccountItem,
  type StorageAccountProvider,
  type StorageTestResult,
} from '../services/vaultApi';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';

interface StorageAccountsPanelProps {
  token: string;
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
  onAccountsChange?: (accounts: StorageAccountItem[]) => void;
}

const GB = 1024 * 1024 * 1024;

interface ProviderGuide {
  id: StorageAccountProvider;
  label: string;
  shortLabel: string;
  defaultQuotaGb: string;
  accent: string;
  endpointPlaceholder: string;
  regionPlaceholder: string;
  bucketPlaceholder: string;
  whereToFind: {
    endpointHost: string;
    region: string;
    bucket: string;
    keyId: string;
    applicationKey: string;
    pathPrefix: string;
  };
}

const PROVIDER_GUIDES: readonly ProviderGuide[] = [
  {
    id: 'backblaze_b2',
    label: 'Backblaze B2',
    shortLabel: 'B2',
    defaultQuotaGb: '10',
    accent: '#7FA5F8',
    endpointPlaceholder: 's3.us-west-004.backblazeb2.com',
    regionPlaceholder: 'us-west-004 (স্বয়ংক্রিয়)',
    bucketPlaceholder: 'my-meghjhanpi-bucket-2',
    whereToFind: {
      endpointHost: 'Backblaze → Buckets → আপনার বাকেটের পাশে থাকা "Endpoint" মান (https:// ছাড়া বা সহ দিন)।',
      region: 'Endpoint-এর মাঝের অংশ, যেমন s3.us-west-004.backblazeb2.com হলে us-west-004 (ফাঁকা রাখলে নিজেই নেবে)।',
      bucket: 'Backblaze → Buckets তালিকায় দেখানো হুবহু Bucket Name।',
      keyId: 'Backblaze → App Keys → "Add a New Application Key" তৈরি করে "keyID" কপি করুন (Read, Write ও Delete অনুমতি দিন)।',
      applicationKey: 'নতুন Application Key তৈরির সময় একবারই দেখানো "applicationKey" মান।',
      pathPrefix: 'ঐচ্ছিক: বাকেটের নির্দিষ্ট ফোল্ডারে রাখতে চাইলে লিখুন, যেমন archive (ফাঁকা রাখলে মূল বাকেট)।',
    },
  },
  {
    id: 'cloudflare_r2',
    label: 'Cloudflare R2',
    shortLabel: 'R2',
    defaultQuotaGb: '10',
    accent: '#E6C17A',
    endpointPlaceholder: '<ACCOUNT_ID>.r2.cloudflarestorage.com',
    regionPlaceholder: 'auto (স্বয়ংক্রিয়)',
    bucketPlaceholder: 'meghjhanpi-r2',
    whereToFind: {
      endpointHost: 'Cloudflare Dashboard → R2 → Manage R2 API Tokens পেজের "S3 API" ডোমেইন (<account-id>.r2.cloudflarestorage.com)।',
      region: 'R2-এর জন্য সাধারণত auto (ফাঁকা রাখলে auto বসবে)।',
      bucket: 'Cloudflare → R2 → Overview-এ আপনার তৈরি বাকেটের নাম।',
      keyId: 'R2 → Manage R2 API Tokens → Create API Token (Object Read & Write) → "Access Key ID"।',
      applicationKey: 'টোকেন তৈরির সময় দেখানো "Secret Access Key" মান।',
      pathPrefix: 'ঐচ্ছিক: নির্দিষ্ট সাব-পাথ, যেমন backup।',
    },
  },
  {
    id: 'mega_s4',
    label: 'MEGA S4',
    shortLabel: 'MEGA S4',
    defaultQuotaGb: '20',
    accent: '#E58A9E',
    endpointPlaceholder: 's3.eu-central-1.s4.mega.io',
    regionPlaceholder: 'eu-central-1 বা g (স্বয়ংক্রিয়)',
    bucketPlaceholder: 'meghjhanpi-s4',
    whereToFind: {
      endpointHost: 'MEGA S4 (Object Storage) → Settings / Buckets পেজে দেখানো S3 Endpoint হোস্ট।',
      region: 'Endpoint-এ থাকা রিজিয়ন কোড (ফাঁকা রাখলে স্বয়ংক্রিয়ভাবে নেওয়া হবে)।',
      bucket: 'MEGA S4 → Buckets-এ তৈরি করা বাকেটের নাম।',
      keyId: 'MEGA S4 → Keys → Create Key → "Access Key"।',
      applicationKey: 'কী তৈরির সময় একবারই দেখানো "Secret Key"।',
      pathPrefix: 'ঐচ্ছিক: বাকেটের নির্দিষ্ট ফোল্ডার প্রিফিক্স।',
    },
  },
  {
    id: 'custom_s3',
    label: 'Custom S3',
    shortLabel: 'S3',
    defaultQuotaGb: '10',
    accent: '#5FC9BC',
    endpointPlaceholder: 's3.example-provider.com',
    regionPlaceholder: 'us-east-1',
    bucketPlaceholder: 'my-bucket',
    whereToFind: {
      endpointHost: 'আপনার S3-compatible স্টোরেজ প্রোভাইডারের পাবলিক HTTPS Endpoint ডোমেইন (localhost বা প্রাইভেট IP অনুমোদিত নয়)।',
      region: 'প্রোভাইডার ড্যাশবোর্ডে দেখানো S3 Region (ফাঁকা থাকলে us-east-1)।',
      bucket: 'প্রোভাইডার ড্যাশবোর্ডে তৈরি করা বাকেটের নাম।',
      keyId: 'প্রোভাইডারের API / Access Key সেকশন থেকে পাওয়া Access Key ID।',
      applicationKey: 'প্রোভাইডারের API / Access Key সেকশন থেকে পাওয়া Secret Access Key।',
      pathPrefix: 'ঐচ্ছিক: বাকেটের ভেতরে আলাদা সাব-ফোল্ডার প্রিফিক্স।',
    },
  },
];

const GOOGLE_DRIVE_GUIDE: ProviderGuide = {
  id: 'google_drive',
  label: 'Google Drive',
  shortLabel: 'Drive',
  defaultQuotaGb: '15',
  accent: '#4285F4',
  endpointPlaceholder: 'www.googleapis.com',
  regionPlaceholder: 'drive.file',
  bucketPlaceholder: 'you@gmail.com',
  whereToFind: {
    endpointHost: 'সেটিংস → Google Drive অংশ থেকে OAuth এর মাধ্যমে যুক্ত করুন।',
    region: 'drive.file (কেবল এই অ্যাপের তৈরি করা ফাইল)',
    bucket: 'সংযুক্ত Google অ্যাকাউন্টের ইমেইল',
    keyId: 'সেটিংস → Google Drive-এ সংরক্ষিত OAuth Client ID',
    applicationKey: 'সেটিংস → Google Drive-এ এনক্রিপ্ট করা Client Secret',
    pathPrefix: '',
  },
};

function getGuide(provider: StorageAccountProvider): ProviderGuide {
  if (provider === 'google_drive') return GOOGLE_DRIVE_GUIDE;
  return PROVIDER_GUIDES.find((g) => g.id === provider) || PROVIDER_GUIDES[0];
}

function formatDateTimeBn(iso: string | null | undefined): string {
  if (!iso) return 'কখনো পরীক্ষা হয়নি';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('bn-BD', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadge(acct: StorageAccountItem) {
  if (!acct.enabled || acct.status === 'paused') {
    return {
      label: 'বিরত',
      cls: 'border-[var(--mj-border)] text-[var(--mj-text-muted)] bg-[var(--mj-bg)]/60',
      icon: Pause,
    };
  }
  if (acct.status === 'connected') {
    return {
      label: 'সংযুক্ত',
      cls: 'border-[#5FC9BC]/40 text-[#5FC9BC] bg-[#5FC9BC]/10',
      icon: CheckCircle2,
    };
  }
  if (acct.status === 'error') {
    return {
      label: 'ত্রুটি',
      cls: 'border-[#F0803C]/50 text-[#F0803C] bg-[#F0803C]/10',
      icon: XCircle,
    };
  }
  return {
    label: 'পরীক্ষা বাকি',
    cls: 'border-[var(--mj-accent)]/40 text-[var(--mj-accent)] bg-[var(--mj-accent)]/10',
    icon: AlertTriangle,
  };
}

interface FormState {
  name: string;
  provider: StorageAccountProvider;
  endpointHost: string;
  region: string;
  bucket: string;
  pathPrefix: string;
  quotaGb: string;
  keyId: string;
  applicationKey: string;
}

function emptyForm(provider: StorageAccountProvider = 'backblaze_b2'): FormState {
  const guide = getGuide(provider);
  return {
    name: '',
    provider,
    endpointHost: '',
    region: '',
    bucket: '',
    pathPrefix: '',
    quotaGb: guide.defaultQuotaGb,
    keyId: '',
    applicationKey: '',
  };
}

export const StorageAccountsPanel: React.FC<StorageAccountsPanelProps> = ({
  token,
  onNotify,
  onError,
  onAccountsChange,
}) => {
  const [accounts, setAccounts] = useState<StorageAccountItem[]>([]);
  const [masterKeyConfigured, setMasterKeyConfigured] = useState(true);
  const [masterKeyMessageBn, setMasterKeyMessageBn] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StorageAccountItem | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm('backblaze_b2'));
  const [showSecret, setShowSecret] = useState(false);
  const [draftTesting, setDraftTesting] = useState(false);
  const [draftTestResult, setDraftTestResult] = useState<StorageTestResult | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmRemove, setConfirmRemove] = useState<{
    account: StorageAccountItem;
    fileCount: number;
  } | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchStorageAccounts(token);
      setAccounts(res.accounts);
      setMasterKeyConfigured(res.masterKeyConfigured);
      setMasterKeyMessageBn(res.masterKeyMessageBn);
      if (res.assignedLegacyFiles > 0) {
        onNotify(
          `${formatNumberBn(res.assignedLegacyFiles)} টি পুরোনো ফাইল না সরিয়েই প্রাথমিক B2 অ্যাকাউন্টে যুক্ত করা হয়েছে।`,
          'info'
        );
      }
    } catch (err) {
      onError(err, 'স্টোরেজ অ্যাকাউন্টের তালিকা লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [token, onError, onNotify]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    onAccountsChange?.(accounts);
  }, [accounts, onAccountsChange]);

  const openAdd = (provider: StorageAccountProvider = 'backblaze_b2') => {
    setEditing(null);
    setForm(emptyForm(provider));
    setShowSecret(false);
    setDraftTestResult(null);
    setModalOpen(true);
  };

  const openEdit = (acct: StorageAccountItem) => {
    setEditing(acct);
    setForm({
      name: acct.name,
      provider: acct.provider,
      endpointHost: acct.endpointHost,
      region: acct.region,
      bucket: acct.bucket,
      pathPrefix: acct.pathPrefix || '',
      quotaGb: String(Math.max(1, Math.round((acct.quotaBytes / GB) * 10) / 10)),
      keyId: '',
      applicationKey: '',
    });
    setShowSecret(false);
    setDraftTestResult(null);
    setModalOpen(true);
  };

  const handleTestSaved = async (acct: StorageAccountItem) => {
    setTestingId(acct.id);
    try {
      const res = await testStorageAccountApi(token, acct.id);
      setAccounts((prev) => prev.map((item) => (item.id === res.account.id ? res.account : item)));
      onNotify(
        res.testResult.messageBn,
        res.testResult.ok ? 'success' : 'error'
      );
    } catch (err) {
      onError(err, 'সংযোগ পরীক্ষা করা যায়নি।');
    } finally {
      setTestingId(null);
    }
  };

  const handleTogglePaused = async (acct: StorageAccountItem) => {
    try {
      const updated = await updateStorageAccountApi(token, acct.id, { enabled: !acct.enabled });
      setAccounts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      onNotify(
        updated.enabled
          ? `"${updated.name}" আবার সক্রিয় করা হয়েছে।`
          : `"${updated.name}" বিরত (paused) রাখা হয়েছে।`,
        'info'
      );
    } catch (err) {
      onError(err, 'অ্যাকাউন্টের অবস্থা পরিবর্তন করা যায়নি।');
    }
  };

  const handleRequestRemove = async (acct: StorageAccountItem) => {
    if (acct.fileCount > 0) {
      setConfirmRemove({ account: acct, fileCount: acct.fileCount });
      return;
    }
    try {
      await deleteStorageAccountApi(token, acct.id, false);
      setAccounts((prev) => prev.filter((item) => item.id !== acct.id));
      onNotify(`"${acct.name}" সরানো হয়েছে। বাকেটের কোনো ফাইল মোছা হয়নি।`, 'info');
    } catch (err) {
      onError(err, 'অ্যাকাউন্টটি সরানো যায়নি।');
    }
  };

  const handleConfirmUnlinkRemove = async () => {
    if (!confirmRemove) return;
    try {
      const res = await deleteStorageAccountApi(token, confirmRemove.account.id, true);
      setAccounts((prev) => prev.filter((item) => item.id !== confirmRemove.account.id));
      onNotify(
        `"${confirmRemove.account.name}" সরানো হয়েছে (${formatNumberBn(res.unlinkedFiles)} টি ফাইল আনলিংক হয়েছে, কোনো ফাইল মোছা হয়নি)।`,
        'info'
      );
      setConfirmRemove(null);
    } catch (err) {
      onError(err, 'অ্যাকাউন্ট আনলিংক করা যায়নি।');
    }
  };

  const handleTestDraft = async () => {
    setDraftTesting(true);
    setDraftTestResult(null);
    try {
      const res = await testDraftStorageAccountApi(token, {
        provider: form.provider,
        endpointHost: form.endpointHost,
        region: form.region || undefined,
        bucket: form.bucket,
        pathPrefix: form.pathPrefix || undefined,
        keyId: form.keyId,
        applicationKey: form.applicationKey,
      });
      setDraftTestResult(res);
      onNotify(res.messageBn, res.ok ? 'success' : 'error');
    } catch (err) {
      onError(err, 'সংযোগ পরীক্ষা করা যায়নি।');
    } finally {
      setDraftTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const quotaNum = Number(form.quotaGb);
    if (!Number.isFinite(quotaNum) || quotaNum <= 0) {
      onNotify('সঠিক কোটা পরিমাণ (GB) লিখুন।', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const updated = await updateStorageAccountApi(token, editing.id, {
          name: form.name.trim(),
          quotaBytes: Math.round(quotaNum * GB),
          ...(editing.source !== 'env_primary'
            ? {
                endpointHost: form.endpointHost.trim(),
                region: form.region.trim() || undefined,
                bucket: form.bucket.trim(),
                pathPrefix: form.pathPrefix.trim(),
                ...(form.keyId.trim() || form.applicationKey.trim()
                  ? { keyId: form.keyId.trim(), applicationKey: form.applicationKey.trim() }
                  : {}),
              }
            : {}),
        });
        setAccounts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        onNotify(`"${updated.name}" হালনাগাদ হয়েছে।`, 'success');
      } else {
        const created = await createStorageAccountApi(token, {
          name: form.name.trim() || `${getGuide(form.provider).label} (${form.bucket.trim()})`,
          provider: form.provider,
          endpointHost: form.endpointHost.trim(),
          region: form.region.trim() || undefined,
          bucket: form.bucket.trim(),
          pathPrefix: form.pathPrefix.trim() || undefined,
          quotaBytes: Math.round(quotaNum * GB),
          keyId: form.keyId.trim(),
          applicationKey: form.applicationKey.trim(),
          runTest: true,
        });
        setAccounts((prev) => [...prev, created.account]);
        onNotify(
          created.testResult?.ok
            ? `"${created.account.name}" বাস্তব পরীক্ষায় সফল হয়ে যুক্ত হয়েছে।`
            : `"${created.account.name}" সংরক্ষিত হয়েছে, তবে সংযোগ পরীক্ষায় ত্রুটি পাওয়া গেছে।`,
          created.testResult?.ok ? 'success' : 'warning'
        );
      }
      setForm(emptyForm('backblaze_b2'));
      setModalOpen(false);
    } catch (err) {
      onError(err, 'স্টোরেজ অ্যাকাউন্ট সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const activeGuide = getGuide(form.provider);

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="mj-font-display text-xl flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[var(--mj-primary)]" />
            <span>সংযুক্ত স্টোরেজ অ্যাকাউন্ট ({formatNumberBn(accounts.length)})</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            বাস্তব লেখা, পড়া ও মোছার পরীক্ষায় সফল না হওয়া পর্যন্ত কোনো অ্যাকাউন্ট “সংযুক্ত” দেখায় না।
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAccounts()}
            disabled={loading}
            aria-label="অ্যাকাউন্ট রিফ্রেশ করুন"
            className="min-h-[38px] p-2.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openAdd('backblaze_b2')}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন S3 অ্যাকাউন্ট</span>
          </button>
        </div>
      </div>

      {/* Missing STORAGE_MASTER_KEY setup guide (zero terminal needed) */}
      {!masterKeyConfigured && (
        <div className="rounded-xl border border-[var(--mj-accent)]/50 bg-[var(--mj-accent)]/10 p-4 space-y-2.5 text-xs leading-relaxed">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-[var(--mj-accent)] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--mj-text)]">
                এককালীন সিক্রেট বাকি: <code className="font-mono">STORAGE_MASTER_KEY</code>
              </p>
              <p className="text-[var(--mj-text-muted)]">
                {masterKeyMessageBn ||
                  'নতুন স্টোরেজ অ্যাকাউন্টের গোপন কী AES-256-GCM এনক্রিপ্ট করে রাখতে Cloudflare-এ STORAGE_MASTER_KEY যোগ করুন:'}
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[var(--mj-text)]">
                <li>Cloudflare Dashboard খুলে আপনার <strong>Pages প্রজেক্ট</strong> নির্বাচন করুন।</li>
                <li><strong>Settings → Variables and Secrets → Add</strong> চাপুন।</li>
                <li>Type: <strong>Secret</strong>, Name: <code className="font-mono">STORAGE_MASTER_KEY</code> দিন।</li>
                <li>Value হিসেবে যেকোনো শক্তিশালী <strong>১৬+ অক্ষরের</strong> গোপন পাসফ্রেজ দিন (এটি হারিয়ে গেলে সংরক্ষিত কী পুনরায় দিতে হবে)।</li>
                <li>Save করে সাইটটি একবার <strong>Retry deployment / Redeploy</strong> করুন।</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Security Honesty Bar */}
      <div className="rounded-xl border border-[var(--mj-secondary)]/30 bg-[var(--mj-secondary)]/8 px-4 py-2.5 flex items-start gap-2.5 text-xs">
        <ShieldCheck className="w-4 h-4 text-[var(--mj-secondary)] shrink-0 mt-0.5" />
        <p className="text-[var(--mj-text)] leading-relaxed">
          নতুন অ্যাকাউন্টের কী <code className="font-mono">STORAGE_MASTER_KEY</code> দিয়ে <strong>AES-256-GCM</strong> এনক্রিপ্ট করে D1-এ রাখা হয় এবং কখনোই ব্রাউজারে ফেরত পাঠানো হয় না।
        </p>
      </div>

      {/* Account Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-40 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
          <div className="h-40 rounded-2xl bg-[var(--mj-surface)] animate-pulse" />
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--mj-border)] bg-[var(--mj-surface)]/70 p-6 text-center text-xs text-[var(--mj-text-muted)]">
          এখনো কোনো S3-compatible স্টোরেজ অ্যাকাউন্ট যুক্ত নেই।
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts.map((acct) => {
            const guide = getGuide(acct.provider);
            const badge = statusBadge(acct);
            const BadgeIcon = badge.icon;
            const isPrimary = acct.source === 'env_primary';
            const isGdrive = acct.provider === 'google_drive';
            const usedDisplay = isGdrive
              ? Math.max(acct.usedBytesCache || 0, acct.usedBytesByFiles)
              : acct.usedBytesByFiles > 0
                ? acct.usedBytesByFiles
                : acct.usedBytesCache || 0;
            const pct = acct.quotaBytes > 0 ? Math.min(100, (usedDisplay / acct.quotaBytes) * 100) : 0;

            return (
              <article
                key={acct.id}
                className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: guide.accent }}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold truncate">{acct.name}</h3>
                      {isPrimary && (
                        <span className="text-[10px] px-1.5 py-0.5 border border-[var(--mj-primary)]/40 text-[var(--mj-primary)] rounded">
                          প্রাথমিক
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--mj-text-muted)] font-mono truncate">
                      {guide.label} · {acct.bucket} · {acct.region}
                    </p>
                    <p className="text-[11px] text-[var(--mj-text-muted)] font-mono truncate">
                      {acct.endpointHost}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-1 border rounded text-[11px] font-medium shrink-0 ${badge.cls}`}
                  >
                    <BadgeIcon className="w-3.5 h-3.5" />
                    <span>{badge.label}</span>
                  </span>
                </div>

                {/* Usage bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums gap-2 flex-wrap">
                    <span>{isGdrive ? 'ব্যবহৃত: ' : 'ব্যবহৃত: '}{formatBytesBn(usedDisplay)}</span>
                    <span className="text-[var(--mj-text-muted)]">
                      ফাঁকা: {formatBytesBn(Math.max(0, acct.quotaBytes - usedDisplay))} · মোট: {formatBytesBn(acct.quotaBytes)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--mj-bg)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(usedDisplay > 0 ? 1.5 : 0, pct)}%`,
                        backgroundColor: guide.accent,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                    <span>ফাইল সংখ্যা: {formatNumberBn(acct.fileCount)}</span>
                    <span>সর্বশেষ পরীক্ষা: {formatDateTimeBn(acct.lastTestedAt)}</span>
                  </div>
                </div>

                {acct.lastError && (
                  <p className="text-[11px] text-[#F0803C] bg-[#F0803C]/10 border border-[#F0803C]/30 rounded-lg px-3 py-2 break-words">
                    শেষ ত্রুটি: {acct.lastError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--mj-border)]/60">
                  <button
                    type="button"
                    disabled={testingId === acct.id}
                    onClick={() => void handleTestSaved(acct)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/60 text-xs hover:border-[var(--mj-primary)] cursor-pointer disabled:opacity-55"
                  >
                    {testingId === acct.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#5FC9BC]" />
                    )}
                    <span>পরীক্ষা</span>
                  </button>
                  {isGdrive && (
                    <button
                      type="button"
                      onClick={() => {
                        void reconnectGoogleDriveAccount(token, acct.id)
                          .then((url) => {
                            const popup = window.open(url, 'mj_gdrive_oauth', 'width=540,height=680');
                            if (!popup) {
                              onNotify('পপ-আপ ব্লক করা হয়েছে—অনুমতি দিয়ে আবার চেষ্টা করুন।', 'warning');
                              return;
                            }
                            const timer = window.setInterval(() => {
                              if (popup.closed) {
                                window.clearInterval(timer);
                                void loadAccounts();
                              }
                            }, 700);
                          })
                          .catch((err) => onError(err, 'Google Drive পুনঃসংযোগ শুরু করা যায়নি।'));
                      }}
                      className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        acct.status === 'connected'
                          ? 'border-[var(--mj-border)] hover:border-[var(--mj-accent)]'
                          : 'border-amber-500/50 bg-amber-500/15 text-amber-300 font-medium'
                      }`}
                    >
                      <span>Reconnect</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(acct)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs hover:border-[var(--mj-accent)] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isGdrive ? 'নাম বদলান' : 'সম্পাদনা'}</span>
                  </button>
                  {!isPrimary && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleTogglePaused(acct)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs cursor-pointer"
                      >
                        {acct.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{acct.enabled ? 'বিরত' : 'চালু'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRequestRemove(acct)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F0803C]/40 text-[#F0803C] text-xs cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>সরান</span>
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Unlink confirmation modal (never deletes stored files) */}
      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 space-y-4">
            <h3 className="text-base font-semibold text-[#F0803C]">
              ফাইল না মুছে অ্যাকাউন্ট আনলিংক করুন
            </h3>
            <p className="text-xs leading-relaxed text-[var(--mj-text-muted)]">
              <strong className="text-[var(--mj-text)]">{confirmRemove.account.name}</strong> অ্যাকাউন্টে{' '}
              <strong>{formatNumberBn(confirmRemove.fileCount)} টি ফাইল</strong> যুক্ত আছে। এটি সরালে
              শুধু ডেটাবেস লিংক বিচ্ছিন্ন হবে — বাকেটের <strong>কোনো ফাইল মোছা হবে না</strong>।
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="min-h-[38px] px-4 py-2 rounded-lg border border-[var(--mj-border)] text-xs cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmUnlinkRemove()}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[#F0803C] text-[#0B1026] text-xs font-semibold cursor-pointer"
              >
                আনলিংক করে সরান
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit S3 Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl my-auto rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">
                  {editing ? `"${editing.name}" সম্পাদনা` : 'নতুন S3-Compatible স্টোরেজ অ্যাকাউন্ট'}
                </h3>
                <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                  সংরক্ষণের আগে “সংযোগ পরীক্ষা করুন” দিয়ে বাস্তব লেখা, পড়া ও মোছা যাচাই করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editing && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PROVIDER_GUIDES.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        provider: g.id,
                        quotaGb: g.defaultQuotaGb,
                      }));
                      setDraftTestResult(null);
                    }}
                    className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition ${
                      form.provider === g.id
                        ? 'border-[var(--mj-primary)] bg-[var(--mj-primary)]/15 text-[var(--mj-text)]'
                        : 'border-[var(--mj-border)] bg-[var(--mj-bg)]/50 text-[var(--mj-text-muted)]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-[var(--mj-text)]">অ্যাকাউন্টের নাম</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder={`যেমন: আমার ${activeGuide.shortLabel} #2`}
                  required
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-[var(--mj-text)]">কোটা (GB)</span>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={form.quotaGb}
                  onChange={(e) => setForm((p) => ({ ...p, quotaGb: e.target.value }))}
                  required
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] tabular-nums"
                />
              </label>

              {editing?.provider !== 'google_drive' && (!editing || editing.source !== 'env_primary') && (
                <>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-medium text-[var(--mj-text)]">Endpoint Host (HTTPS)</span>
                    <input
                      type="text"
                      value={form.endpointHost}
                      onChange={(e) => setForm((p) => ({ ...p, endpointHost: e.target.value }))}
                      placeholder={activeGuide.endpointPlaceholder}
                      required={!editing}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                    />
                    <span className="flex items-start gap-1 text-[11px] text-[var(--mj-text-muted)]">
                      <Info className="w-3 h-3 shrink-0 mt-0.5 text-[var(--mj-accent)]" />
                      <span>কোথায় পাবেন: {activeGuide.whereToFind.endpointHost}</span>
                    </span>
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-[var(--mj-text)]">Bucket Name</span>
                    <input
                      type="text"
                      value={form.bucket}
                      onChange={(e) => setForm((p) => ({ ...p, bucket: e.target.value }))}
                      placeholder={activeGuide.bucketPlaceholder}
                      required={!editing}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                    />
                    <span className="block text-[11px] text-[var(--mj-text-muted)]">
                      কোথায় পাবেন: {activeGuide.whereToFind.bucket}
                    </span>
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-[var(--mj-text)]">Region (ঐচ্ছিক)</span>
                    <input
                      type="text"
                      value={form.region}
                      onChange={(e) => setForm((p) => ({ ...p, region: e.target.value }))}
                      placeholder={activeGuide.regionPlaceholder}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                    />
                    <span className="block text-[11px] text-[var(--mj-text-muted)]">
                      কোথায় পাবেন: {activeGuide.whereToFind.region}
                    </span>
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-[var(--mj-text)]">Access Key ID / Key ID</span>
                    <input
                      type="text"
                      value={form.keyId}
                      onChange={(e) => setForm((p) => ({ ...p, keyId: e.target.value }))}
                      placeholder={editing ? 'পরিবর্তন না করলে ফাঁকা রাখুন' : 'keyID / Access Key'}
                      required={!editing}
                      autoComplete="off"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                    />
                    <span className="block text-[11px] text-[var(--mj-text-muted)]">
                      কোথায় পাবেন: {activeGuide.whereToFind.keyId}
                    </span>
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-[var(--mj-text)]">Secret Key / Application Key</span>
                    <div className="relative">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        value={form.applicationKey}
                        onChange={(e) => setForm((p) => ({ ...p, applicationKey: e.target.value }))}
                        placeholder={editing ? 'পরিবর্তন না করলে ফাঁকা রাখুন' : 'Secret / applicationKey'}
                        required={!editing}
                        autoComplete="new-password"
                        className="w-full min-h-[40px] pl-3 pr-10 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        aria-label={showSecret ? 'সিক্রেট লুকান' : 'সিক্রেট দেখুন'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--mj-text-muted)] cursor-pointer"
                      >
                        {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <span className="block text-[11px] text-[var(--mj-text-muted)]">
                      কোথায় পাবেন: {activeGuide.whereToFind.applicationKey}
                    </span>
                  </label>

                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-medium text-[var(--mj-text)]">Path Prefix (ঐচ্ছিক)</span>
                    <input
                      type="text"
                      value={form.pathPrefix}
                      onChange={(e) => setForm((p) => ({ ...p, pathPrefix: e.target.value }))}
                      placeholder="যেমন: meghjhanpi-backup"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-[var(--mj-text)] font-mono"
                    />
                    <span className="block text-[11px] text-[var(--mj-text-muted)]">
                      {activeGuide.whereToFind.pathPrefix}
                    </span>
                  </label>
                </>
              )}
            </div>

            {draftTestResult && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                  draftTestResult.ok
                    ? 'border-[#5FC9BC]/40 bg-[#5FC9BC]/10 text-[#5FC9BC]'
                    : 'border-[#F0803C]/40 bg-[#F0803C]/10 text-[#F0803C]'
                }`}
              >
                <div className="font-medium">
                  {draftTestResult.messageBn} ({formatNumberBn(draftTestResult.latencyMs)} ms)
                </div>
                <div className="text-[11px] opacity-90">
                  লিখা: {draftTestResult.steps.write ? '✓' : '✗'} · পড়া:{' '}
                  {draftTestResult.steps.read ? '✓' : '✗'} · মুছে ফেলা:{' '}
                  {draftTestResult.steps.delete ? '✓' : '✗'}
                </div>
                {draftTestResult.error && (
                  <div className="font-mono text-[10px] break-all opacity-90">
                    {draftTestResult.error}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--mj-border)]/70">
              {editing?.provider !== 'google_drive' && (!editing || (editing.source !== 'env_primary' && form.keyId && form.applicationKey)) ? (
                <button
                  type="button"
                  disabled={draftTesting || !form.endpointHost.trim() || !form.bucket.trim() || !form.keyId.trim() || !form.applicationKey.trim()}
                  onClick={() => void handleTestDraft()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--mj-secondary)]/50 text-[var(--mj-secondary)] text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {draftTesting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>সংযোগ পরীক্ষা করুন (Test)</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-[var(--mj-border)] text-xs cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || (!editing && !masterKeyConfigured)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editing ? 'হালনাগাদ করুন' : 'পরীক্ষা ও সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

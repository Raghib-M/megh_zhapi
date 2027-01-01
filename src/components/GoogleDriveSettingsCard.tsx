import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { FileItem, ToastNotice } from '../types/cloud';
import {
  deleteStorageAccountApi,
  fetchGoogleDriveSettings,
  fetchStorageAccounts,
  reconnectGoogleDriveAccount,
  saveGoogleDriveSettings,
  startGoogleDriveOAuth,
  testGoogleDriveAccountApi,
  uploadFileToGoogleDriveResumable,
  type GoogleDriveSettingsResponse,
  type StorageAccountItem,
} from '../services/vaultApi';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';

interface GoogleDriveSettingsCardProps {
  token: string;
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onError: (err: unknown, fallback: string) => void;
  onFileUploaded?: (file: FileItem) => void;
}

export const GoogleDriveSettingsCard: React.FC<GoogleDriveSettingsCardProps> = ({
  token,
  onNotify,
  onError,
  onFileUploaded,
}) => {
  const [settings, setSettings] = useState<GoogleDriveSettingsResponse | null>(null);
  const [accounts, setAccounts] = useState<StorageAccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState(0);

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [accountLabel, setAccountLabel] = useState('');
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [confirmUnlink, setConfirmUnlink] = useState<{ account: StorageAccountItem; fileCount: number } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, accts] = await Promise.all([
        fetchGoogleDriveSettings(token),
        fetchStorageAccounts(token),
      ]);
      setSettings(s);
      setAccounts(accts.accounts.filter((a) => a.provider === 'google_drive'));
    } catch (err) {
      onError(err, 'Google Drive সেটিংস লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [onError, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Listen for exact same-origin OAuth popup completion messages
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || !data.type) return;

      if (data.type === 'MJ_GDRIVE_OAUTH_SUCCESS') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setConnecting(false);
        setAccountLabel('');
        onNotify('Google Drive অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে।', 'success');
        void loadAll();
      } else if (data.type === 'MJ_GDRIVE_OAUTH_ERROR') {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setConnecting(false);
        onNotify(data.error || 'Google Drive সংযোগ ব্যর্থ হয়েছে।', 'error');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [loadAll, onNotify]);

  const openOAuthPopup = (url: string) => {
    const popup = window.open(url, 'mj_gdrive_oauth', 'width=540,height=680');
    if (!popup) {
      setConnecting(false);
      onNotify('ব্রাউজারে পপ-আপ ব্লক করা হয়েছে। অনুগ্রহ করে পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।', 'warning');
      return;
    }
    popupRef.current = popup;
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(() => {
      if (popup.closed) {
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
        popupRef.current = null;
        setConnecting(false);
        void loadAll();
      }
    }, 600);
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await saveGoogleDriveSettings(token, {
        clientId: clientId.trim() || undefined,
        clientSecret: clientSecret.trim() || undefined,
      });
      setSettings(updated);
      setClientId('');
      setClientSecret('');
      onNotify('Google OAuth তথ্য এনক্রিপ্ট করে সংরক্ষণ করা হয়েছে।', 'success');
    } catch (err) {
      onError(err, 'Google OAuth তথ্য সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const authUrl = await startGoogleDriveOAuth(token, accountLabel.trim() || undefined);
      openOAuthPopup(authUrl);
    } catch (err) {
      setConnecting(false);
      onError(err, 'Google অনুমোদন শুরু করা যায়নি।');
    }
  };

  const handleReconnect = async (accountId: string) => {
    setConnecting(true);
    try {
      const authUrl = await reconnectGoogleDriveAccount(token, accountId);
      openOAuthPopup(authUrl);
    } catch (err) {
      setConnecting(false);
      onError(err, 'পুনঃসংযোগ শুরু করা যায়নি।');
    }
  };

  const handleTest = async (accountId: string) => {
    setTestingId(accountId);
    try {
      const res = await testGoogleDriveAccountApi(token, accountId);
      setAccounts((prev) => prev.map((a) => (a.id === accountId ? res.account : a)));
      onNotify(res.testResult.messageBn, res.testResult.ok ? 'success' : 'error');
    } catch (err) {
      onError(err, 'Google Drive পরীক্ষা ব্যর্থ হয়েছে।');
    } finally {
      setTestingId(null);
    }
  };

  const handleRemove = async (account: StorageAccountItem, confirmed = false) => {
    if (account.fileCount > 0 && !confirmed) {
      setConfirmUnlink({ account, fileCount: account.fileCount });
      return;
    }
    setRemovingId(account.id);
    try {
      await deleteStorageAccountApi(token, account.id, confirmed);
      setAccounts((prev) => prev.filter((a) => a.id !== account.id));
      setConfirmUnlink(null);
      onNotify('Google Drive অ্যাকাউন্টটি তালিকা থেকে সরানো হয়েছে (Drive-এর ফাইল মোছা হয়নি)।', 'success');
    } catch (err) {
      onError(err, 'অ্যাকাউন্ট সরানো যায়নি।');
    } finally {
      setRemovingId(null);
    }
  };

  const handleCopyRedirect = () => {
    if (!settings?.redirectUri) return;
    navigator.clipboard
      .writeText(settings.redirectUri)
      .then(() => {
        setCopiedRedirect(true);
        window.setTimeout(() => setCopiedRedirect(false), 2000);
        onNotify('Redirect URI কপি করা হয়েছে।', 'success');
      })
      .catch(() => onNotify('কপি করা যায়নি—হাতে নির্বাচন করে কপি করুন।', 'warning'));
  };

  const handlePickUpload = (accountId: string) => {
    uploadTargetIdRef.current = accountId;
    uploadInputRef.current?.click();
  };

  const handleFileSelected = async (file: File | null) => {
    const accountId = uploadTargetIdRef.current;
    uploadTargetIdRef.current = null;
    if (!file || !accountId) return;
    setUploadingId(accountId);
    setUploadPct(0);
    try {
      const saved = await uploadFileToGoogleDriveResumable(token, accountId, file, '', (p) => {
        setUploadPct(p.progress);
      });
      onFileUploaded?.(saved);
      onNotify(`"${saved.name}" Google Drive-এ সফলভাবে আপলোড হয়েছে।`, 'success');
      void loadAll();
    } catch (err) {
      onError(err, 'Google Drive আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploadingId(null);
      setUploadPct(0);
    }
  };

  return (
    <section className="rounded-3xl bg-[var(--mj-surface)] border border-[var(--mj-border)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[var(--mj-primary)]" />
            <h2 className="font-semibold text-[var(--mj-text)]">Google Drive (একাধিক অ্যাকাউন্ট)</h2>
          </div>
          <p className="text-xs text-[var(--mj-text-muted)] max-w-2xl leading-relaxed">
            {settings?.scopeNoteBn ||
              'মেঘঝাঁপি শুধুমাত্র drive.file অনুমতি চায়—অর্থাৎ এই অ্যাপ কেবল নিজের তৈরি করা ফাইলগুলোই দেখতে ও পরিচালনা করতে পারে।'}
          </p>
        </div>
        {settings?.configured && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            OAuth সেটআপ সম্পন্ন
          </span>
        )}
      </div>

      {/* Hidden file input for direct Google Drive resumable upload */}
      <input
        ref={uploadInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          e.target.value = '';
          void handleFileSelected(f);
        }}
      />

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[var(--mj-text-muted)] py-4">
          <Loader2 className="w-4 h-4 animate-spin" />
          তথ্য লোড হচ্ছে…
        </div>
      ) : (
        <>
          {/* Missing master key warning */}
          {settings && !settings.masterKeyConfigured && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2 text-xs text-[var(--mj-text)]">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                STORAGE_MASTER_KEY সিক্রেট যোগ করা হয়নি
              </div>
              <p className="text-[var(--mj-text-muted)] leading-relaxed">
                {settings.masterKeyMessageBn} Cloudflare Dashboard → Pages → আপনার প্রজেক্ট → Settings → Environment Variables-এ{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/25 font-mono">STORAGE_MASTER_KEY</code> নামে কমপক্ষে ১৬ অক্ষরের একটি গোপন কী যোগ করে আবার ডিপ্লয় করুন।
              </p>
            </div>
          )}

          {/* Exact Redirect URI */}
          {settings?.redirectUri && (
            <div className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface-elevated)]/60 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--mj-text)]">
                  Authorized Redirect URI (Google Cloud-এ হুবহু এটিই বসান)
                </span>
                <button
                  type="button"
                  onClick={handleCopyRedirect}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-surface)] text-[11px] font-medium text-[var(--mj-text)] hover:border-[var(--mj-primary)] transition cursor-pointer"
                >
                  {copiedRedirect ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedRedirect ? 'কপি হয়েছে' : 'কপি'}
                </button>
              </div>
              <code className="block w-full overflow-x-auto px-3 py-2 rounded-xl bg-black/25 text-[11px] font-mono text-[var(--mj-text)] select-all">
                {settings.redirectUri}
              </code>
              <div className="flex items-center gap-2 text-[11px] text-[var(--mj-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  অনুরোধকৃত একমাত্র scope: <code className="font-mono text-[var(--mj-text)]">{settings.scope}</code> (offline access)
                </span>
              </div>
            </div>
          )}

          {/* Short collapsible setup guide */}
          <div className="rounded-2xl border border-[var(--mj-border)] overflow-hidden">
            <button
              type="button"
              onClick={() => setGuideOpen((o) => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[var(--mj-text)] bg-[var(--mj-surface-elevated)]/40 hover:bg-[var(--mj-surface-elevated)]/70 transition cursor-pointer"
            >
              <span>সংক্ষিপ্ত Google Cloud সেটআপ নির্দেশিকা (একবারই করতে হবে)</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
            </button>
            {guideOpen && (
              <ol className="px-5 py-3.5 space-y-2 text-xs text-[var(--mj-text-muted)] list-decimal list-inside leading-relaxed">
                <li>
                  <a
                    href="https://console.cloud.google.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--mj-primary)] underline-offset-2 hover:underline"
                  >
                    Google Cloud Console <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  খুলে একটি নতুন প্রজেক্ট তৈরি করুন এবং <strong>Google Drive API</strong> চালু (Enable) করুন।
                </li>
                <li>
                  <strong>Google Auth Platform → Audience / OAuth consent screen</strong>-এ গিয়ে <strong>External</strong> বেছে নিন, অ্যাপের নাম ও ইমেইল দিন।
                </li>
                <li>
                  <strong>অত্যন্ত জরুরি:</strong> Publishing status-কে <strong>Testing</strong> থেকে <strong>In production</strong> (Publish app) করে দিন—নইলে প্রতি ৭ দিন পরপর টোকেন মেয়াদোত্তীর্ণ হবে।
                </li>
                <li>
                  <strong>Credentials → Create Credentials → OAuth client ID</strong> → Application type: <strong>Web application</strong> বেছে নিয়ে উপরের <strong>Redirect URI</strong>-টি হুবহু যোগ করুন।
                </li>
                <li>পাওয়া <strong>Client ID</strong> এবং <strong>Client Secret</strong> নিচের ফর্মে সংরক্ষণ করে <strong>Google অ্যাকাউন্ট যুক্ত করুন</strong> বাটনে ক্লিক করুন।</li>
              </ol>
            )}
          </div>

          {/* Client ID & Secret Form */}
          <form onSubmit={handleSaveCredentials} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--mj-text)]">
                OAuth Client ID {settings?.clientIdPreview ? <span className="text-[var(--mj-text-muted)]">(সংরক্ষিত: {settings.clientIdPreview})</span> : null}
              </label>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="123456-abc.apps.googleusercontent.com"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--mj-surface-elevated)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] font-mono outline-none focus:border-[var(--mj-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--mj-text)]">
                OAuth Client Secret {settings?.hasClientSecret ? <span className="text-emerald-400">(এনক্রিপ্ট করে সংরক্ষিত)</span> : null}
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={settings?.hasClientSecret ? 'পরিবর্তন করতে চাইলে নতুন মান লিখুন' : 'GOCSPX-...'}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[var(--mj-surface-elevated)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] font-mono outline-none focus:border-[var(--mj-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label="Secret দেখুন বা লুকান"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--mj-text-muted)]">
                ক্রেডেনশিয়ালগুলো AES-256-GCM এনক্রিপ্ট করে সংরক্ষণ করা হয় এবং কখনো ব্রাউজারে ফেরত পাঠানো হয় না।
              </span>
              <button
                type="submit"
                disabled={saving || !settings?.masterKeyConfigured}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--mj-primary)] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                OAuth তথ্য সংরক্ষণ করুন
              </button>
            </div>
          </form>

          {/* Connect new Google account */}
          <div className="pt-3 border-t border-[var(--mj-border)] space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder="ঐচ্ছিক নাম (যেমন: ব্যক্তিগত Drive #1)"
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-[var(--mj-surface-elevated)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] outline-none focus:border-[var(--mj-primary)]"
              />
              <button
                type="button"
                disabled={connecting || !settings?.configured}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--mj-primary)]/40 bg-[var(--mj-primary)]/12 text-[var(--mj-text)] text-xs font-semibold hover:bg-[var(--mj-primary)]/20 disabled:opacity-50 transition cursor-pointer"
              >
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Google অ্যাকাউন্ট যুক্ত করুন
              </button>
            </div>

            {/* Connected accounts list */}
            {accounts.length === 0 ? (
              <p className="text-xs text-[var(--mj-text-muted)] py-2">
                এখনো কোনো Google Drive অ্যাকাউন্ট যুক্ত করা হয়নি।
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {accounts.map((acct) => {
                  const used = Math.max(0, Number(acct.usedBytesCache ?? acct.usedBytesByFiles ?? 0));
                  const quota = Math.max(1, Number(acct.quotaBytes || 1));
                  const pct = Math.min(100, Math.round((used / quota) * 100));
                  const isHealthy = acct.status === 'connected';
                  return (
                    <div
                      key={acct.id}
                      className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface-elevated)]/45 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-[var(--mj-text)] truncate">{acct.name}</span>
                            {isHealthy ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" /> সংযুক্ত
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-rose-400">
                                <XCircle className="w-3.5 h-3.5" /> Reconnect প্রয়োজন
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--mj-text-muted)] truncate mt-0.5">
                            {acct.bucket} · {formatNumberBn(acct.fileCount)} টি ফাইল
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={uploadingId === acct.id}
                            onClick={() => handlePickUpload(acct.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-[11px] text-[var(--mj-text)] hover:border-[var(--mj-primary)] disabled:opacity-50 cursor-pointer"
                          >
                            {uploadingId === acct.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            {uploadingId === acct.id ? `${formatNumberBn(uploadPct)}%` : 'আপলোড'}
                          </button>
                          <button
                            type="button"
                            disabled={testingId === acct.id}
                            onClick={() => void handleTest(acct.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)] text-[11px] text-[var(--mj-text)] hover:border-[var(--mj-primary)] disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${testingId === acct.id ? 'animate-spin' : ''}`} />
                            টেস্ট
                          </button>
                          <button
                            type="button"
                            disabled={connecting}
                            onClick={() => void handleReconnect(acct.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                              isHealthy
                                ? 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text)]'
                                : 'border-amber-500/50 bg-amber-500/15 text-amber-300 font-medium'
                            }`}
                          >
                            Reconnect
                          </button>
                          <button
                            type="button"
                            disabled={removingId === acct.id}
                            onClick={() => void handleRemove(acct)}
                            aria-label="অ্যাকাউন্ট সরান"
                            className="p-1.5 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-rose-400 hover:border-rose-400/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--mj-primary)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--mj-text-muted)]">
                          <span>ব্যবহৃত: {formatBytesBn(used)}</span>
                          <span>ফাঁকা: {formatBytesBn(Math.max(0, quota - used))} / মোট {formatBytesBn(quota)}</span>
                        </div>
                      </div>

                      {acct.lastError && !isHealthy && (
                        <p className="text-[11px] text-rose-300 leading-relaxed">{acct.lastError}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Safe unlink confirmation */}
      {confirmUnlink && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3 text-xs">
          <p className="text-[var(--mj-text)]">
            <strong>{confirmUnlink.account.name}</strong>-এর সাথে {formatNumberBn(confirmUnlink.fileCount)} টি ফাইল যুক্ত আছে। অ্যাকাউন্টটি সরালে কোনো ফাইল Google Drive থেকে মুছে ফেলা হবে না—শুধু তালিকা থেকে আনলিংক হবে।
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRemove(confirmUnlink.account, true)}
              className="px-3 py-1.5 rounded-lg bg-rose-500 text-white font-medium cursor-pointer"
            >
              ফাইল রেখেই আনলিংক করুন
            </button>
            <button
              type="button"
              onClick={() => setConfirmUnlink(null)}
              className="px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text)] cursor-pointer"
            >
              বাতিল
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

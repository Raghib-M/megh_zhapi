import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ToastNotice } from '../types/cloud';
import {
  connectMegaBrowserClient,
  mapMegaErrorBn,
  type MegaFileSummary,
  type MegaLiveClient,
  type MegaQuotaSummary,
  type MegaTestReport,
} from '../utils/megaBrowserClient';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';

interface MegaExperimentalPanelProps {
  onNotify: (message: string, tone?: ToastNotice['tone']) => void;
  onSaveAsLinkPool: () => void;
}

export const MegaExperimentalPanel: React.FC<MegaExperimentalPanelProps> = ({
  onNotify,
  onSaveAsLinkPool,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [connecting, setConnecting] = useState(false);
  const [client, setClient] = useState<MegaLiveClient | null>(null);
  const [quota, setQuota] = useState<MegaQuotaSummary | null>(null);
  const [files, setFiles] = useState<MegaFileSummary[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [testReport, setTestReport] = useState<MegaTestReport | null>(null);
  const [testing, setTesting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MegaFileSummary | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const clientRef = useRef<MegaLiveClient | null>(null);

  useEffect(() => {
    clientRef.current = client;
  }, [client]);

  useEffect(() => {
    return () => {
      if (clientRef.current) void clientRef.current.close();
    };
  }, []);

  const refreshMegaState = async (live: MegaLiveClient) => {
    const [q, list] = await Promise.all([
      live.getQuota().catch(() => null),
      live.listFiles().catch(() => []),
    ]);
    if (q) setQuota(q);
    setFiles(list);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setLastError(null);
    setTestReport(null);
    setConnecting(true);
    try {
      const live = await connectMegaBrowserClient({
        email,
        password,
        secondFactorCode: mfaCode.trim() || undefined,
      });
      setClient(live);
      setPassword('');
      setMfaCode('');
      await refreshMegaState(live);
      onNotify('MEGA অ্যাকাউন্ট ব্রাউজার সেশনে যুক্ত হয়েছে (পরীক্ষামূলক)।', 'success');
    } catch (err) {
      const msg = mapMegaErrorBn(err);
      setLastError(msg);
      onNotify(msg, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    const active = client;
    setClient(null);
    setQuota(null);
    setFiles([]);
    setTestReport(null);
    setConfirmDelete(null);
    if (active) await active.close();
    onNotify('MEGA ব্রাউজার সেশন বন্ধ করা হয়েছে।', 'info');
  };

  const handleRunTest = async () => {
    if (!client) return;
    setTesting(true);
    setLastError(null);
    try {
      const report = await client.testRoundTrip();
      setTestReport(report);
      onNotify(report.messageBn, report.ok ? 'success' : 'error');
    } catch (err) {
      const msg = mapMegaErrorBn(err);
      setLastError(msg);
      onNotify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleUpload = async (file: File | null) => {
    if (!client || !file) return;
    setUploading(true);
    setUploadPct(0);
    setLastError(null);
    try {
      const saved = await client.uploadFile(file, (pct) => setUploadPct(pct));
      setFiles((prev) => [saved, ...prev]);
      const q = await client.getQuota().catch(() => null);
      if (q) setQuota(q);
      onNotify(`"${saved.name}" MEGA-তে আপলোড হয়েছে।`, 'success');
    } catch (err) {
      const msg = mapMegaErrorBn(err);
      setLastError(msg);
      onNotify(msg, 'error');
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const handleDownload = async (file: MegaFileSummary) => {
    if (!client) return;
    setBusyFileId(file.id);
    try {
      const blob = await client.downloadFile(file);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onNotify(mapMegaErrorBn(err), 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteConfirmed = async (file: MegaFileSummary) => {
    if (!client) return;
    setBusyFileId(file.id);
    setConfirmDelete(null);
    try {
      await client.deleteFile(file);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      const q = await client.getQuota().catch(() => null);
      if (q) setQuota(q);
      onNotify(`"${file.name}" MEGA থেকে মুছে ফেলা হয়েছে।`, 'success');
    } catch (err) {
      onNotify(mapMegaErrorBn(err), 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const usedPct =
    quota && quota.totalBytes > 0 ? Math.min(100, Math.round((quota.usedBytes / quota.totalBytes) * 100)) : 0;

  return (
    <section className="rounded-2xl border border-[#E58A9E]/35 bg-[var(--mj-surface)]/95 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 flex-wrap">
            <FlaskConical className="w-4 h-4 text-[#E58A9E]" />
            <h2 className="text-sm font-semibold text-[var(--mj-text)]">
              MEGA ফ্রি অ্যাকাউন্ট — ব্রাউজার সংযোগ
            </h2>
            <span className="text-[10px] font-semibold px-2 py-0.5 border border-amber-500/45 text-amber-300 rounded">
              পরীক্ষামূলক (Experimental)
            </span>
          </div>
          <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
            সাধারণ ফ্রি MEGA অ্যাকাউন্টের কোনো অফিসিয়াল ওয়েব API নেই। তাই অনঅফিশিয়াল{' '}
            <code className="font-mono text-[11px] text-[var(--mj-text)]">megajs</code> লাইব্রেরিটি সরাসরি আপনার ব্রাউজারে চালানো হয় (এর এনক্রিপশন Cloudflare Function-এর জন্য অতিরিক্ত ভারী)। পাসওয়ার্ড কখনো সার্ভারে পাঠানো বা সংরক্ষণ করা হয় না।
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveAsLinkPool}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs text-[var(--mj-text)] hover:border-[#E58A9E] cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#E58A9E]" />
            <span>সেভড লিংক হিসেবে রাখুন</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E58A9E]/18 border border-[#E58A9E]/45 text-xs font-medium text-[var(--mj-text)] hover:bg-[#E58A9E]/28 cursor-pointer"
          >
            {expanded ? 'লুকান' : 'পরীক্ষামূলক সংযোগ খুলুন'}
          </button>
        </div>
      </div>

      {/* Clear Proton Drive link-only notice */}
      <div className="rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mj-text-muted)]">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
          <span>
            <strong className="text-[var(--mj-text)]">Proton Drive:</strong> কোনো পাবলিক ওয়েব API না থাকায় এটি শুধুমাত্র{' '}
            <strong>সেভড লিংক (Link-only)</strong> হিসেবেই রাখা হয়েছে—কোনো ভুয়া সংযোগ দেখানো হয় না।
          </span>
        </div>
        <a
          href="https://drive.proton.me"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[#A78BFA] hover:underline"
        >
          drive.proton.me <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {expanded && (
        <div className="pt-2 border-t border-[var(--mj-border)]/70 space-y-4">
          {!client ? (
            <form onSubmit={handleConnect} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--mj-text)]">MEGA ইমেইল</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="off"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--mj-bg)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] outline-none focus:border-[#E58A9E]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--mj-text)]">MEGA পাসওয়ার্ড (শুধু এই ট্যাবে)</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="off"
                    className="w-full px-3 py-2 pr-9 rounded-lg bg-[var(--mj-bg)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] outline-none focus:border-[#E58A9E]"
                  />
                  <button
                    type="button"
                    aria-label="পাসওয়ার্ড দেখুন বা লুকান"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--mj-text-muted)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--mj-text)]">2FA কোড (চালু থাকলে)</label>
                <input
                  type="text"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="ঐচ্ছিক ৬ সংখ্যা"
                  inputMode="numeric"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--mj-bg)] border border-[var(--mj-border)] text-xs text-[var(--mj-text)] font-mono outline-none focus:border-[#E58A9E]"
                />
              </div>

              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--mj-text-muted)]">
                  MEGA S4 (অফিশিয়াল S3 API) ব্যবহার করতে চাইলে উপরের S3 ফর্ম থেকে নিরাপদে যুক্ত করুন।
                </span>
                <button
                  type="submit"
                  disabled={connecting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E58A9E] text-[#111520] text-xs font-semibold hover:brightness-105 disabled:opacity-55 cursor-pointer"
                >
                  {connecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  ব্রাউজারে সংযুক্ত করুন
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--mj-text)]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{client.email}</span>
                    <span className="text-[10px] text-amber-300 font-normal">(কেবল এই ট্যাব)</span>
                  </div>
                  {quota && (
                    <p className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
                      ব্যবহৃত: {formatBytesBn(quota.usedBytes)} / মোট {formatBytesBn(quota.totalBytes)} ({formatNumberBn(usedPct)}%)
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      void handleUpload(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E58A9E]/20 border border-[#E58A9E]/45 text-xs font-medium text-[var(--mj-text)] cursor-pointer disabled:opacity-55"
                  >
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{uploading ? `${formatNumberBn(uploadPct)}%` : 'আপলোড'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleRunTest()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs text-[var(--mj-text)] cursor-pointer disabled:opacity-55"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                    <span>বাস্তব টেস্ট</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnect()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] text-xs text-[var(--mj-text-muted)] hover:text-rose-400 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>বিচ্ছিন্ন</span>
                  </button>
                </div>
              </div>

              {testReport && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                    testReport.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {testReport.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                  <span>
                    {testReport.messageBn} (Write: {testReport.steps.write ? '✓' : '×'}, Read: {testReport.steps.read ? '✓' : '×'}, Delete: {testReport.steps.delete ? '✓' : '×'})
                  </span>
                </div>
              )}

              {/* Files in MEGA root */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-[var(--mj-text-muted)]">
                  মূল ফোল্ডারের ফাইলসমূহ ({formatNumberBn(files.length)})
                </div>
                {files.length === 0 ? (
                  <p className="text-xs text-[var(--mj-text-muted)] py-2">কোনো ফাইল পাওয়া যায়নি।</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {files.slice(0, 40).map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--mj-text)]">{f.name}</div>
                          <div className="text-[10px] text-[var(--mj-text-muted)] tabular-nums">
                            {formatBytesBn(f.size)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyFileId === f.id}
                            aria-label="ডাউনলোড"
                            onClick={() => void handleDownload(f)}
                            className="p-1.5 rounded border border-[var(--mj-border)] text-[var(--mj-text)] hover:border-[#E58A9E] cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyFileId === f.id}
                            aria-label="মুছে ফেলুন"
                            onClick={() => setConfirmDelete(f)}
                            className="p-1.5 rounded border border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-rose-400 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {lastError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{lastError}</p>
                <button
                  type="button"
                  onClick={onSaveAsLinkPool}
                  className="text-[11px] font-semibold underline underline-offset-2 text-amber-300 cursor-pointer"
                >
                  MEGA-কে সেভড লিংক হিসেবে সংরক্ষণ করুন →
                </button>
              </div>
            </div>
          )}

          {confirmDelete && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-3.5 space-y-2 text-xs">
              <p className="text-[var(--mj-text)]">
                আপনি কি নিশ্চিত যে <strong>{confirmDelete.name}</strong> MEGA থেকে স্থায়ীভাবে মুছে ফেলতে চান?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDeleteConfirmed(confirmDelete)}
                  className="px-3 py-1 rounded-lg bg-rose-500 text-white font-medium cursor-pointer"
                >
                  হ্যাঁ, মুছে ফেলুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="px-3 py-1 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text)] cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

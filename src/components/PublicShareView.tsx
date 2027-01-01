import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Lock, ShieldAlert } from 'lucide-react';
import { fetchPublicShare, type PublicSharePayload } from '../services/vaultApi';
import { isActiveContentFile, isSafeDownloadUrl } from '../utils/fileHelpers';
import { CATEGORY_LABELS_BN, formatBytesBn, formatDateTimeBn } from '../utils/formatBn';
import { FileTypeIcon } from './FileTypeIcon';
import { MeghjhanpiLogo } from './MeghjhanpiLogo';

interface PublicShareViewProps {
  shareToken: string;
}

export const PublicShareView: React.FC<PublicShareViewProps> = ({ shareToken }) => {
  const [payload, setPayload] = useState<PublicSharePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicShare(shareToken)
      .then((res) => {
        if (!active) return;
        setPayload(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'এই পোস্টকার্ড লিংকটি মেয়াদোত্তীর্ণ, বাতিল অথবা অকার্যকর।'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareToken]);

  const file = payload?.file;
  const share = payload?.share;
  const safePreview = file && isSafeDownloadUrl(file.previewUrl) ? file.previewUrl : '';
  const safeDownload = file && isSafeDownloadUrl(file.downloadUrl) ? file.downloadUrl : '';
  const unsafeActive = file ? isActiveContentFile(file.extension, file.mimeType) : false;
  const isImage = file?.category === 'image' && !unsafeActive;
  const isVideo = file?.category === 'video';
  const isAudio = file?.category === 'audio';
  const isPdf = file ? file.extension.toLowerCase() === 'pdf' || file.mimeType === 'application/pdf' : false;

  return (
    <div className="min-h-dvh bg-[#0B1026] text-[#F6F1E7] flex flex-col">
      <header className="flex items-center justify-between px-5 sm:px-8 h-16 border-b border-[#C9A45C]/25">
        <div className="flex items-center gap-2.5">
          <MeghjhanpiLogo size={26} animated={false} />
          <span className="mj-font-display text-lg tracking-wide text-[#F6F1E7]">
            মেঘঝাঁপি · পোস্টকার্ড
          </span>
        </div>
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#C9A45C] hover:underline"
        >
          <span>মূল ভল্ট</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {loading && (
          <div className="w-full max-w-xl border border-[#C9A45C]/35 bg-[#101A33] p-8 text-center text-sm text-[#F6F1E7]/75">
            পোস্টকার্ড খোলা হচ্ছে…
          </div>
        )}

        {!loading && error && (
          <div className="w-full max-w-lg border border-[#F0803C]/50 bg-[#101A33] p-8 text-center space-y-4">
            <ShieldAlert className="w-9 h-9 text-[#F0803C] mx-auto" />
            <h1 className="mj-font-display text-2xl text-[#F6F1E7]">লিংকটি পাওয়া যায়নি</h1>
            <p className="text-sm text-[#F6F1E7]/80 leading-relaxed">{error}</p>
            <div className="pt-2 flex items-center justify-center gap-2 text-xs text-[#C9A45C]/80">
              <Lock className="w-3.5 h-3.5" />
              <span>মেয়াদ শেষ হলে বা বাতিল করলে ফাইলটি আর খোলা যায় না।</span>
            </div>
          </div>
        )}

        {!loading && !error && share && file && (
          <article className="w-full max-w-3xl border-2 border-[#C9A45C] bg-[#0F172F] p-3 sm:p-4 shadow-2xl">
            <div className="border border-dashed border-[#C9A45C]/50 p-5 sm:p-7 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs text-[#C9A45C]">একটি সুরক্ষিত স্মৃতির পোস্টকার্ড</p>
                  <h1 className="mj-font-display text-2xl sm:text-3xl text-[#F6F1E7] break-words">
                    {share.title}
                  </h1>
                </div>
                <div className="w-12 h-14 border border-[#F0803C] flex items-center justify-center text-[10px] text-[#F0803C] shrink-0">
                  ডাক
                </div>
              </div>

              {share.messageBn && (
                <p className="text-sm sm:text-base text-[#F6F1E7]/88 leading-relaxed whitespace-pre-wrap">
                  {share.messageBn}
                </p>
              )}

              {/* Preview Stage */}
              <div className="border border-white/12 bg-[#070B19] p-3 sm:p-4 flex items-center justify-center min-h-[200px]">
                {safePreview && isImage && (
                  <img
                    src={safePreview}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                    className="max-h-[60vh] max-w-full object-contain rounded"
                  />
                )}
                {safePreview && isVideo && (
                  <video
                    src={safePreview}
                    controls
                    playsInline
                    className="max-h-[60vh] max-w-full rounded bg-black"
                  />
                )}
                {safePreview && isAudio && (
                  <div className="w-full max-w-md py-6 space-y-3 text-center">
                    <FileTypeIcon category={file.category} extension={file.extension} size="lg" />
                    <audio src={safePreview} controls className="w-full" />
                  </div>
                )}
                {safePreview && isPdf && (
                  <iframe
                    src={safePreview}
                    title={file.name}
                    className="w-full h-[60vh] bg-white rounded border border-white/15"
                  />
                )}
                {(!safePreview || (!isImage && !isVideo && !isAudio && !isPdf)) && (
                  <div className="py-10 text-center space-y-3">
                    <FileText className="w-10 h-10 text-[#C9A45C] mx-auto" />
                    <p className="text-sm text-[#F6F1E7]/85">{file.name}</p>
                    <p className="text-xs text-[#F6F1E7]/60">
                      সরাসরি নিচের বোতাম থেকে ফাইলটি নামিয়ে দেখুন।
                    </p>
                  </div>
                )}
              </div>

              {/* Single-file details & streaming download */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#C9A45C]/30">
                <div className="min-w-0 space-y-0.5 text-xs text-[#F6F1E7]/75">
                  <div className="font-medium text-sm text-[#F6F1E7] truncate">{file.name}</div>
                  <div className="tabular-nums">
                    {CATEGORY_LABELS_BN[file.category]} · {formatBytesBn(file.size)} · মেয়াদ:{' '}
                    {formatDateTimeBn(new Date(share.expiresAt))}
                  </div>
                </div>

                {safeDownload && (
                  <a
                    href={safeDownload}
                    download={file.name}
                    rel="noopener noreferrer"
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 bg-[#C9A45C] text-[#0B1026] text-xs sm:text-sm font-semibold hover:opacity-90 transition shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>নামিয়ে নিন</span>
                  </a>
                )}
              </div>
            </div>
          </article>
        )}
      </main>
    </div>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ClipboardPaste,
  Download,
  FileText,
  FolderUp,
  Mic,
  Plus,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { buildSimpleMultiPagePdf, detectDocumentBounds, type DocumentBounds } from '../utils/documentScanner';
import { formatNumberBn } from '../utils/formatBn';
import { formatDurationBn } from '../utils/livingCalendar';

export type CaptureTab = 'scanner' | 'voice' | 'quick';
type ScanFilter = 'original' | 'bw' | 'bright';

interface ScannedPage {
  id: string;
  name: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  jpegBytes: Uint8Array;
  bounds: DocumentBounds;
  filter: ScanFilter;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function processImageFileToScanPage(
  file: File,
  filter: ScanFilter = 'bright'
): Promise<ScannedPage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
      el.src = url;
    });

    // Detect document edges on a compact analysis canvas
    const analysisW = 160;
    const analysisH = Math.max(80, Math.round((img.height / Math.max(1, img.width)) * analysisW));
    const aCanvas = document.createElement('canvas');
    aCanvas.width = analysisW;
    aCanvas.height = analysisH;
    const aCtx = aCanvas.getContext('2d');
    let bounds: DocumentBounds = { topPct: 4, rightPct: 96, bottomPct: 96, leftPct: 4, confidence: 0.4 };
    if (aCtx) {
      aCtx.drawImage(img, 0, 0, analysisW, analysisH);
      const imageData = aCtx.getImageData(0, 0, analysisW, analysisH);
      bounds = detectDocumentBounds(imageData.data, analysisW, analysisH);
    }

    // Crop to detected document bounds and apply contrast preset
    const sx = Math.floor((bounds.leftPct / 100) * img.width);
    const sy = Math.floor((bounds.topPct / 100) * img.height);
    const sw = Math.max(32, Math.floor(((bounds.rightPct - bounds.leftPct) / 100) * img.width));
    const sh = Math.max(32, Math.floor(((bounds.bottomPct - bounds.topPct) / 100) * img.height));

    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (outCtx) {
      if (filter === 'bw') outCtx.filter = 'grayscale(100%) contrast(1.45) brightness(1.08)';
      else if (filter === 'bright') outCtx.filter = 'contrast(1.18) brightness(1.06)';
      else outCtx.filter = 'none';
      outCtx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    }

    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.82);
    return {
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      dataUrl,
      widthPx: outW,
      heightPx: outH,
      jpegBytes: dataUrlToUint8Array(dataUrl),
      bounds,
      filter,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface CaptureStudioPanelProps {
  initialTab?: CaptureTab;
  onUploadFile?: (file: File) => void;
  onSaveTranscriptNote?: (title: string, content: string) => Promise<void> | void;
  onTriggerFolderUpload?: () => void;
  onTriggerQuickNote?: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const CaptureStudioPanel: React.FC<CaptureStudioPanelProps> = ({
  initialTab = 'scanner',
  onUploadFile,
  onSaveTranscriptNote,
  onTriggerFolderUpload,
  onTriggerQuickNote,
  onNotify,
}) => {
  const [tab, setTab] = useState<CaptureTab>(initialTab);
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [scanFilter, setScanFilter] = useState<ScanFilter>('bright');
  const [processingScan, setProcessingScan] = useState(false);
  const [scanDragging, setScanDragging] = useState(false);
  const [pdfTitle, setPdfTitle] = useState('স্ক্যান-নথি');
  const [buildingPdf, setBuildingPdf] = useState(false);

  // Voice memo & Bengali transcription state
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [voiceNoteTitle, setVoiceNoteTitle] = useState('ভয়েস মেমো');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const timerRef = useRef<number | null>(null);

  const notify = useCallback(
    (msg: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      if (onNotify) onNotify(msg, tone);
    },
    [onNotify]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, [recordedUrl]);

  const handleScanFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setProcessingScan(true);
    try {
      const added: ScannedPage[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        added.push(await processImageFileToScanPage(file, scanFilter));
      }
      setPages((prev) => [...prev, ...added]);
      if (added.length > 0) {
        notify(`${formatNumberBn(added.length)} টি পাতা স্ক্যান করা হয়েছে।`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ছবি স্ক্যান করা যায়নি।', 'error');
    } finally {
      setProcessingScan(false);
    }
  };

  const handleBuildPdf = (mode: 'download' | 'upload') => {
    if (pages.length === 0) return;
    setBuildingPdf(true);
    try {
      const pdfBytes = buildSimpleMultiPagePdf(
        pages.map((p) => ({
          jpegBytes: p.jpegBytes,
          widthPx: p.widthPx,
          heightPx: p.heightPx,
        }))
      );
      const safeName = `${(pdfTitle.trim() || 'স্ক্যান-নথি').replace(/[\\/:*?"<>|]/g, '-')}.pdf`;
      const buffer = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(buffer).set(pdfBytes);
      const blob = new Blob([buffer], { type: 'application/pdf' });

      if (mode === 'upload' && onUploadFile) {
        const pdfFile = new File([blob], safeName, { type: 'application/pdf' });
        onUploadFile(pdfFile);
        notify(`“${safeName}” ঝাঁপিতে জমা দেওয়া হচ্ছে।`, 'success');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify(`“${safeName}” ডাউনলোড হয়েছে।`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF তৈরি করা যায়নি।', 'error');
    } finally {
      setBuildingPdf(false);
    }
  };

  const startVoiceMemo = async () => {
    setVoiceNotice(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
      setRecordedBlob(null);
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const recog = new SpeechCtor();
        recog.lang = 'bn-BD';
        recog.continuous = true;
        recog.interimResults = true;
        recog.onresult = (event) => {
          const lines: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            const text = event.results[i][0]?.transcript || '';
            if (text) lines.push(text.trim());
          }
          setTranscript(lines.join(' '));
        };
        recog.onerror = () => {
          setVoiceNotice('বাংলা লিপ্যন্তর এই ব্রাউজারে সাময়িকভাবে বন্ধ আছে — অডিও রেকর্ডিং চলবে।');
        };
        recog.start();
        recognitionRef.current = recog;
      } catch {
        setVoiceNotice('বাংলা ভয়েস লিপ্যন্তর শুরু করা যায়নি।');
      }
    } else {
      setVoiceNotice('এই ব্রাউজারে স্বয়ংক্রিয় বাংলা লিপ্যন্তর নেই — সরাসরি লিখে বা অডিও সংরক্ষণ করতে পারেন।');
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          setRecordedBlob(blob);
          setRecordedUrl(URL.createObjectURL(blob));
          stream.getTracks().forEach((t) => t.stop());
        };
        recorder.start();
        mediaRecorderRef.current = recorder;
        setRecording(true);
        setElapsedSec(0);
        timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
      } catch {
        setVoiceNotice('মাইক্রোফোনের অনুমতি পাওয়া যায়নি। নিচে হাতে লিখেও নোট সংরক্ষণ করতে পারেন।');
        setRecording(false);
      }
    } else {
      setVoiceNotice('এই পরিবেশে মাইক্রোফোন রেকর্ডিং অনুপস্থিত। নিচে বাংলা টেক্সট লিখে সংরক্ষণ করতে পারেন।');
      setRecording(false);
    }
  };

  const stopVoiceMemo = () => {
    setRecording(false);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const saveVoiceMemoToVault = async () => {
    const cleanTitle = (voiceNoteTitle.trim() || 'ভয়েস মেমো').replace(/[\\/:*?"<>|]/g, '-');
    if (recordedBlob && onUploadFile) {
      const ext = recordedBlob.type.includes('mp4') ? 'm4a' : 'webm';
      const file = new File([recordedBlob], `${cleanTitle}.${ext}`, { type: recordedBlob.type || 'audio/webm' });
      onUploadFile(file);
    }
    if (transcript.trim() && onSaveTranscriptNote) {
      await onSaveTranscriptNote(cleanTitle, transcript.trim());
    }
    notify('ভয়েস মেমো সংরক্ষণ করা হয়েছে।', 'success');
  };

  const formattedDuration = formatDurationBn(elapsedSec);

  return (
    <div className="space-y-5">
      {/* Clean underline tabs — zero pill spam */}
      <div
        role="tablist"
        aria-label="সংগ্রহের মাধ্যম"
        className="flex items-center gap-5 border-b border-[var(--mj-border)] text-sm overflow-x-auto"
      >
        {([
          { id: 'scanner', label: 'নথি স্ক্যানার', icon: Camera },
          { id: 'voice', label: 'ভয়েস মেমো', icon: Mic },
          { id: 'quick', label: 'দ্রুত সংগ্রহ', icon: Plus },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative inline-flex items-center gap-2 py-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active ? 'text-[var(--mj-text)] font-medium' : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              <Icon className="w-4 h-4 text-[var(--mj-accent)]" />
              <span>{item.label}</span>
              {active && <span aria-hidden="true" className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[var(--mj-accent)]" />}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Document Scanner */}
      {tab === 'scanner' && (
        <div className="space-y-4">
          <input
            ref={scanInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleScanFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {([
                { id: 'bright', label: 'উজ্জ্বল নথি' },
                { id: 'bw', label: 'সাদা-কালো' },
                { id: 'original', label: 'মূল রঙ' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScanFilter(opt.id)}
                  className={`min-h-[34px] px-3 border cursor-pointer transition-colors ${
                    scanFilter === opt.id
                      ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/15 text-[var(--mj-text)] font-medium'
                      : 'border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              disabled={processingScan}
              className="min-h-[38px] inline-flex items-center gap-2 px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{processingScan ? 'কিনারা খোঁজা হচ্ছে…' : 'পাতা তুলুন বা ছবি দিন'}</span>
            </button>
          </div>

          {pages.length === 0 ? (
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setScanDragging(true);
              }}
              onDragLeave={() => setScanDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setScanDragging(false);
                void handleScanFilesSelected(e.dataTransfer.files);
              }}
              className={`w-full py-10 px-4 border border-dashed flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors ${
                scanDragging
                  ? 'border-[var(--mj-accent)] bg-[var(--mj-accent)]/12'
                  : 'border-[var(--mj-accent)]/45 bg-[var(--mj-bg)]/50 hover:border-[var(--mj-accent)]'
              }`}
            >
              <FileText className="w-7 h-7 text-[var(--mj-accent)]" />
              <div className="text-sm font-medium text-[var(--mj-text)]">
                {scanDragging
                  ? 'এখানে ছবি ছেড়ে দিন — কিনারা কাটা শুরু হবে'
                  : 'কাগজের কিনারা স্বয়ংক্রিয়ভাবে কেটে বহু-পাতার PDF তৈরি করুন'}
              </div>
              <div className="text-xs text-[var(--mj-text-muted)]">
                ছবি ড্রপ করুন বা ক্লিক করে তুলুন — সব কাজ আপনার ব্রাউজারেই হয়।
              </div>
            </button>
          ) : (
            <div className="space-y-4">
              {pages.length > 1 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPages([])}
                    className="text-xs text-[var(--mj-text-muted)] hover:text-[#F0803C] cursor-pointer"
                  >
                    সব পাতা মুছুন ({formatNumberBn(pages.length)})
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pages.map((page, idx) => (
                  <figure
                    key={page.id}
                    className="border border-[var(--mj-border)] bg-[var(--mj-bg)] overflow-hidden"
                  >
                    <div className="relative aspect-[3/4] overflow-hidden">
                      <img src={page.dataUrl} alt={`পাতা ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPages((prev) => prev.filter((p) => p.id !== page.id))}
                        aria-label={`পাতা ${idx + 1} মুছুন`}
                        className="absolute top-2 right-2 p-1.5 bg-[#0B1026]/80 text-[#F6F1E7] hover:text-[#F0803C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <figcaption className="px-2.5 py-1.5 text-[11px] flex items-center justify-between text-[var(--mj-text-muted)] tabular-nums">
                      <span>পাতা {formatNumberBn(idx + 1)}</span>
                      <span>{page.bounds.confidence >= 0.75 ? 'কিনারা শনাক্ত' : 'স্বাভাবিক ক্রপ'}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-[var(--mj-border)]">
                <input
                  type="text"
                  value={pdfTitle}
                  onChange={(e) => setPdfTitle(e.target.value)}
                  aria-label="PDF ফাইলের নাম"
                  placeholder="PDF ফাইলের নাম"
                  className="flex-1 min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-bg)] text-sm outline-none focus:border-[var(--mj-accent)]"
                />
                <button
                  type="button"
                  disabled={buildingPdf}
                  onClick={() => handleBuildPdf('download')}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 border border-[var(--mj-border)] text-xs text-[var(--mj-text)] hover:border-[var(--mj-accent)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF ডাউনলোড</span>
                </button>
                {onUploadFile && (
                  <button
                    type="button"
                    disabled={buildingPdf}
                    onClick={() => handleBuildPdf('upload')}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>ঝাঁপিতে রাখুন ({formatNumberBn(pages.length)} পাতা)</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Voice Memo + Bengali Transcription */}
      {tab === 'voice' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 p-4">
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--mj-text)]">
                {recording ? 'কথা শুনছি ও বাংলায় লিখছি…' : 'ভয়েস মেমো রেকর্ড করুন'}
              </div>
              <div className="text-xs text-[var(--mj-text-muted)] tabular-nums">
                সময়কাল: {formattedDuration} · ভাষা: বাংলা (bn-BD)
              </div>
            </div>
            <button
              type="button"
              onClick={recording ? stopVoiceMemo : () => void startVoiceMemo()}
              className={`min-h-[40px] inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold cursor-pointer ${
                recording
                  ? 'bg-[#F0803C] text-[#0B1026]'
                  : 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)]'
              }`}
            >
              {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{recording ? 'থামুন' : 'রেকর্ড শুরু করুন'}</span>
            </button>
          </div>

          {voiceNotice && (
            <p className="text-xs text-[var(--mj-accent)] leading-relaxed">{voiceNotice}</p>
          )}

          {recordedUrl && (
            <audio controls src={recordedUrl} className="w-full h-10" />
          )}

          <div className="space-y-2">
            <input
              type="text"
              value={voiceNoteTitle}
              onChange={(e) => setVoiceNoteTitle(e.target.value)}
              aria-label="ভয়েস মেমোর শিরোনাম"
              placeholder="মেমোর শিরোনাম"
              className="w-full min-h-[38px] px-3 border border-[var(--mj-border)] bg-[var(--mj-bg)] text-sm outline-none focus:border-[var(--mj-accent)]"
            />
            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={4}
              aria-label="বাংলা লিপ্যন্তর"
              placeholder="কথা বললে এখানে বাংলা লেখা উঠবে — চাইলে নিজেও সম্পাদনা করতে পারবেন…"
              className="w-full p-3 border border-[var(--mj-border)] bg-[var(--mj-bg)] text-sm leading-relaxed outline-none focus:border-[var(--mj-accent)] resize-y"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!recordedBlob && !transcript.trim()}
              onClick={() => void saveVoiceMemoToVault()}
              className="min-h-[38px] inline-flex items-center gap-2 px-4 bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>মেমো ও লেখা সংরক্ষণ করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Quick Capture Hub */}
      {tab === 'quick' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTab('scanner')}
            className="flex items-start gap-3 p-4 border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 text-left hover:border-[var(--mj-accent)] cursor-pointer transition-colors"
          >
            <Camera className="w-5 h-5 text-[var(--mj-accent)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--mj-text)]">নথি স্ক্যান ও PDF</div>
              <div className="text-xs text-[var(--mj-text-muted)]">রসিদ বা বইয়ের পাতা তুলে সঙ্গে সঙ্গে বহু-পাতার PDF বানান।</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onTriggerFolderUpload) onTriggerFolderUpload();
              else notify('মূল ঝাঁপি থেকে পুরো ফোল্ডার আপলোড করা যাবে।', 'info');
            }}
            className="flex items-start gap-3 p-4 border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 text-left hover:border-[var(--mj-accent)] cursor-pointer transition-colors"
          >
            <FolderUp className="w-5 h-5 text-[var(--mj-accent)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--mj-text)]">পুরো ফোল্ডার আপলোড</div>
              <div className="text-xs text-[var(--mj-text-muted)]">সাবফোল্ডারের কাঠামো ঠিক রেখেই একসাথে সব ফাইল আনুন।</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onTriggerQuickNote) onTriggerQuickNote();
              else setTab('voice');
            }}
            className="flex items-start gap-3 p-4 border border-[var(--mj-border)] bg-[var(--mj-bg)]/55 text-left hover:border-[var(--mj-accent)] cursor-pointer transition-colors"
          >
            <FileText className="w-5 h-5 text-[var(--mj-accent)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--mj-text)]">দ্রুত টেক্সট ফাইল / নোট</div>
              <div className="text-xs text-[var(--mj-text-muted)]">তাৎক্ষণিক ভাবনা বা লিংক এক ক্লিকে পদ্মপুকুরে রাখুন।</div>
            </div>
          </button>

          <div className="flex items-start gap-3 p-4 border border-[var(--mj-border)] bg-[var(--mj-bg)]/55">
            <ClipboardPaste className="w-5 h-5 text-[#5FC9BC] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--mj-text)]">পেস্ট ও শেয়ার টার্গেট</div>
              <div className="text-xs text-[var(--mj-text-muted)]">
                যেকোনো সময় Ctrl+V করে স্ক্রিনশট/ছবি দিন, বা ফোন থেকে “মেঘঝাঁপি”-তে শেয়ার করুন।
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface CaptureStudioModalProps extends CaptureStudioPanelProps {
  open: boolean;
  onClose: () => void;
}

export const CaptureStudioModal: React.FC<CaptureStudioModalProps> = ({
  open,
  onClose,
  ...panelProps
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060914]/72 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="সংগ্রহ ও স্ক্যান স্টুডিও"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-[var(--mj-accent)]/45 bg-[var(--mj-surface)] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-xs text-[var(--mj-accent)]">সংগ্রহ স্টুডিও · ব্রাউজারেই প্রক্রিয়াজাত</p>
            <h2 className="mj-font-display text-2xl text-[var(--mj-text)]">নতুন স্মৃতি সংগ্রহ করুন</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-[var(--mj-border)] text-[var(--mj-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <CaptureStudioPanel {...panelProps} />
      </div>
    </div>
  );
};

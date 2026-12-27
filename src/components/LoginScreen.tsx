import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  CloudRain,
  Delete,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { MeghjhanpiLogo } from './MeghjhanpiLogo';
import { MeghjhanpiWordmark, readStoredWordmarkStyle, type WordmarkStyle } from './MeghjhanpiWordmark';
import { MonsoonSkyAmbient } from './MonsoonSkyAmbient';
import { AnimatedText } from './AnimatedText';
import { toAsciiDigits, toBengaliDigits } from '../utils/phoneHelpers';
import type { ThemeMode } from '../types/cloud';

interface LoginScreenProps {
  theme: ThemeMode;
  wordmarkStyle?: WordmarkStyle;
  ambientEnabled?: boolean;
  onToggleAmbient?: () => void;
  onToggleTheme: () => void;
  onSignIn: (pin: string) => Promise<boolean>;
  signingIn: boolean;
  authError: string | null;
  onClearError: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'DEL'];
const PIN_LENGTH = 4;

const TAGLINE_PHRASES = [
  'সুরক্ষিত পিন লকে আপনার ব্যক্তিগত ফাইল ও নোট…',
  'কম্পিউটার ও মোবাইলে একই মেঘঝাঁপি…',
  'ছবি, ডকুমেন্ট ও স্মৃতি এক জায়গায়…',
  '৪ সংখ্যার সিকিউরিটি পিন দিয়ে ঝটপট প্রবেশ করুন…',
];

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  wordmarkStyle,
  ambientEnabled = true,
  onToggleAmbient,
  onToggleTheme,
  onSignIn,
  signingIn,
  authError,
  onClearError,
}) => {
  const activeWordmark = wordmarkStyle || readStoredWordmarkStyle();
  const [pin, setPin] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const bgUrl =
    theme === 'dark'
      ? '/src/assets/images/monsoon_sky_dark_1798293596301.jpg'
      : '/src/assets/images/monsoon_paper_light_1798293596267.jpg';

  const triggerShake = useCallback(() => {
    setShakeKey((k) => k + 1);
  }, []);

  const attemptLogin = useCallback(
    async (pinValue: string) => {
      if (pinValue.length !== PIN_LENGTH) {
        setLocalError('অনুগ্রহ করে ৪ সংখ্যার সিকিউরিটি পিন লিখুন।');
        triggerShake();
        return;
      }

      setLocalError(null);
      const ok = await onSignIn(pinValue);
      if (ok) {
        setUnlocking(true);
      } else {
        setPin('');
        triggerShake();
      }
    },
    [onSignIn, triggerShake]
  );

  const handleDigit = useCallback(
    (key: string) => {
      if (signingIn || unlocking) return;
      if (authError) onClearError();
      if (localError) setLocalError(null);

      if (key === 'C') {
        setPin('');
        return;
      }
      if (key === 'DEL') {
        setPin((prev) => prev.slice(0, -1));
        return;
      }
      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        return prev + key;
      });
    },
    [authError, localError, onClearError, signingIn, unlocking]
  );

  // Keyboard support for direct PIN entry
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleDigit('DEL');
        return;
      }
      if (e.key === 'Enter' && pin.length === PIN_LENGTH) {
        e.preventDefault();
        void attemptLogin(pin);
        return;
      }
      const ascii = toAsciiDigits(e.key);
      if (/^\d$/.test(ascii)) {
        e.preventDefault();
        handleDigit(ascii);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attemptLogin, handleDigit, pin]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptLogin(pin);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    setParallax({ x: Number((nx * -9).toFixed(1)), y: Number((ny * -7).toFixed(1)) });
  };

  const displayError = localError || authError;

  return (
    <div
      onPointerMove={handlePointerMove}
      className="relative min-h-screen w-full overflow-hidden bg-[var(--mj-bg)] text-[var(--mj-text)] flex flex-col"
    >
      {/* Monsoon sky background */}
      <img
        src={bgUrl}
        alt=""
        referrerPolicy="no-referrer"
        aria-hidden="true"
        style={{
          transform: `scale(1.05) translate3d(${parallax.x}px, ${parallax.y}px, 0)`,
        }}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-55 dark:opacity-75 transition-transform duration-500 ease-out"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[var(--mj-bg)]/50 via-[var(--mj-bg)]/64 to-[var(--mj-bg)]/94"
      />

      {/* Ambient drifting clouds, rain & motes */}
      <MonsoonSkyAmbient enabled={ambientEnabled} intensity="full" />

      {/* Top bar */}
      <header className="relative z-10 flex items-center justify-between px-6 md:px-10 min-[1600px]:px-14 h-[64px] md:h-[72px] shrink-0">
        <div className="group flex items-center gap-3">
          <MeghjhanpiLogo size={36} animated={ambientEnabled} />
          <MeghjhanpiWordmark variant={activeWordmark} size="md" animated={ambientEnabled} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onToggleAmbient && (
            <button
              type="button"
              onClick={onToggleAmbient}
              aria-label={ambientEnabled ? 'বৃষ্টি ও মেঘের অ্যানিমেশন বন্ধ করুন' : 'বৃষ্টি ও মেঘের অ্যানিমেশন চালু করুন'}
              title={ambientEnabled ? 'বৃষ্টি ও মেঘ চালু' : 'বৃষ্টি ও মেঘ বন্ধ'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs backdrop-blur transition cursor-pointer whitespace-nowrap ${
                ambientEnabled
                  ? 'border-[var(--mj-secondary)]/45 bg-[var(--mj-secondary)]/12 text-[var(--mj-text)]'
                  : 'border-[var(--mj-border)] bg-[var(--mj-surface)]/80 text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)]'
              }`}
            >
              <CloudRain className={`w-3.5 h-3.5 ${ambientEnabled ? 'text-[var(--mj-secondary)] mj-icon-bob' : ''}`} />
              <span className="hidden sm:inline">{ambientEnabled ? 'বৃষ্টি চালু' : 'বৃষ্টি বন্ধ'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'কাগজবেলা হালকা থিম চালু করুন' : 'মেঘরাত গাঢ় থিম চালু করুন'}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-surface)]/80 backdrop-blur text-xs text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[var(--mj-accent)] mj-theme-icon" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[var(--mj-primary)] mj-theme-icon" />
            )}
            <span>{theme === 'dark' ? 'কাগজবেলা' : 'মেঘরাত'}</span>
          </button>
        </div>
      </header>

      {/* Main split showcase */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 min-[1600px]:px-14 py-4 md:py-6 mj-tv-short-compact">
        <div className="w-full max-w-6xl min-[1600px]:max-w-[1380px] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 min-[1600px]:gap-16 items-center">
          {/* Left: Animated Bengali brand story */}
          <div className="lg:col-span-7 space-y-5 lg:space-y-6 order-2 lg:order-1">
            <div
              className="mj-stagger-item space-y-4"
              style={{ '--mj-delay': '40ms' } as React.CSSProperties}
            >
              <div className="text-xs font-medium tracking-wide text-[var(--mj-secondary)]">
                <AnimatedText mode="glow" text="ব্যক্তিগত ক্লাউড ভল্ট · সিকিউরিটি পিন সুরক্ষা" />
              </div>
              <div className="pt-1">
                <MeghjhanpiWordmark variant={activeWordmark} size="hero" animated={ambientEnabled} />
              </div>
            </div>

            <h1 className="mj-font-display text-2xl sm:text-3xl lg:text-[2.25rem] min-[1600px]:text-[2.6rem] leading-[1.34] text-balance text-[var(--mj-text)]/92">
              <AnimatedText mode="ink" text="আমার ফাইল," staggerMs={110} />{' '}
              <AnimatedText mode="shimmer" text="আমার নিজের আকাশ।" />
            </h1>

            <div className="min-h-[2.2rem] text-sm sm:text-lg text-[var(--mj-text-muted)] max-w-xl leading-relaxed">
              <AnimatedText mode="rotate" phrases={TAGLINE_PHRASES} pauseMs={3200} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-[var(--mj-border)]/70">
              <div
                className="mj-stagger-item group space-y-1.5 rounded-xl p-2 -m-2 transition-transform duration-200 hover:-translate-y-1"
                style={{ '--mj-delay': '240ms' } as React.CSSProperties}
              >
                <div className="w-9 h-9 rounded-lg bg-[var(--mj-primary)]/12 border border-[var(--mj-primary)]/25 flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
                  <ShieldCheck className="w-5 h-5 text-[var(--mj-primary)]" />
                </div>
                <div className="text-sm font-medium pt-1">সিকিউরিটি পিন লক</div>
                <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
                  ৪ সংখ্যার গোপন পিন ছাড়া কেউ আপনার ব্যক্তিগত ভল্ট খুলতে পারবে না।
                </p>
              </div>
              <div
                className="mj-stagger-item group space-y-1.5 rounded-xl p-2 -m-2 transition-transform duration-200 hover:-translate-y-1"
                style={{ '--mj-delay': '310ms' } as React.CSSProperties}
              >
                <div className="w-9 h-9 rounded-lg bg-[var(--mj-secondary)]/12 border border-[var(--mj-secondary)]/25 flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3">
                  <Cloud className="w-5 h-5 text-[var(--mj-secondary)]" />
                </div>
                <div className="text-sm font-medium pt-1">ফাইল, খোপ ও নোট</div>
                <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
                  ছবি, ভিডিও, PDF, টেক্সট ফাইল ও দ্রুত নোট সব এক জায়গায় সাজানো।
                </p>
              </div>
              <div
                className="mj-stagger-item group space-y-1.5 rounded-xl p-2 -m-2 transition-transform duration-200 hover:-translate-y-1"
                style={{ '--mj-delay': '380ms' } as React.CSSProperties}
              >
                <div className="w-9 h-9 rounded-lg bg-[var(--mj-accent)]/12 border border-[var(--mj-accent)]/25 flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
                  <Smartphone className="w-5 h-5 text-[var(--mj-accent)]" />
                </div>
                <div className="text-sm font-medium pt-1">দ্রুত অটো-লক</div>
                <p className="text-xs text-[var(--mj-text-muted)] leading-relaxed">
                  নিষ্ক্রিয় থাকলে স্বয়ংক্রিয়ভাবে ভল্ট লক হয়ে যায়।
                </p>
              </div>
            </div>
          </div>

          {/* Right: 4-digit PIN Vault Card */}
          <div
            className="lg:col-span-5 mj-stagger-item order-1 lg:order-2"
            style={{ '--mj-delay': '120ms' } as React.CSSProperties}
          >
            <form
              key={shakeKey}
              onSubmit={handleSubmit}
              style={{
                transform: `translate3d(${parallax.x * -0.28}px, ${parallax.y * -0.22}px, 0)`,
              }}
              className={`rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/92 backdrop-blur-md p-5 sm:p-6 lg:p-7 space-y-4 lg:space-y-5 shadow-2xl transition-transform duration-300 ease-out ${
                displayError ? 'mj-shake border-[var(--mj-danger)]/55' : ''
              } ${unlocking ? 'mj-unlock-burst border-[var(--mj-secondary)]' : ''}`}
            >
              {/* Brand Header */}
              <div className="flex items-center gap-3.5">
                <div className="relative flex items-center justify-center">
                  {ambientEnabled && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-2xl border border-[var(--mj-primary)]/40 mj-ripple-ring"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-2xl border border-[var(--mj-secondary)]/30 mj-ripple-ring"
                        style={{ animationDelay: '1.4s' }}
                      />
                    </>
                  )}
                  <MeghjhanpiLogo size={46} animated={ambientEnabled} className="relative z-10 mj-float-slow" />
                </div>
                <div>
                  <h2 className="mj-font-display text-xl leading-tight">পিন দিয়ে প্রবেশ করুন</h2>
                  <p className="text-xs text-[var(--mj-text-muted)]">ব্যক্তিগত ভল্ট প্রবেশদ্বার</p>
                </div>
              </div>

              {/* 4-digit PIN dots */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="vault-pin" className="flex items-center gap-1.5 text-xs font-medium text-[var(--mj-text-muted)]">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
                    <span>৪ সংখ্যার সিকিউরিটি পিন</span>
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--mj-text-muted)]">
                    {toBengaliDigits(pin.length)}/{toBengaliDigits(PIN_LENGTH)}
                  </span>
                </div>

                {/* Accessible password input for direct keyboard entry */}
                <div className="relative flex items-center justify-center gap-4 py-3 rounded-xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/70">
                  <input
                    id="vault-pin"
                    name="pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={PIN_LENGTH}
                    value={pin}
                    onChange={(e) => {
                      const digits = toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, PIN_LENGTH);
                      setPin(digits);
                      if (localError) setLocalError(null);
                      if (authError) onClearError();
                    }}
                    aria-label="সিকিউরিটি পিন"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
                    const filled = idx < pin.length;
                    return (
                      <span
                        key={`${idx}-${filled ? 'f' : 'e'}`}
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                          filled
                            ? 'mj-pin-dot-pop bg-[var(--mj-primary)] border-[var(--mj-primary)] shadow-[0_0_12px_color-mix(in_srgb,var(--mj-primary)_60%,transparent)]'
                            : 'bg-transparent border-[var(--mj-border)]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Error alert */}
              {displayError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--mj-danger)] mj-modal-in"
                >
                  {displayError}
                </div>
              )}

              {/* Tactile Numeric Keypad */}
              <div className="mj-tv-keypad-compact grid grid-cols-3 gap-2" aria-label="পিন কিপ্যাড">
                {KEYPAD_KEYS.map((key) => {
                  const isClear = key === 'C';
                  const isDel = key === 'DEL';
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleDigit(key)}
                      aria-label={isClear ? 'পিন মুছে ফেলুন' : isDel ? 'একটি সংখ্যা মুছুন' : `সংখ্যা ${toBengaliDigits(key)}`}
                      className={`h-12 rounded-xl border transition-all duration-150 active:scale-95 cursor-pointer flex items-center justify-center ${
                        isClear || isDel
                          ? 'text-xs font-medium border-[var(--mj-border)] bg-[var(--mj-elevated)]/70 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40'
                          : 'text-lg font-semibold border-[var(--mj-border)] bg-[var(--mj-elevated)] text-[var(--mj-text)] tabular-nums hover:border-[var(--mj-primary)]/60 hover:bg-[var(--mj-primary)]/10'
                      }`}
                    >
                      {isDel ? (
                        <Delete className="w-4 h-4" />
                      ) : isClear ? (
                        <span>মুছুন</span>
                      ) : (
                        <span>{toBengaliDigits(key)}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Unlock Button */}
              <button
                type="submit"
                disabled={signingIn || unlocking}
                className="group mj-btn-sheen w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold text-sm disabled:opacity-65 cursor-pointer"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {unlocking
                    ? 'ভল্ট খোলা হচ্ছে…'
                    : signingIn
                    ? 'যাচাই করা হচ্ছে…'
                    : 'ভল্টে প্রবেশ করুন'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
              </button>

              <div className="pt-2.5 border-t border-[var(--mj-border)]/70 flex items-center gap-2 text-[11px] text-[var(--mj-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--mj-secondary)]" />
                <span>পিন সার্ভারে এনক্রিপ্টেডভাবে যাচাই হয়। ৫ বার ভুল হলে সাময়িক লক হবে।</span>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};

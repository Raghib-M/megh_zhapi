import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CloudRain,
  Delete,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { MeghjhanpiLogo } from './MeghjhanpiLogo';
import {
  MeghjhanpiWordmark,
  readStoredWordmarkStyle,
  type WordmarkStyle,
} from './MeghjhanpiWordmark';
import { MonsoonSkyAmbient } from './MonsoonSkyAmbient';
import { AnimatedText } from './AnimatedText';
import { toAsciiDigits, toBengaliDigits } from '../utils/phoneHelpers';
import type { ThemeMode } from '../types/cloud';
import monsoonObsidianHero from '../assets/images/monsoon_obsidian_hero_1798368521149.jpg';
import monsoonSilkHero from '../assets/images/monsoon_silk_hero_1798368520130.jpg';

const SpatialLoginScene = React.lazy(() =>
  import('./three/SpatialLoginScene').then((m) => ({ default: m.SpatialLoginScene }))
);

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
  'নীরব, সুরক্ষিত, আপনার ব্যক্তিগত ডিজিটাল আকাশ…',
  'ছবি, ডকুমেন্ট ও স্মৃতি এক জায়গায় সাজানো…',
  'মাল্টি-ক্লাউড সংযোগে সীমাহীন প্রশান্তি…',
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

  const bgUrl = theme === 'dark' ? monsoonObsidianHero : monsoonSilkHero;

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
    setParallax({ x: Number((nx * -8).toFixed(1)), y: Number((ny * -6).toFixed(1)) });
  };

  const displayError = localError || authError;

  return (
    <div
      onPointerMove={handlePointerMove}
      className="relative min-h-screen w-full overflow-hidden bg-[var(--mj-bg)] text-[var(--mj-text)] flex flex-col"
    >
      {/* Gallery silk / obsidian monsoon backdrop */}
      <img
        src={bgUrl}
        alt=""
        referrerPolicy="no-referrer"
        aria-hidden="true"
        style={{
          transform: `scale(1.06) translate3d(${parallax.x}px, ${parallax.y}px, 0)`,
        }}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-80 dark:opacity-90 transition-transform duration-700 ease-out"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[var(--mj-bg)]/35 via-transparent to-[var(--mj-bg)]/75"
      />

      {/* Ambient drifting clouds, rain & soft light motes */}
      <MonsoonSkyAmbient enabled={ambientEnabled} intensity="subtle" />

      {/* Real-time 3D WebGL Spatial Monsoon Glass Portal */}
      <React.Suspense fallback={null}>
        <SpatialLoginScene
          theme={theme}
          unlocking={unlocking}
          parallax={parallax}
        />
      </React.Suspense>

      {/* Soft directional veil ensuring crisp WCAG contrast behind left hero typography */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2] hidden lg:block"
        style={{
          background:
            'radial-gradient(ellipse 46% 52% at 24% 50%, color-mix(in srgb, var(--mj-bg) 74%, transparent) 0%, transparent 72%)',
        }}
      />

      {/* Minimal utility top bar — single focal wordmark lives in the hero */}
      <header className="relative z-10 flex items-center justify-end px-6 md:px-10 min-[1600px]:px-14 h-[68px] shrink-0 gap-2">
        {onToggleAmbient && (
          <button
            type="button"
            onClick={onToggleAmbient}
            aria-label={
              ambientEnabled
                ? 'বৃষ্টি ও মেঘের অ্যানিমেশন বন্ধ করুন'
                : 'বৃষ্টি ও মেঘের অ্যানিমেশন চালু করুন'
            }
            title={ambientEnabled ? 'বৃষ্টি ও মেঘ চালু' : 'বৃষ্টি ও মেঘ বন্ধ'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition cursor-pointer whitespace-nowrap ${
              ambientEnabled
                ? 'border-[var(--mj-secondary)]/45 bg-[var(--mj-surface)]/90 text-[var(--mj-text)]'
                : 'border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/85 text-[var(--mj-text-muted)] hover:bg-[var(--mj-elevated)]'
            }`}
          >
            <CloudRain
              className={`w-3.5 h-3.5 ${ambientEnabled ? 'text-[var(--mj-secondary)] mj-icon-bob' : ''}`}
            />
            <span className="hidden sm:inline">{ambientEnabled ? 'বৃষ্টি চালু' : 'বৃষ্টি বন্ধ'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? 'কাগজবেলা হালকা থিম চালু করুন' : 'মেঘরাত গাঢ় থিম চালু করুন'
          }
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/90 text-xs text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer whitespace-nowrap"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[var(--mj-accent)] mj-theme-icon" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--mj-primary)] mj-theme-icon" />
          )}
          <span>{theme === 'dark' ? 'কাগজবেলা' : 'মেঘরাত'}</span>
        </button>
      </header>

      {/* Serene gallery split layout */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 min-[1600px]:px-14 pb-10 pt-2 mj-tv-short-compact">
        <div className="w-full max-w-6xl min-[1600px]:max-w-[1360px] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          {/* Left: Monumental Bengali calligraphy centerpiece */}
          <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
            <div
              className="mj-stagger-item"
              style={{ '--mj-delay': '40ms' } as React.CSSProperties}
            >
              <MeghjhanpiWordmark
                variant={activeWordmark}
                size="hero"
                animated={ambientEnabled}
              />
            </div>

            <div className="space-y-3 max-w-xl">
              <h1 className="mj-font-display text-2xl sm:text-3xl lg:text-[2.35rem] leading-[1.35] text-balance text-[var(--mj-text)]/92">
                <AnimatedText mode="ink" text="আমার ফাইল," staggerMs={120} />{' '}
                <AnimatedText mode="shimmer" text="আমার নিজের আকাশ।" />
              </h1>

              <div className="min-h-[1.9rem] text-sm sm:text-base text-[var(--mj-text-muted)] leading-relaxed">
                <AnimatedText mode="rotate" phrases={TAGLINE_PHRASES} pauseMs={3400} />
              </div>
            </div>

            <div
              className="mj-stagger-item flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-5 border-t border-[var(--mj-border)]/55 text-xs text-[var(--mj-text-muted)]"
              style={{ '--mj-delay': '220ms' } as React.CSSProperties}
            >
              <span>ব্যক্তিগত ক্লাউড ভল্ট</span>
              <span aria-hidden="true">·</span>
              <span>পিন সুরক্ষিত</span>
              <span aria-hidden="true">·</span>
              <span>মাল্টি-স্টোরেজ</span>
            </div>
          </div>

          {/* Right: Sleek frosted PIN Vault Card */}
          <div
            className="lg:col-span-5 mj-stagger-item order-1 lg:order-2"
            style={{ '--mj-delay': '120ms' } as React.CSSProperties}
          >
            <form
              key={shakeKey}
              onSubmit={handleSubmit}
              style={{
                transform: `translate3d(${parallax.x * -0.22}px, ${parallax.y * -0.18}px, 0)`,
              }}
              className={`rounded-3xl border border-[var(--mj-border)]/80 bg-[var(--mj-surface)]/82 backdrop-blur-xl p-6 sm:p-7 space-y-5 shadow-[0_20px_50px_-24px_rgba(27,36,50,0.14)] dark:shadow-[0_24px_70px_-24px_rgba(0,0,0,0.55)] transition-transform duration-300 ease-out ${
                displayError ? 'mj-shake border-[var(--mj-danger)]/55' : ''
              } ${unlocking ? 'mj-unlock-burst border-[var(--mj-secondary)]' : ''}`}
            >
              <div className="flex items-center gap-3.5">
                <div className="relative flex items-center justify-center">
                  {ambientEnabled && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl border border-[var(--mj-secondary)]/30 mj-ripple-ring"
                    />
                  )}
                  <MeghjhanpiLogo
                    size={42}
                    animated={ambientEnabled}
                    className="relative z-10"
                  />
                </div>
                <div>
                  <h2 className="mj-font-display text-xl leading-tight">পিন দিয়ে প্রবেশ করুন</h2>
                  <p className="text-xs text-[var(--mj-text-muted)]">ব্যক্তিগত ভল্ট প্রবেশদ্বার</p>
                </div>
              </div>

              {/* 4-digit PIN dots */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="vault-pin"
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--mj-text-muted)]"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
                    <span>৪ সংখ্যার সিকিউরিটি পিন</span>
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--mj-text-muted)]">
                    {toBengaliDigits(pin.length)}/{toBengaliDigits(PIN_LENGTH)}
                  </span>
                </div>

                <div className="relative flex items-center justify-center gap-5 py-3.5 rounded-2xl border border-[var(--mj-border)]/80 bg-[var(--mj-bg)]/55">
                  <input
                    id="vault-pin"
                    name="pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={PIN_LENGTH}
                    value={pin}
                    onChange={(e) => {
                      const digits = toAsciiDigits(e.target.value)
                        .replace(/\D/g, '')
                        .slice(0, PIN_LENGTH);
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
                        className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                          filled
                            ? 'mj-pin-dot-pop bg-[var(--mj-secondary)] border-[var(--mj-secondary)] shadow-[0_0_14px_color-mix(in_srgb,var(--mj-secondary)_60%,transparent)]'
                            : 'bg-transparent border-[var(--mj-border)]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--mj-danger)] mj-modal-in"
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
                      aria-label={
                        isClear
                          ? 'পিন মুছে ফেলুন'
                          : isDel
                            ? 'একটি সংখ্যা মুছুন'
                            : `সংখ্যা ${toBengaliDigits(key)}`
                      }
                      className={`h-12 rounded-xl border transition-all duration-150 active:scale-95 cursor-pointer flex items-center justify-center ${
                        isClear || isDel
                          ? 'text-xs font-medium border-[var(--mj-border)]/70 bg-[var(--mj-elevated)]/45 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40'
                          : 'text-lg font-semibold border-[var(--mj-border)]/75 bg-[var(--mj-elevated)]/75 text-[var(--mj-text)] tabular-nums hover:border-[var(--mj-secondary)]/55 hover:bg-[var(--mj-secondary)]/10'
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

              <div className="pt-3 border-t border-[var(--mj-border)]/50 flex items-center gap-2 text-[11px] text-[var(--mj-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--mj-secondary)]" />
                <span>পিন সার্ভারে এনক্রিপ্টেডভাবে যাচাই হয়</span>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};

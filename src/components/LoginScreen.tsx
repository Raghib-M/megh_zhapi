import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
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
import { JhanpiBox3D } from './JhanpiBox3D';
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
  const [hasErrorFlash, setHasErrorFlash] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const triggerError = useCallback((msg?: string) => {
    if (msg) setLocalError(msg);
    setHasErrorFlash(true);
    setShakeKey((k) => k + 1);
    window.setTimeout(() => setHasErrorFlash(false), 950);
  }, []);

  const attemptLogin = useCallback(
    async (pinValue: string) => {
      if (pinValue.length !== PIN_LENGTH) {
        triggerError('অনুগ্রহ করে ৪ সংখ্যার সিকিউরিটি পিন লিখুন।');
        return;
      }

      setLocalError(null);
      setHasErrorFlash(false);
      const ok = await onSignIn(pinValue);
      if (ok) {
        setUnlocking(true);
      } else {
        setPin('');
        triggerError();
      }
    },
    [onSignIn, triggerError]
  );

  const handleDigit = useCallback(
    (key: string) => {
      if (signingIn || unlocking) return;
      if (authError) onClearError();
      if (localError) setLocalError(null);
      if (hasErrorFlash) setHasErrorFlash(false);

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
    [authError, hasErrorFlash, localError, onClearError, signingIn, unlocking]
  );

  // Support physical keyboard, Backspace, Enter, and Paste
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

    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') || '';
      const digits = toAsciiDigits(text).replace(/\D/g, '').slice(0, PIN_LENGTH);
      if (digits.length > 0) {
        e.preventDefault();
        if (authError) onClearError();
        if (localError) setLocalError(null);
        setPin(digits);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [attemptLogin, authError, handleDigit, localError, onClearError, pin]);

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
  const lidOpen = unlocking || signingIn;

  return (
    <motion.div
      onPointerMove={handlePointerMove}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, scale: unlocking ? 1.03 : 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="relative min-h-screen w-full overflow-hidden bg-[var(--mj-bg)] text-[var(--mj-text)] flex flex-col"
    >
      {/* Subtle grain texture */}
      <div className="mj-grain" aria-hidden="true" />

      {/* Atmospheric aurora glow + faint canvas rain + clickable drifting clouds */}
      <MonsoonSkyAmbient enabled={ambientEnabled} intensity="full" />

      {/* Unlocking light burst overlay */}
      {lidOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
        >
          <div
            className="w-[460px] h-[460px] rounded-full mj-unlock-light"
            style={{
              background:
                'radial-gradient(circle, rgba(126, 240, 212, 0.42) 0%, rgba(142, 162, 255, 0.16) 45%, transparent 72%)',
            }}
          />
        </div>
      )}

      {/* Minimal floating top bar controls */}
      <header className="relative z-10 flex items-center justify-between px-5 md:px-10 h-[72px] shrink-0 gap-3 mj-pt-safe">
        <div className="flex items-center gap-2.5">
          <MeghjhanpiLogo size={32} animated={ambientEnabled} lidOpen={lidOpen} />
          <span className="text-sm font-medium text-[var(--mj-text-muted)] hidden sm:inline">
            ব্যক্তিগত ক্লাউড লাইব্রেরি
          </span>
        </div>

        <div className="flex items-center gap-2">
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
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs backdrop-blur-md transition cursor-pointer whitespace-nowrap ${
                ambientEnabled
                  ? 'border-[var(--mj-secondary)]/35 bg-[var(--mj-sidebar)]/72 text-[var(--mj-text)]'
                  : 'border-[var(--mj-border)] bg-[var(--mj-sidebar)]/65 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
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
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-[var(--mj-border)] bg-[var(--mj-sidebar)]/72 backdrop-blur-md text-xs text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition cursor-pointer whitespace-nowrap"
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

      {/* Centered gallery opening-the-ঝাঁপি portal */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 pb-10 pt-2">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Interactive 3D ঝাঁপি Box + Huge Bangla Display Wordmark */}
          <div
            className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left space-y-5 order-1"
            style={{
              transform: `translate3d(${parallax.x * 0.4}px, ${parallax.y * 0.35}px, 0)`,
              transition: 'transform 450ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 240, damping: 24 }}
              className="flex justify-center lg:justify-start"
            >
              <JhanpiBox3D size="lg" lidOpen={lidOpen} draggable lightSpill floating />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26, delay: 0.08 }}
              className="space-y-3"
            >
              <div className="flex justify-center lg:justify-start">
                <MeghjhanpiWordmark
                  variant={activeWordmark}
                  size="hero"
                  animated={ambientEnabled}
                />
              </div>
              <h1 className="mj-font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold leading-[1.3] text-[var(--mj-text)] text-balance">
                আমার ফাইল, <span className="text-[var(--mj-primary)]">আমার নিজের আকাশ।</span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--mj-text-muted)] max-w-md mx-auto lg:mx-0">
                একক মালিক · পিন সুরক্ষিত · সব ডিভাইসে এক ঝাঁপি
              </p>
            </motion.div>
          </div>

          {/* Right: Calm frosted glass PIN gate card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26, delay: 0.14 }}
            className="lg:col-span-5 w-full max-w-[390px] mx-auto order-2"
          >
            <form
              key={shakeKey}
              onSubmit={handleSubmit}
              className={`rounded-[24px] border bg-[var(--mj-sidebar)]/82 backdrop-blur-xl p-6 sm:p-7 space-y-5 shadow-[0_24px_70px_-28px_rgba(7,11,20,0.45)] transition-colors duration-200 ${
                displayError || hasErrorFlash
                  ? 'mj-shake border-[var(--mj-danger)]/55'
                  : unlocking
                    ? 'border-[var(--mj-secondary)]/65'
                    : 'border-[var(--mj-border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="mj-font-display text-xl font-bold leading-tight">
                    ঝাঁপি খুলুন
                  </h2>
                  <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
                    ৪ সংখ্যার সিকিউরিটি পিন দিন
                  </p>
                </div>
                <span className="text-xs tabular-nums text-[var(--mj-text-muted)] inline-flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--mj-primary)]" />
                  {toBengaliDigits(pin.length)}/{toBengaliDigits(PIN_LENGTH)}
                </span>
              </div>

              {/* Raindrop PIN dots with spring pop */}
              <div className="relative flex items-center justify-center gap-6 py-4 rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-bg)]/55">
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
                    if (hasErrorFlash) setHasErrorFlash(false);
                  }}
                  aria-label="৪ সংখ্যার সিকিউরিটি পিন"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
                  const filled = idx < pin.length;
                  const errorState = hasErrorFlash || Boolean(displayError && pin.length === 0);
                  return (
                    <motion.span
                      key={idx}
                      aria-hidden="true"
                      style={{ borderRadius: '0 50% 50% 50%' }}
                      animate={
                        filled
                          ? { rotate: 45, scale: [0.65, 1.24, 1], y: [3, -2, 0] }
                          : { rotate: 45, scale: 1, y: 0 }
                      }
                      transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                      className={`w-4 h-4 border-2 transition-colors duration-200 ${
                        errorState
                          ? 'bg-[var(--mj-danger)]/20 border-[var(--mj-danger)]'
                          : filled
                            ? 'bg-[var(--mj-secondary)] border-[var(--mj-secondary)] shadow-[0_0_16px_rgba(126,240,212,0.55)]'
                            : 'bg-transparent border-[var(--mj-border)]'
                      }`}
                    />
                  );
                })}
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--mj-danger)]"
                >
                  {displayError}
                </div>
              )}

              {/* Tactile Numeric Keypad (min 48px touch target) */}
              <div className="grid grid-cols-3 gap-2" aria-label="পিন কিপ্যাড">
                {KEYPAD_KEYS.map((key) => {
                  const isClear = key === 'C';
                  const isDel = key === 'DEL';
                  return (
                    <motion.button
                      key={key}
                      type="button"
                      whileTap={{ scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                      onClick={() => handleDigit(key)}
                      aria-label={
                        isClear
                          ? 'পিন মুছে ফেলুন'
                          : isDel
                            ? 'একটি সংখ্যা মুছুন'
                            : `সংখ্যা ${toBengaliDigits(key)}`
                      }
                      className={`min-h-[48px] rounded-xl border transition-colors duration-150 cursor-pointer flex items-center justify-center ${
                        isClear || isDel
                          ? 'text-xs font-medium border-[var(--mj-border)] bg-[var(--mj-surface)]/55 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40'
                          : 'text-lg font-semibold border-[var(--mj-border)] bg-[var(--mj-surface)]/85 text-[var(--mj-text)] tabular-nums hover:border-[var(--mj-secondary)]/55 hover:bg-[var(--mj-elevated)]'
                      }`}
                    >
                      {isDel ? (
                        <Delete className="w-4 h-4" />
                      ) : isClear ? (
                        <span>মুছুন</span>
                      ) : (
                        <span>{toBengaliDigits(key)}</span>
                      )}
                    </motion.button>
                  );
                })}
              </div>

              <motion.button
                type="submit"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={signingIn || unlocking}
                className="group min-h-[48px] w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold text-sm disabled:opacity-70 cursor-pointer transition-colors hover:bg-[var(--mj-primary-hover)]"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {unlocking
                    ? 'ঝাঁপি খোলা হচ্ছে…'
                    : signingIn
                      ? 'যাচাই করা হচ্ছে…'
                      : 'ঝাঁপি খুলুন'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
              </motion.button>

              <div className="pt-2 border-t border-[var(--mj-border)] flex items-center justify-between gap-2 text-[11px] text-[var(--mj-text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--mj-secondary)]" />
                  <span>পিন সার্ভারে নিরাপদে যাচাই হয়</span>
                </span>
              </div>
            </form>
          </motion.div>
        </div>
      </main>
    </motion.div>
  );
};

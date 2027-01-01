import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CloudRain,
  Delete,
  Eye,
  EyeOff,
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
import { JhanpiVessel } from './JhanpiVessel';
import { getSkyPhase } from '../utils/skyTheme';
import {
  isValidPinOrPassphrase,
  MAX_PIN_LENGTH,
  MIN_PIN_LENGTH,
  toAsciiDigits,
  toBengaliDigits,
} from '../utils/phoneHelpers';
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
  const [passphraseMode, setPassphraseMode] = useState(false);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [hasErrorFlash, setHasErrorFlash] = useState(false);

  const skyPhase = useMemo(() => getSkyPhase(new Date().getHours()), []);

  const triggerError = useCallback((msg?: string) => {
    if (msg) setLocalError(msg);
    setHasErrorFlash(true);
    setShakeKey((k) => k + 1);
    window.setTimeout(() => setHasErrorFlash(false), 950);
  }, []);

  const attemptLogin = useCallback(
    async (pinValue: string) => {
      const cleaned = toAsciiDigits(pinValue).trim();
      if (!isValidPinOrPassphrase(cleaned)) {
        triggerError(
          passphraseMode
            ? `পিন বা পাসফ্রেজ ${toBengaliDigits(MIN_PIN_LENGTH)}–${toBengaliDigits(MAX_PIN_LENGTH)} অক্ষরের মধ্যে হতে হবে।`
            : 'অনুগ্রহ করে ৪ সংখ্যার সিকিউরিটি পিন লিখুন।'
        );
        return;
      }

      setLocalError(null);
      setHasErrorFlash(false);
      const ok = await onSignIn(cleaned);
      if (ok) {
        setUnlocking(true);
      } else {
        setPin('');
        triggerError();
      }
    },
    [onSignIn, passphraseMode, triggerError]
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

  // Support physical keyboard, Backspace, Enter, and Paste in keypad mode
  useEffect(() => {
    if (passphraseMode) return;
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
  }, [attemptLogin, authError, handleDigit, localError, onClearError, passphraseMode, pin]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptLogin(pin);
  };

  const displayError = localError || authError;
  const lidOpen = unlocking || signingIn;
  const lidProgress = lidOpen ? 1 : Math.min(1, pin.length / (passphraseMode ? 8 : PIN_LENGTH));
  const horizonGradient =
    theme === 'dark' ? skyPhase.darkHorizonGradient : skyPhase.lightHorizonGradient;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={unlocking ? { opacity: 0.92, scale: 1.055 } : { opacity: 1, scale: 1 }}
      transition={{ duration: unlocking ? 0.48 : 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="relative h-dvh min-h-[560px] w-full overflow-y-auto overflow-x-hidden bg-[var(--mj-bg)] text-[var(--mj-text)] flex flex-col"
    >
      {/* Subtle time-of-day sky wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[55vh]"
        style={{ background: horizonGradient }}
      />
      {unlocking && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30"
          style={{
            background:
              'radial-gradient(circle at 50% 24%, rgba(95,201,188,0.28) 0%, rgba(201,164,92,0.12) 32%, transparent 68%)',
          }}
        />
      )}
      <div className="mj-grain" aria-hidden="true" />

      {/* Minimal top header */}
      <header className="relative z-10 flex items-center justify-between px-4 sm:px-8 h-14 sm:h-16 shrink-0 gap-3 mj-pt-safe">
        <div className="flex items-center gap-2 min-w-0">
          <MeghjhanpiLogo size={26} animated={ambientEnabled} lidOpen={lidOpen} />
          <MeghjhanpiWordmark variant={activeWordmark} size="sm" animated={false} />
        </div>

        <div className="flex items-center gap-1.5">
          {onToggleAmbient && (
            <button
              type="button"
              onClick={onToggleAmbient}
              aria-label={
                ambientEnabled
                  ? 'বৃষ্টি ও মেঘের অ্যানিমেশন বন্ধ করুন'
                  : 'বৃষ্টি ও মেঘের অ্যানিমেশন চালু করুন'
              }
              title={ambientEnabled ? 'বৃষ্টি চালু' : 'বৃষ্টি বন্ধ'}
              className={`min-h-[38px] min-w-[38px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-[10px] border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                ambientEnabled
                  ? 'border-[var(--mj-secondary)]/35 bg-[var(--mj-surface)] text-[var(--mj-secondary)]'
                  : 'border-[var(--mj-border)] bg-[var(--mj-surface)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)]'
              }`}
            >
              <CloudRain className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{ambientEnabled ? 'বৃষ্টি' : 'শান্ত'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'কাগজবেলা হালকা থিম চালু করুন' : 'নিজের আকাশ গাঢ় থিম চালু করুন'
            }
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-surface)] text-xs text-[var(--mj-text)] hover:bg-[var(--mj-elevated)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[var(--mj-accent)] shrink-0" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[var(--mj-primary)] shrink-0" />
            )}
            <span>{theme === 'dark' ? 'কাগজবেলা' : 'রাত'}</span>
          </button>
        </div>
      </header>

      {/* Single-screen centered ঝাঁপি unlock portal */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 pb-5 pt-1 sm:py-6">
        <div className="w-full max-w-[356px] flex flex-col items-center gap-3 sm:gap-5">
          {/* Interactive woven ঝাঁপি whose lid lifts as each PIN digit is entered */}
          <div className="flex flex-col items-center text-center">
            <div className="relative flex items-center justify-center">
              <JhanpiVessel
                size={96}
                lidProgress={lidProgress}
                glow={pin.length > 0 || lidOpen}
              />
            </div>
            <h1 className="mj-font-display text-2xl sm:text-[1.9rem] font-semibold leading-tight text-[var(--mj-text)] mt-1">
              নিজের আকাশ
            </h1>
            <p className="text-xs sm:text-sm text-[var(--mj-text-muted)] mt-0.5">
              {skyPhase.labelBn} · ব্যক্তিগত ঝাঁপি
            </p>
          </div>

          {/* Calm single-elevation PIN card */}
          <form
            key={shakeKey}
            onSubmit={handleSubmit}
            className={`w-full rounded-[18px] border bg-[var(--mj-surface)] p-4 sm:p-5 space-y-3 sm:space-y-3.5 transition-colors duration-200 ${
              displayError || hasErrorFlash
                ? 'mj-shake border-[var(--mj-danger)]/60'
                : unlocking
                  ? 'border-[var(--mj-secondary)]/65'
                  : 'border-[var(--mj-border)]'
            }`}
            style={{ boxShadow: 'var(--mj-elev-2)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--mj-text)]">
                {passphraseMode ? 'দীর্ঘ পিন / পাসফ্রেজ দিন' : '৪ সংখ্যার পিন দিন'}
              </span>
              <span className="text-xs tabular-nums text-[var(--mj-text-muted)]">
                {passphraseMode
                  ? `${toBengaliDigits(pin.length)}/${toBengaliDigits(MAX_PIN_LENGTH)}`
                  : `${toBengaliDigits(pin.length)}/${toBengaliDigits(PIN_LENGTH)}`}
              </span>
            </div>

            {passphraseMode ? (
              <div className="relative flex items-center">
                <input
                  id="vault-pin"
                  name="pin"
                  type={showPassphrase ? 'text' : 'password'}
                  autoComplete="current-password"
                  maxLength={MAX_PIN_LENGTH}
                  value={pin}
                  autoFocus
                  onChange={(e) => {
                    setPin(e.target.value.slice(0, MAX_PIN_LENGTH));
                    if (localError) setLocalError(null);
                    if (authError) onClearError();
                    if (hasErrorFlash) setHasErrorFlash(false);
                  }}
                  placeholder="৪–৬৪ অক্ষরের পিন বা পাসফ্রেজ"
                  aria-label="দীর্ঘ সিকিউরিটি পিন বা পাসফ্রেজ"
                  className="w-full min-h-[46px] rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-panel)]/70 pl-3.5 pr-11 text-sm text-[var(--mj-text)] outline-none focus:border-[var(--mj-secondary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassphrase((v) => !v)}
                  aria-label={showPassphrase ? 'পাসফ্রেজ লুকান' : 'পাসফ্রেজ দেখুন'}
                  className="absolute right-2.5 p-1.5 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer"
                >
                  {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            ) : (
              <>
                {/* Raindrop PIN indicator dots */}
                <div className="relative flex items-center justify-center gap-5 py-3 rounded-[10px] border border-[var(--mj-border)] bg-[var(--mj-panel)]/70">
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
                            ? { rotate: 45, scale: [0.7, 1.2, 1], y: [2, -1, 0] }
                            : { rotate: 45, scale: 1, y: 0 }
                        }
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className={`w-3.5 h-3.5 border-2 transition-colors duration-150 ${
                          errorState
                            ? 'bg-[var(--mj-danger)]/20 border-[var(--mj-danger)]'
                            : filled
                              ? 'bg-[var(--mj-secondary)] border-[var(--mj-secondary)]'
                              : 'bg-transparent border-[var(--mj-border)]'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Compact tactile numeric keypad (fits single 390×844 screen cleanly) */}
                <div className="grid grid-cols-3 gap-2" aria-label="পিন কিপ্যাড">
                  {KEYPAD_KEYS.map((key) => {
                    const isClear = key === 'C';
                    const isDel = key === 'DEL';
                    return (
                      <motion.button
                        key={key}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={{ duration: 0.12 }}
                        onClick={() => handleDigit(key)}
                        aria-label={
                          isClear
                            ? 'পিন মুছে ফেলুন'
                            : isDel
                              ? 'একটি সংখ্যা মুছুন'
                              : `সংখ্যা ${toBengaliDigits(key)}`
                        }
                        className={`min-h-[44px] sm:min-h-[48px] rounded-[10px] border transition-colors duration-150 cursor-pointer flex items-center justify-center ${
                          isClear || isDel
                            ? 'text-xs font-medium border-[var(--mj-border)] bg-[var(--mj-panel)]/55 text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:border-[var(--mj-primary)]/40'
                            : 'text-lg font-semibold border-[var(--mj-border)] bg-[var(--mj-panel)]/85 text-[var(--mj-text)] tabular-nums hover:border-[var(--mj-secondary)]/55 hover:bg-[var(--mj-elevated)]'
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
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setPassphraseMode((v) => !v);
                setPin('');
                setShowPassphrase(false);
                setLocalError(null);
                if (authError) onClearError();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs text-[var(--mj-secondary)] hover:underline cursor-pointer py-0.5"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>{passphraseMode ? '৪ সংখ্যার কিপ্যাডে ফিরুন' : 'দীর্ঘ পিন / পাসফ্রেজ ব্যবহার করুন'}</span>
            </button>

            {displayError && (
              <div
                role="alert"
                className="rounded-[10px] border border-[var(--mj-danger)]/40 bg-[var(--mj-danger)]/10 px-3 py-2 text-xs text-[var(--mj-danger)]"
              >
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn || unlocking}
              className="group min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold text-sm disabled:opacity-70 cursor-pointer transition-colors duration-150 hover:bg-[var(--mj-primary-hover)]"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {unlocking
                  ? 'ঝাঁপি খোলা হচ্ছে…'
                  : signingIn
                    ? 'যাচাই করা হচ্ছে…'
                    : 'ঝাঁপি খুলুন'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>

            <div className="pt-2 border-t border-[var(--mj-border)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--mj-text-muted)]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--mj-secondary)]" />
              <span>পিন সার্ভারে নিরাপদে যাচাই হয়</span>
            </div>
          </form>
        </div>
      </main>
    </motion.div>
  );
};

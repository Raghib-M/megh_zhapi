import React, { useEffect, useState } from 'react';

export type AnimatedTextMode =
  | 'shimmer'
  | 'words'
  | 'typewriter'
  | 'wave'
  | 'ink'
  | 'curtain'
  | 'glow'
  | 'rotate';

interface AnimatedTextProps {
  text?: string;
  phrases?: string[];
  mode: AnimatedTextMode;
  className?: string;
  staggerMs?: number;
  typingSpeedMs?: number;
  pauseMs?: number;
}

/**
 * Bengali-safe animated text component.
 * Splits by whitespace (never raw UTF-16 code units) for word modes so Bengali
 * conjuncts (যুক্তবর্ণ) and vowel signs stay intact across every animation.
 */
export const AnimatedText: React.FC<AnimatedTextProps> = ({
  text = '',
  phrases = [],
  mode,
  className = '',
  staggerMs = 70,
  typingSpeedMs = 46,
  pauseMs = 2600,
}) => {
  const effectivePhrases = phrases.length > 0 ? phrases : [text];
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(() =>
    effectivePhrases[0] ? Array.from(effectivePhrases[0]).length : 0
  );
  const [deleting, setDeleting] = useState(false);

  // Typewriter loop
  useEffect(() => {
    if (mode !== 'typewriter') return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setCharCount(Array.from(effectivePhrases[0] || '').length);
      return;
    }

    const activePhrase = effectivePhrases[phraseIdx % effectivePhrases.length] || '';
    const glyphs = Array.from(activePhrase);

    let timer: number;
    if (!deleting && charCount < glyphs.length) {
      timer = window.setTimeout(() => setCharCount((c) => c + 1), typingSpeedMs);
    } else if (!deleting && charCount >= glyphs.length) {
      if (effectivePhrases.length <= 1) return;
      timer = window.setTimeout(() => setDeleting(true), pauseMs);
    } else if (deleting && charCount > 0) {
      timer = window.setTimeout(
        () => setCharCount((c) => c - 1),
        Math.max(20, Math.round(typingSpeedMs * 0.45))
      );
    } else {
      setDeleting(false);
      setPhraseIdx((idx) => (idx + 1) % effectivePhrases.length);
    }
    return () => window.clearTimeout(timer);
  }, [charCount, deleting, effectivePhrases, mode, pauseMs, phraseIdx, typingSpeedMs]);

  // Vertical phrase carousel loop
  useEffect(() => {
    if (mode !== 'rotate' || effectivePhrases.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setPhraseIdx((idx) => (idx + 1) % effectivePhrases.length);
    }, pauseMs);
    return () => window.clearInterval(timer);
  }, [effectivePhrases.length, mode, pauseMs]);

  if (mode === 'shimmer') {
    return <span className={`mj-text-shimmer ${className}`}>{text}</span>;
  }

  if (mode === 'words') {
    const words = text.split(' ').filter(Boolean);
    return (
      <span className={className}>
        {words.map((word, idx) => (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              className="mj-word-rise"
              style={{ '--mj-word-delay': `${idx * staggerMs}ms` } as React.CSSProperties}
            >
              {word}
            </span>
            {idx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (mode === 'ink') {
    const words = text.split(' ').filter(Boolean);
    return (
      <span className={className}>
        {words.map((word, idx) => (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              className="mj-ink-word"
              style={{ '--mj-ink-delay': `${idx * staggerMs}ms` } as React.CSSProperties}
            >
              {word}
            </span>
            {idx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (mode === 'curtain') {
    const words = text.split(' ').filter(Boolean);
    return (
      <span className={className}>
        {words.map((word, idx) => (
          <React.Fragment key={`${word}-${idx}`}>
            <span className="mj-curtain-mask">
              <span
                className="mj-curtain-inner"
                style={{ '--mj-curtain-delay': `${idx * staggerMs}ms` } as React.CSSProperties}
              >
                {word}
              </span>
            </span>
            {idx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (mode === 'glow') {
    const words = text.split(' ').filter(Boolean);
    return (
      <span className={className}>
        {words.map((word, idx) => (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              className="mj-split-glow"
              style={{ '--mj-glow-delay': `${idx * 240}ms` } as React.CSSProperties}
            >
              {word}
            </span>
            {idx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (mode === 'wave') {
    const words = text.split(' ').filter(Boolean);
    return (
      <span className={className}>
        {words.map((word, idx) => (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              className="mj-char-wave"
              style={{ '--mj-wave-delay': `${idx * 180}ms` } as React.CSSProperties}
            >
              {word}
            </span>
            {idx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (mode === 'rotate') {
    const activePhrase = effectivePhrases[phraseIdx % effectivePhrases.length] || '';
    return (
      <span className={`inline-block [perspective:600px] ${className}`}>
        <span key={`${phraseIdx}-${activePhrase}`} className="mj-rotate-phrase">
          {activePhrase}
        </span>
      </span>
    );
  }

  const activePhrase = effectivePhrases[phraseIdx % effectivePhrases.length] || '';
  const visibleText = Array.from(activePhrase).slice(0, charCount).join('');

  return (
    <span className={`inline-flex items-baseline ${className}`} aria-label={activePhrase}>
      <span>{visibleText}</span>
      <span
        aria-hidden="true"
        className="mj-cursor-blink ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] rounded-full bg-[var(--mj-secondary)]"
      />
    </span>
  );
};

import React, { useEffect, useState } from 'react';

interface AnimatedTextProps {
  text?: string;
  phrases?: string[];
  mode: 'shimmer' | 'words' | 'typewriter' | 'wave';
  className?: string;
  staggerMs?: number;
  typingSpeedMs?: number;
  pauseMs?: number;
}

/**
 * Bengali-safe animated text component.
 * Splits by spaces (never code units) so Bengali conjuncts (যুক্তবর্ণ) stay intact.
 */
export const AnimatedText: React.FC<AnimatedTextProps> = ({
  text = '',
  phrases = [],
  mode,
  className = '',
  staggerMs = 65,
  typingSpeedMs = 46,
  pauseMs = 2400,
}) => {
  const effectivePhrases = phrases.length > 0 ? phrases : [text];
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(() => (effectivePhrases[0] ? Array.from(effectivePhrases[0]).length : 0));
  const [deleting, setDeleting] = useState(false);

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
      timer = window.setTimeout(() => setCharCount((c) => c - 1), Math.max(20, Math.round(typingSpeedMs * 0.45)));
    } else {
      setDeleting(false);
      setPhraseIdx((idx) => (idx + 1) % effectivePhrases.length);
    }
    return () => window.clearTimeout(timer);
  }, [charCount, deleting, effectivePhrases, mode, pauseMs, phraseIdx, typingSpeedMs]);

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

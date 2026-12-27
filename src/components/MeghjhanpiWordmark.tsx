import React from 'react';

export type WordmarkStyle = 'cloud' | 'wave' | 'brush';

export interface WordmarkStyleOption {
  id: WordmarkStyle;
  label: string;
  fontLabel: string;
  note: string;
  maskUrl: string;
  aspectRatio: string;
}

export const WORDMARK_STYLE_OPTIONS: WordmarkStyleOption[] = [
  {
    id: 'cloud',
    label: 'মেঘবিন্দু',
    fontLabel: 'হস্তলিপি ক্যালিগ্রাফি',
    note: 'মেঘ ও বৃষ্টির ফোঁটার চন্দ্রবিন্দুসহ আধুনিক বাংলা তুলির লোগো',
    maskUrl: '/brand/meghjhanpi-cloud.png',
    aspectRatio: '960 / 364',
  },
  {
    id: 'wave',
    label: 'মেঘলহরী',
    fontLabel: 'কাব্যিক সাইন-ব্রাশ',
    note: 'প্রসারিত মাত্রার ঢেউয়ে বর্ষার কাব্যিক ও ছন্দময় স্বাক্ষর',
    maskUrl: '/brand/meghjhanpi-wave.png',
    aspectRatio: '960 / 346',
  },
  {
    id: 'brush',
    label: 'রঙতুলি',
    fontLabel: 'ঢাকাই ব্রাশ-পেন',
    note: 'ইন্ডি বইয়ের প্রচ্ছদের মতো গাঢ় তুলির প্রাণবন্ত ক্যালিগ্রাফি',
    maskUrl: '/brand/meghjhanpi-brush.png',
    aspectRatio: '960 / 365',
  },
];

export const DEFAULT_WORDMARK_STYLE: WordmarkStyle = 'cloud';

export function readStoredWordmarkStyle(): WordmarkStyle {
  try {
    const raw = localStorage.getItem('meghjhanpi_wordmark_style');
    if (raw && WORDMARK_STYLE_OPTIONS.some((o) => o.id === raw)) {
      return raw as WordmarkStyle;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_WORDMARK_STYLE;
}

interface MeghjhanpiWordmarkProps {
  variant?: WordmarkStyle;
  size?: 'sm' | 'md' | 'lg' | 'hero';
  animated?: boolean;
  className?: string;
}

const SIZE_WIDTH_CLASSES: Record<NonNullable<MeghjhanpiWordmarkProps['size']>, string> = {
  sm: 'w-[122px]',
  md: 'w-[152px]',
  lg: 'w-[216px] sm:w-[244px]',
  hero: 'w-[268px] sm:w-[340px] lg:w-[392px]',
};

/**
 * Authentic hand-brushed Bengali calligraphy wordmark for "মেঘঝাঁপি".
 * Renders crisp transparent PNG calligraphy masks via CSS mask-image so the ink
 * seamlessly adopts both dark (মেঘরাত) and light (কাগজবেলা) palettes with a subtle shimmer.
 */
export const MeghjhanpiWordmark: React.FC<MeghjhanpiWordmarkProps> = ({
  variant = 'cloud',
  size = 'md',
  animated = true,
  className = '',
}) => {
  const option =
    WORDMARK_STYLE_OPTIONS.find((o) => o.id === variant) || WORDMARK_STYLE_OPTIONS[0];
  const widthClass = SIZE_WIDTH_CLASSES[size];

  return (
    <span
      role="img"
      aria-label="মেঘঝাঁপি"
      className={`inline-block shrink-0 select-none ${widthClass} ${
        animated ? 'mj-art-wordmark-shimmer' : 'bg-[var(--mj-text)]'
      } ${className}`}
      style={{
        aspectRatio: option.aspectRatio,
        WebkitMaskImage: `url(${option.maskUrl})`,
        maskImage: `url(${option.maskUrl})`,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskPosition: 'left center',
        maskPosition: 'left center',
      }}
    />
  );
};

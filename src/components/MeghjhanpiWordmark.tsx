import React from 'react';

export type WordmarkStyle =
  | 'symbol-cloud'
  | 'symbol-basket'
  | 'symbol-monsoon'
  | 'ribbon'
  | 'royal'
  | 'sculpt'
  | 'cloud'
  | 'wave'
  | 'brush';

export interface WordmarkStyleOption {
  id: WordmarkStyle;
  label: string;
  fontLabel: string;
  note: string;
  maskUrl: string;
  aspectRatio: string;
  group?: 'symbol' | 'calligraphy';
}

export const WORDMARK_STYLE_OPTIONS: WordmarkStyleOption[] = [
  {
    id: 'symbol-cloud',
    label: 'প্রতীকী মেঘ',
    fontLabel: 'সিম্বল ফন্ট',
    note: 'মেঘের মাত্রা, বৃষ্টির ফোঁটা চন্দ্রবিন্দু ও জলবিন্দু পিসহ প্রতীকী মেঘঝাঁপি',
    maskUrl: '/brand/meghjhanpi-symbol-cloud.png',
    aspectRatio: '960 / 332',
    group: 'symbol',
  },
  {
    id: 'symbol-basket',
    label: 'ঝাঁপি প্রতীক',
    fontLabel: 'সিম্বল ফন্ট',
    note: 'বোনা ঝাঁপির গম্বুজ, তারা-চাঁদ ও মেঘের ভাঁজে গড়া প্রতীকী লোগো',
    maskUrl: '/brand/meghjhanpi-symbol-basket.png',
    aspectRatio: '960 / 395',
    group: 'symbol',
  },
  {
    id: 'symbol-monsoon',
    label: 'বর্ষা লিপি',
    fontLabel: 'সিম্বল ফন্ট',
    note: 'অক্ষরের ভেতর জলবিন্দু, মেঘের বাঁক ও উড়ন্ত চড়ুইসহ কাব্যিক প্রতীকী শৈলী',
    maskUrl: '/brand/meghjhanpi-symbol-monsoon.png',
    aspectRatio: '960 / 308',
    group: 'symbol',
  },
  {
    id: 'ribbon',
    label: 'জলরং ফিতা',
    fontLabel: 'সিল্ক-রিবন ক্যালিগ্রাফি',
    note: 'এক শ্বাসে টানা মসৃণ রেশমি রেখায় কারুকাজময় আধুনিক মেঘঝাঁপি',
    maskUrl: '/brand/meghjhanpi-ribbon.png',
    aspectRatio: '960 / 342',
    group: 'calligraphy',
  },
  {
    id: 'royal',
    label: 'রাজকীয় শিলালিপি',
    fontLabel: 'খাগড়া-কলম লিপি',
    note: 'পুঁথির আভিজাত্য ও তীক্ষ্ণ সেরিফ বৈপরীত্যে গড়া ধ্রুপদী বাংলা হস্তলিপি',
    maskUrl: '/brand/meghjhanpi-royal.png',
    aspectRatio: '791 / 440',
    group: 'calligraphy',
  },
  {
    id: 'sculpt',
    label: 'শিল্পিত কালি',
    fontLabel: 'ড্রাই-ব্রাশ সুমি-ই',
    note: 'শুকনো তুলির খসখসে আঁচড় ও স্থাপত্যিক ভারসাম্যে সাহসী স্বাক্ষর',
    maskUrl: '/brand/meghjhanpi-sculpt.png',
    aspectRatio: '960 / 396',
    group: 'calligraphy',
  },
  {
    id: 'cloud',
    label: 'মেঘবিন্দু',
    fontLabel: 'হস্তলিপি ক্যালিগ্রাফি',
    note: 'মেঘ ও বৃষ্টির ফোঁটার চন্দ্রবিন্দুসহ আধুনিক বাংলা তুলির লোগো',
    maskUrl: '/brand/meghjhanpi-cloud.png',
    aspectRatio: '960 / 364',
    group: 'calligraphy',
  },
  {
    id: 'wave',
    label: 'মেঘলহরী',
    fontLabel: 'কাব্যিক সাইন-ব্রাশ',
    note: 'প্রসারিত মাত্রার ঢেউয়ে বর্ষার কাব্যিক ও ছন্দময় স্বাক্ষর',
    maskUrl: '/brand/meghjhanpi-wave.png',
    aspectRatio: '960 / 346',
    group: 'calligraphy',
  },
  {
    id: 'brush',
    label: 'রঙতুলি',
    fontLabel: 'ঢাকাই ব্রাশ-পেন',
    note: 'ইন্ডি বইয়ের প্রচ্ছদের মতো গাঢ় তুলির প্রাণবন্ত ক্যালিগ্রাফি',
    maskUrl: '/brand/meghjhanpi-brush.png',
    aspectRatio: '960 / 365',
    group: 'calligraphy',
  },
];

export const DEFAULT_WORDMARK_STYLE: WordmarkStyle = 'symbol-cloud';
const WORDMARK_VERSION_KEY = 'meghjhanpi_wordmark_ver';
const WORDMARK_CURRENT_VERSION = 'symbol-v1';

export function readStoredWordmarkStyle(): WordmarkStyle {
  try {
    const ver = localStorage.getItem(WORDMARK_VERSION_KEY);
    if (ver !== WORDMARK_CURRENT_VERSION) {
      localStorage.setItem(WORDMARK_VERSION_KEY, WORDMARK_CURRENT_VERSION);
      localStorage.setItem('meghjhanpi_wordmark_style', DEFAULT_WORDMARK_STYLE);
      return DEFAULT_WORDMARK_STYLE;
    }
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
  align?: 'left' | 'center';
  className?: string;
}

const SIZE_WIDTH_CLASSES: Record<NonNullable<MeghjhanpiWordmarkProps['size']>, string> = {
  sm: 'w-[132px]',
  md: 'w-[162px]',
  lg: 'w-[236px] sm:w-[274px]',
  hero: 'w-[300px] sm:w-[392px] lg:w-[460px]',
};

/**
 * Symbol-integrated & hand-brushed Bengali wordmark for "মেঘঝাঁপি".
 * Renders crisp transparent PNG32 masks via CSS mask-image so the ink seamlessly
 * adopts both dark (মেঘরাত) and light (কাগজবেলা) themes with subtle shimmer.
 */
export const MeghjhanpiWordmark: React.FC<MeghjhanpiWordmarkProps> = ({
  variant = DEFAULT_WORDMARK_STYLE,
  size = 'md',
  animated = true,
  align = 'left',
  className = '',
}) => {
  const option =
    WORDMARK_STYLE_OPTIONS.find((o) => o.id === variant) || WORDMARK_STYLE_OPTIONS[0];
  const widthClass = SIZE_WIDTH_CLASSES[size];
  const maskPosition = align === 'center' ? 'center center' : 'left center';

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
        WebkitMaskPosition: maskPosition,
        maskPosition,
      }}
    />
  );
};

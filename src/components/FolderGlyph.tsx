import React from 'react';
import {
  Archive,
  BookOpen,
  Briefcase,
  Code2,
  Film,
  Folder as FolderIcon,
  Heart,
  Image as ImageIcon,
  Music,
  Star,
} from 'lucide-react';
import type { FolderColor, FolderIconName } from '../types/cloud';

export const FOLDER_COLOR_CLASSES: Record<FolderColor, { bg: string; fg: string; ring: string; hex: string }> = {
  indigo: {
    bg: 'bg-[#5B74E8]/14 dark:bg-[#8EA2FF]/16',
    fg: 'text-[#5B74E8] dark:text-[#8EA2FF]',
    ring: 'border-[#5B74E8]/28 dark:border-[#8EA2FF]/30',
    hex: '#8EA2FF',
  },
  teal: {
    bg: 'bg-[#129178]/14 dark:bg-[#7EF0D4]/16',
    fg: 'text-[#129178] dark:text-[#7EF0D4]',
    ring: 'border-[#129178]/28 dark:border-[#7EF0D4]/30',
    hex: '#7EF0D4',
  },
  amber: {
    bg: 'bg-[#C28A20]/14 dark:bg-[#F2C66D]/16',
    fg: 'text-[#C28A20] dark:text-[#F2C66D]',
    ring: 'border-[#C28A20]/28 dark:border-[#F2C66D]/30',
    hex: '#F2C66D',
  },
  rose: {
    bg: 'bg-rose-500/12 dark:bg-rose-400/16',
    fg: 'text-rose-600 dark:text-rose-300',
    ring: 'border-rose-500/25 dark:border-rose-400/28',
    hex: '#FB7185',
  },
  slate: {
    bg: 'bg-slate-500/12 dark:bg-slate-400/16',
    fg: 'text-slate-600 dark:text-slate-300',
    ring: 'border-slate-500/25 dark:border-slate-400/28',
    hex: '#94A3C4',
  },
  emerald: {
    bg: 'bg-emerald-500/12 dark:bg-emerald-400/16',
    fg: 'text-emerald-700 dark:text-emerald-300',
    ring: 'border-emerald-500/25 dark:border-emerald-400/28',
    hex: '#34D399',
  },
  violet: {
    bg: 'bg-violet-500/12 dark:bg-violet-400/16',
    fg: 'text-violet-700 dark:text-violet-300',
    ring: 'border-violet-500/25 dark:border-violet-400/28',
    hex: '#A78BFA',
  },
};

const ICON_MAP: Record<FolderIconName, React.FC<{ className?: string }>> = {
  folder: FolderIcon,
  book: BookOpen,
  image: ImageIcon,
  film: Film,
  music: Music,
  archive: Archive,
  briefcase: Briefcase,
  heart: Heart,
  star: Star,
  code: Code2,
};

export const FolderGlyph: React.FC<{
  color: FolderColor;
  icon: FolderIconName;
  size?: 'sm' | 'md' | 'lg';
}> = ({ color, icon, size = 'md' }) => {
  const palette = FOLDER_COLOR_CLASSES[color] || FOLDER_COLOR_CLASSES.indigo;
  const Icon = ICON_MAP[icon] || FolderIcon;
  const boxClass =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-11 h-11 rounded-xl';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div className="relative shrink-0" style={{ perspective: '240px' }}>
      {/* Hinged flap tab */}
      <span
        aria-hidden="true"
        className="mj-folder-flap absolute -top-1 left-1.5 right-3 h-2 rounded-t-[4px] border-t border-x"
        style={{
          backgroundColor: `${palette.hex}28`,
          borderColor: `${palette.hex}55`,
        }}
      />
      {/* Woven basket box body */}
      <div
        className={`relative ${boxClass} ${palette.bg} ${palette.fg} border ${palette.ring} flex items-center justify-center overflow-hidden transition-transform duration-300 group-hover:translate-y-[1px]`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-22"
          style={{
            backgroundImage:
              `repeating-linear-gradient(45deg, ${palette.hex} 0 1px, transparent 1px 6px), repeating-linear-gradient(-45deg, ${palette.hex} 0 1px, transparent 1px 6px)`,
          }}
        />
        <Icon className={`relative z-10 ${iconClass}`} />
      </div>
    </div>
  );
};

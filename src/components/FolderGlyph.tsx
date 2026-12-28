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
    bg: 'bg-[#3451B2]/12 dark:bg-[#7FA5F8]/14',
    fg: 'text-[#3451B2] dark:text-[#7FA5F8]',
    ring: 'border-[#3451B2]/25 dark:border-[#7FA5F8]/25',
    hex: '#7FA5F8',
  },
  teal: {
    bg: 'bg-[#158473]/12 dark:bg-[#4FD1B8]/14',
    fg: 'text-[#158473] dark:text-[#4FD1B8]',
    ring: 'border-[#158473]/25 dark:border-[#4FD1B8]/25',
    hex: '#4FD1B8',
  },
  amber: {
    bg: 'bg-[#A9771E]/14 dark:bg-[#E6C17A]/15',
    fg: 'text-[#A9771E] dark:text-[#E6C17A]',
    ring: 'border-[#A9771E]/25 dark:border-[#E6C17A]/25',
    hex: '#E6C17A',
  },
  rose: {
    bg: 'bg-rose-500/12 dark:bg-rose-400/14',
    fg: 'text-rose-600 dark:text-rose-300',
    ring: 'border-rose-500/25 dark:border-rose-400/25',
    hex: '#FB7185',
  },
  slate: {
    bg: 'bg-slate-500/12 dark:bg-slate-400/14',
    fg: 'text-slate-600 dark:text-slate-300',
    ring: 'border-slate-500/25 dark:border-slate-400/25',
    hex: '#94A3B8',
  },
  emerald: {
    bg: 'bg-emerald-500/12 dark:bg-emerald-400/14',
    fg: 'text-emerald-700 dark:text-emerald-300',
    ring: 'border-emerald-500/25 dark:border-emerald-400/25',
    hex: '#34D399',
  },
  violet: {
    bg: 'bg-violet-500/12 dark:bg-violet-400/14',
    fg: 'text-violet-700 dark:text-violet-300',
    ring: 'border-violet-500/25 dark:border-violet-400/25',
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
  const boxClass = size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-10 h-10 rounded-lg';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div className={`mj-folder-tilt ${boxClass} ${palette.bg} ${palette.fg} border ${palette.ring} flex items-center justify-center shrink-0`}>
      <Icon className={iconClass} />
    </div>
  );
};

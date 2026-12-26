import React from 'react';
import {
  File as GenericFileIcon,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
} from 'lucide-react';
import type { FileCategory } from '../types/cloud';

export const CATEGORY_ACCENTS: Record<FileCategory, { color: string; bg: string; hex: string }> = {
  image: {
    color: 'text-[#187F72] dark:text-[#62D6C5]',
    bg: 'bg-[#1E9E8E]/12 dark:bg-[#62D6C5]/12',
    hex: '#62D6C5',
  },
  video: {
    color: 'text-[#4F68CE] dark:text-[#91A8FF]',
    bg: 'bg-[#637DE5]/12 dark:bg-[#91A8FF]/12',
    hex: '#91A8FF',
  },
  document: {
    color: 'text-[#9A6E1C] dark:text-[#EBC77C]',
    bg: 'bg-[#C7922E]/12 dark:bg-[#EBC77C]/12',
    hex: '#EBC77C',
  },
  audio: {
    color: 'text-violet-700 dark:text-violet-300',
    bg: 'bg-violet-500/12 dark:bg-violet-400/12',
    hex: '#A78BFA',
  },
  archive: {
    color: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-500/12 dark:bg-rose-400/12',
    hex: '#FB7185',
  },
  other: {
    color: 'text-slate-600 dark:text-slate-300',
    bg: 'bg-slate-500/12 dark:bg-slate-400/12',
    hex: '#94A3B8',
  },
};

export const FileTypeIcon: React.FC<{
  category: FileCategory;
  extension?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ category, extension = '', size = 'md' }) => {
  const accent = CATEGORY_ACCENTS[category] || CATEGORY_ACCENTS.other;
  const ext = extension.toLowerCase();

  let Icon = GenericFileIcon;
  if (category === 'image') Icon = FileImage;
  else if (category === 'video') Icon = FileVideo;
  else if (category === 'audio') Icon = FileAudio;
  else if (category === 'archive') Icon = FileArchive;
  else if (category === 'document') {
    Icon = ['csv', 'xlsx', 'xls'].includes(ext) ? FileSpreadsheet : FileText;
  }

  const boxClass =
    size === 'sm' ? 'w-8 h-8 rounded-md' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-10 h-10 rounded-lg';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div className={`${boxClass} ${accent.bg} ${accent.color} flex items-center justify-center shrink-0`}>
      <Icon className={iconClass} />
    </div>
  );
};

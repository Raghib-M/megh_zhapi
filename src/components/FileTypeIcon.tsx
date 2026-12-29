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
    color: 'text-[#129178] dark:text-[#7EF0D4]',
    bg: 'bg-[#129178]/12 dark:bg-[#7EF0D4]/14',
    hex: '#7EF0D4',
  },
  video: {
    color: 'text-[#5B74E8] dark:text-[#8EA2FF]',
    bg: 'bg-[#5B74E8]/12 dark:bg-[#8EA2FF]/14',
    hex: '#8EA2FF',
  },
  document: {
    color: 'text-[#C28A20] dark:text-[#F2C66D]',
    bg: 'bg-[#C28A20]/12 dark:bg-[#F2C66D]/14',
    hex: '#F2C66D',
  },
  audio: {
    color: 'text-[#6D48B8] dark:text-[#B998F7]',
    bg: 'bg-[#6D48B8]/12 dark:bg-[#B998F7]/14',
    hex: '#B998F7',
  },
  archive: {
    color: 'text-[#B44864] dark:text-[#FB7185]',
    bg: 'bg-[#B44864]/12 dark:bg-[#FB7185]/14',
    hex: '#FB7185',
  },
  other: {
    color: 'text-[#5A677B] dark:text-[#94A3C4]',
    bg: 'bg-[#5A677B]/12 dark:bg-[#94A3C4]/14',
    hex: '#94A3C4',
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

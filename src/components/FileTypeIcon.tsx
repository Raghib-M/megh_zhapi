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
    color: 'text-[#158473] dark:text-[#4FD1B8]',
    bg: 'bg-[#158473]/12 dark:bg-[#4FD1B8]/12',
    hex: '#4FD1B8',
  },
  video: {
    color: 'text-[#3451B2] dark:text-[#7FA5F8]',
    bg: 'bg-[#3451B2]/12 dark:bg-[#7FA5F8]/12',
    hex: '#7FA5F8',
  },
  document: {
    color: 'text-[#A9771E] dark:text-[#E6C17A]',
    bg: 'bg-[#A9771E]/12 dark:bg-[#E6C17A]/12',
    hex: '#E6C17A',
  },
  audio: {
    color: 'text-[#6D48B8] dark:text-[#B998F7]',
    bg: 'bg-[#6D48B8]/12 dark:bg-[#B998F7]/12',
    hex: '#B998F7',
  },
  archive: {
    color: 'text-[#B44864] dark:text-[#E58A9E]',
    bg: 'bg-[#B44864]/12 dark:bg-[#E58A9E]/12',
    hex: '#E58A9E',
  },
  other: {
    color: 'text-[#5A677B] dark:text-[#8C99B2]',
    bg: 'bg-[#5A677B]/12 dark:bg-[#8C99B2]/12',
    hex: '#8C99B2',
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

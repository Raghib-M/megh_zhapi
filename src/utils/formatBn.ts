import type { ActivityAction, FileCategory } from '../types/cloud';

const bnNumberFormat = new Intl.NumberFormat('bn-BD');
const bnDecimalFormat = new Intl.NumberFormat('bn-BD', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const bnDateTimeFormat = new Intl.DateTimeFormat('bn-BD', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const bnDateFormat = new Intl.DateTimeFormat('bn-BD', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const bnFullDateFormat = new Intl.DateTimeFormat('bn-BD', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatFullDateBn(date: Date = new Date()): string {
  if (Number.isNaN(date.getTime())) return '';
  return bnFullDateFormat.format(date);
}

export function formatNumberBn(value: number): string {
  return bnNumberFormat.format(Number.isFinite(value) ? value : 0);
}

export function formatPercentBn(value: number): string {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return `${bnDecimalFormat.format(clamped)}%`;
}

export function formatBytesBn(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe === 0) return '০ বাইট';
  const units = ['বাইট', 'কেবি', 'এমবি', 'জিবি', 'টিবি'];
  const k = 1024;
  const idx = Math.min(units.length - 1, Math.floor(Math.log(safe) / Math.log(k)));
  const scaled = safe / Math.pow(k, idx);
  const formatted = idx === 0 ? bnNumberFormat.format(Math.round(scaled)) : bnDecimalFormat.format(scaled);
  return `${formatted} ${units[idx]}`;
}

export function formatDateBn(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return 'অজানা তারিখ';
  return bnDateFormat.format(date);
}

export function formatDateTimeBn(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return 'অজানা সময়';
  return bnDateTimeFormat.format(date);
}

export function formatRelativeTimeBn(date: Date | null | undefined, now: Date = new Date()): string {
  if (!date || Number.isNaN(date.getTime())) return 'অজানা সময়';
  const diffSec = Math.round((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 45) return 'এইমাত্র';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${formatNumberBn(diffMin)} মিনিট আগে`;
  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) return `${formatNumberBn(diffHour)} ঘণ্টা আগে`;
  const diffDay = Math.round(diffHour / 24);
  if (diffDay === 1) return 'গতকাল';
  if (diffDay < 7) return `${formatNumberBn(diffDay)} দিন আগে`;
  return formatDateBn(date);
}

export const CATEGORY_LABELS_BN: Record<FileCategory, string> = {
  image: 'ছবি',
  video: 'ভিডিও',
  document: 'ডকুমেন্ট',
  audio: 'অডিও',
  archive: 'আর্কাইভ',
  other: 'অন্যান্য',
};

export const ACTIVITY_LABELS_BN: Record<ActivityAction, string> = {
  upload: 'ফাইল যোগ করা হয়েছে',
  rename: 'নাম পরিবর্তন করা হয়েছে',
  move: 'অন্য খোপে সরানো হয়েছে',
  download: 'নামিয়ে নেওয়া হয়েছে',
  star: 'প্রিয় তালিকায় যুক্ত হয়েছে',
  unstar: 'প্রিয় তালিকা থেকে সরানো হয়েছে',
  delete: 'ফেলে রাখা হয়েছে',
  restore: 'পুনরুদ্ধার করা হয়েছে',
  permanent_delete: 'স্থায়ীভাবে মুছে ফেলা হয়েছে',
  folder_create: 'নতুন খোপ তৈরি হয়েছে',
  folder_rename: 'খোপের নাম পরিবর্তন হয়েছে',
  folder_delete: 'খোপ মুছে ফেলা হয়েছে',
  note_create: 'নতুন নোট লেখা হয়েছে',
  note_update: 'নোট হালনাগাদ করা হয়েছে',
  note_delete: 'নোট মুছে ফেলা হয়েছে',
  pin_change: 'সিকিউরিটি পিন বদলানো হয়েছে',
  storage_pool_create: 'নতুন স্টোরেজ পুল যুক্ত হয়েছে',
  storage_pool_delete: 'স্টোরেজ পুল সরানো হয়েছে',
  login: 'ভল্টে প্রবেশ করা হয়েছে',
};

export const COLOR_LABELS_BN: Record<string, string> = {
  indigo: 'মেঘনীল',
  teal: 'বর্ষা সবুজ',
  amber: 'সোনালি রোদ',
  rose: 'পদ্ম লাল',
  slate: 'ধূসর ছায়া',
  emerald: 'নবীন পাতা',
  violet: 'সন্ধ্যা বেগুনি',
};

export const NOTE_ACCENTS: Record<string, { border: string; bar: string; label: string }> = {
  indigo: { border: 'border-[#91A8FF]/35', bar: 'bg-[#91A8FF]', label: 'মেঘনীল' },
  teal: { border: 'border-[#62D6C5]/35', bar: 'bg-[#62D6C5]', label: 'বর্ষা সবুজ' },
  amber: { border: 'border-[#EBC77C]/40', bar: 'bg-[#EBC77C]', label: 'সোনালি রোদ' },
  rose: { border: 'border-[#F07676]/35', bar: 'bg-[#F07676]', label: 'পদ্ম লাল' },
  emerald: { border: 'border-[#34D399]/35', bar: 'bg-[#34D399]', label: 'নবীন পাতা' },
  slate: { border: 'border-[var(--mj-border)]', bar: 'bg-slate-400', label: 'ধূসর ছায়া' },
};

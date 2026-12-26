import type { FileCategory, FileItem, Folder, SmartFilterCriteria } from '../types/cloud';

/**
 * Parses natural Bengali and English search queries into structured filters.
 * Examples:
 * - "সব PDF দেখাও" -> extensions: ['pdf']
 * - "বড় ভিডিওগুলো খুঁজে দাও" -> categories: ['video'], minSizeBytes: 10 MB
 * - "গত সপ্তাহে যোগ করা ফাইল" -> uploadedAfter: 7 days ago
 * - "আমার প্রিয় ছবিগুলো" -> starredOnly: true, categories: ['image']
 */
export function parseSmartQuery(rawQuery: string, now: Date = new Date()): SmartFilterCriteria {
  const original = rawQuery.trim();
  const lower = original.toLowerCase();

  const criteria: SmartFilterCriteria = {
    text: '',
    categories: [],
    extensions: [],
  };

  const summaries: string[] = [];

  // Favourites detection
  if (/(প্রিয়|প্রিয়|পছন্দের|স্টার|starred|favou?rite)/i.test(original)) {
    criteria.starredOnly = true;
    summaries.push('প্রিয় ফাইল');
  }

  // Category detection
  if (/(ছবি|ফটো|ইমেজ|image|photo|pic)/i.test(original)) {
    criteria.categories.push('image');
    summaries.push('ছবি');
  }
  if (/(ভিডিও|মুভি|ক্লিপ|video|movie)/i.test(original)) {
    criteria.categories.push('video');
    summaries.push('ভিডিও');
  }
  if (/(ডকুমেন্ট|নথি|দলিল|পিডিএফ|document|doc)/i.test(original)) {
    criteria.categories.push('document');
    summaries.push('ডকুমেন্ট');
  }
  if (/(অডিও|গান|রেকর্ড|audio|music|song)/i.test(original)) {
    criteria.categories.push('audio');
    summaries.push('অডিও');
  }
  if (/(আর্কাইভ|জিপ|archive|zip)/i.test(original)) {
    criteria.categories.push('archive');
    summaries.push('আর্কাইভ');
  }

  // Extension detection
  const extMatches = lower.match(/\b(pdf|jpg|jpeg|png|webp|gif|svg|mp4|webm|mp3|wav|docx?|xlsx?|pptx?|txt|csv|zip|rar|7z)\b/g);
  if (extMatches && extMatches.length > 0) {
    criteria.extensions = Array.from(new Set(extMatches));
    // If specific pdf/doc extension matched, remove overly broad document category so extension stays strict
    if (criteria.extensions.some((e) => ['pdf', 'txt', 'csv'].includes(e))) {
      criteria.categories = criteria.categories.filter((c) => c !== 'document');
    }
    summaries.push(criteria.extensions.map((e) => e.toUpperCase()).join(', '));
  }

  // Size detection
  if (/(বড়|বড়|ভারী|large|big|heavy)/i.test(original)) {
    criteria.minSizeBytes = 10 * 1024 * 1024; // >= 10 MB
    summaries.push('১০ এমবি বা তার বড়');
  } else if (/(ছোট|হালকা|small|tiny)/i.test(original)) {
    criteria.maxSizeBytes = 1 * 1024 * 1024; // <= 1 MB
    summaries.push('১ এমবি বা তার ছোট');
  }

  // Relative date detection
  if (/(আজ|আজকের|today)/i.test(original)) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    criteria.uploadedAfter = start;
    summaries.push('আজ যোগ করা');
  } else if (/(গত সপ্তাহ|সপ্তাহে|৭ দিন|7 day|last week|this week)/i.test(original)) {
    criteria.uploadedAfter = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    summaries.push('গত ৭ দিনে যোগ করা');
  } else if (/(গত মাস|এই মাস|৩০ দিন|30 day|last month|this month)/i.test(original)) {
    criteria.uploadedAfter = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    summaries.push('গত ৩০ দিনে যোগ করা');
  }

  // If no structured Bengali natural-language rules matched, treat as keyword search
  if (summaries.length === 0) {
    criteria.text = lower;
  } else {
    // Preserve leftover search tokens when user combines natural phrase with a keyword
    const stripped = original
      .replace(/(সব|আমার|দেখাও|খুঁজে দাও|খুঁজুন|যোগ করা|ফাইলগুলো|ফাইল|ভিডিওগুলো|ছবিগুলো|ডকুমেন্টগুলো|অডিওগুলো|আর্কাইভগুলো|গত সপ্তাহে|গত সপ্তাহের|গত মাসে|এই মাসে|আজকের|আজ|প্রিয়|প্রিয়|পছন্দের|স্টার|বড়|বড়|ভারী|ছোট|হালকা|ছবি|ভিডিও|ডকুমেন্ট|অডিও|আর্কাইভ|pdf|jpg|jpeg|png|webp|gif|svg|mp4|webm|mp3|wav|docx?|xlsx?|pptx?|txt|csv|zip|rar|7z|large|big|small|recent|starred|favou?rite|show|find|all)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (stripped.length >= 2) {
      criteria.text = stripped;
    }
    criteria.summaryBn = summaries.join(' · ');
  }

  return criteria;
}

export function filterFilesBySmartCriteria(
  files: FileItem[],
  folders: Folder[],
  criteria: SmartFilterCriteria
): FileItem[] {
  const folderNameById = new Map(folders.map((f) => [f.id, f.name.toLowerCase()]));

  return files.filter((file) => {
    if (file.trashed) return false;
    if (criteria.folderId !== undefined && file.folderId !== criteria.folderId) return false;
    if (criteria.starredOnly && !file.starred) return false;
    if (criteria.categories.length > 0 && !criteria.categories.includes(file.category)) return false;
    if (criteria.extensions.length > 0 && !criteria.extensions.includes(file.extension.toLowerCase())) return false;
    if (criteria.minSizeBytes !== undefined && file.size < criteria.minSizeBytes) return false;
    if (criteria.maxSizeBytes !== undefined && file.size > criteria.maxSizeBytes) return false;
    if (criteria.uploadedAfter && file.createdAt < criteria.uploadedAfter) return false;

    if (criteria.text) {
      const folderName = folderNameById.get(file.folderId) || '';
      const haystack = [
        file.name,
        file.originalName,
        file.extension,
        file.description || '',
        ...(file.tags || []),
        folderName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(criteria.text)) return false;
    }

    return true;
  });
}

export function sortFiles(
  files: FileItem[],
  sortField: 'name' | 'size' | 'createdAt' | 'extension',
  direction: 'asc' | 'desc'
): FileItem[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...files].sort((a, b) => {
    if (sortField === 'size') return (a.size - b.size) * factor;
    if (sortField === 'createdAt') return (a.createdAt.getTime() - b.createdAt.getTime()) * factor;
    if (sortField === 'extension') return a.extension.localeCompare(b.extension) * factor;
    return a.name.localeCompare(b.name, 'bn') * factor;
  });
}

export const QUICK_SEARCH_SUGGESTIONS: Array<{ label: string; query: string; category?: FileCategory }> = [
  { label: 'সব PDF দেখাও', query: 'সব PDF দেখাও', category: 'document' },
  { label: 'বড় ভিডিওগুলো খুঁজে দাও', query: 'বড় ভিডিওগুলো খুঁজে দাও', category: 'video' },
  { label: 'গত সপ্তাহে যোগ করা ফাইল', query: 'গত সপ্তাহে যোগ করা ফাইল' },
  { label: 'আমার প্রিয় ছবিগুলো', query: 'আমার প্রিয় ছবিগুলো', category: 'image' },
];

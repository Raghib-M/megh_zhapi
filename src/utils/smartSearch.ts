import type { FileCategory, FileItem, Folder, SmartFilterCriteria } from '../types/cloud';
import { getBengaliSeason, type BengaliSeasonId } from './skyTheme';
import { isColorCloseToHex, loadLocalTextIndex, matchNamedColorFromQuery } from './findHelpers';

const SEASON_RULES: Array<{ id: BengaliSeasonId; labelBn: string; re: RegExp }> = [
  { id: 'grishma', labelBn: 'গ্রীষ্ম', re: /(গ্রীষ্ম|গ্রীষ্মের|বৈশাখ|জ্যৈষ্ঠ|grishm[ao]|summer)/i },
  { id: 'barsha', labelBn: 'বর্ষা', re: /(বর্ষা|বর্ষার|আষাঢ়|আষাঢ়|শ্রাবণ|borsha|barsha|monsoon|rainy)/i },
  { id: 'sharat', labelBn: 'শরৎ', re: /(শরৎ|শরতের|ভাদ্র|আশ্বিন|shorot|sharat|autumn)/i },
  { id: 'hemanta', labelBn: 'হেমন্ত', re: /(হেমন্ত|হেমন্তের|কার্তিক|অগ্রহায়ণ|অগ্রহায়ণ|hemont[ao]|hemanta)/i },
  { id: 'sheet', labelBn: 'শীত', re: /(শীত|শীতের|পৌষ|মাঘ|sheet|shit|winter)/i },
  { id: 'basanta', labelBn: 'বসন্ত', re: /(বসন্ত|বসন্তের|ফাল্গুন|চৈত্র|boshont[ao]|basanta|spring)/i },
];

/**
 * Parses natural Bengali, English, and Banglish search queries into structured filters.
 * Examples:
 * - "সব PDF দেখাও" -> extensions: ['pdf']
 * - "গত বর্ষার ছবি" -> categories: ['image'], season: 'barsha'
 * - "লাল chobi" -> categories: ['image'], colorHex: '#D64545'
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

  // Favourites detection (Bangla + English + Banglish)
  if (/(প্রিয়|প্রিয়|পছন্দের|স্টার|starred|favou?rite|priyo)/i.test(original)) {
    criteria.starredOnly = true;
    summaries.push('প্রিয় ফাইল');
  }

  // Category detection (Bangla + English + Banglish)
  if (/(ছবি|ফটো|ইমেজ|image|photo|pic|chobi|chhobi|foto)/i.test(original)) {
    criteria.categories.push('image');
    summaries.push('ছবি');
  }
  if (/(ভিডিও|মুভি|ক্লিপ|video|movie|bideo)/i.test(original)) {
    criteria.categories.push('video');
    summaries.push('ভিডিও');
  }
  if (/(ডকুমেন্ট|নথি|দলিল|পিডিএফ|document|doc|nothi|kagoj)/i.test(original)) {
    criteria.categories.push('document');
    summaries.push('ডকুমেন্ট');
  }
  if (/(অডিও|গান|রেকর্ড|audio|music|song|gaan|gan|memo)/i.test(original)) {
    criteria.categories.push('audio');
    summaries.push('অডিও');
  }
  if (/(আর্কাইভ|জিপ|archive|zip)/i.test(original)) {
    criteria.categories.push('archive');
    summaries.push('আর্কাইভ');
  }

  // Season detection (e.g. "গত বর্ষার ছবি", "sharat")
  for (const rule of SEASON_RULES) {
    if (rule.re.test(original)) {
      criteria.season = rule.id;
      summaries.push(`${rule.labelBn} ঋতু`);
      break;
    }
  }

  // Color detection (e.g. "লাল ছবি", "teal photo", "nil")
  const matchedColor = matchNamedColorFromQuery(original);
  if (matchedColor) {
    criteria.colorHex = matchedColor.hex;
    summaries.push(`${matchedColor.labelBn} রঙ`);
  }

  // Extension detection
  const extMatches = lower.match(/\b(pdf|jpg|jpeg|png|webp|gif|svg|mp4|webm|mp3|wav|m4a|flac|docx?|xlsx?|pptx?|txt|csv|zip|rar|7z)\b/g);
  if (extMatches && extMatches.length > 0) {
    criteria.extensions = Array.from(new Set(extMatches));
    if (criteria.extensions.some((e) => ['pdf', 'txt', 'csv'].includes(e))) {
      criteria.categories = criteria.categories.filter((c) => c !== 'document');
    }
    summaries.push(criteria.extensions.map((e) => e.toUpperCase()).join(', '));
  }

  // Size detection (Bangla + English + Banglish)
  if (/(বড়|বড়|ভারী|large|big|heavy|\bboro\b)/i.test(original)) {
    criteria.minSizeBytes = 10 * 1024 * 1024; // >= 10 MB
    summaries.push('১০ এমবি বা তার বড়');
  } else if (/(ছোট|হালকা|small|tiny|\bchoto\b|\bchhoto\b)/i.test(original)) {
    criteria.maxSizeBytes = 1 * 1024 * 1024; // <= 1 MB
    summaries.push('১ এমবি বা তার ছোট');
  }

  // Relative date detection (Bangla + English + Banglish)
  if (/(আজ|আজকের|today|\baaj\b|\baj\b)/i.test(original)) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    criteria.uploadedAfter = start;
    summaries.push('আজ যোগ করা');
  } else if (/(গত সপ্তাহ|সপ্তাহে|৭ দিন|7 day|last week|this week|goto soptahe)/i.test(original)) {
    criteria.uploadedAfter = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    summaries.push('গত ৭ দিনে যোগ করা');
  } else if (/(গত মাস|এই মাস|৩০ দিন|30 day|last month|this month|goto mashe)/i.test(original)) {
    criteria.uploadedAfter = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    summaries.push('গত ৩০ দিনে যোগ করা');
  }

  if (summaries.length === 0) {
    criteria.text = lower;
  } else {
    let stripped = original
      .replace(/(গত সপ্তাহে|গত সপ্তাহের|গত মাসে|এই মাসে|যোগ করা|খুঁজে দাও|সব|আমার|দেখাও|খুঁজুন|ফাইলগুলো|ফাইল|ভিডিওগুলো|ছবিগুলো|ডকুমেন্টগুলো|অডিওগুলো|আর্কাইভগুলো|আজকের|আজ|প্রিয়|প্রিয়|পছন্দের|স্টার|বড়|বড়|ভারী|ছোট|হালকা|ছবি|ফটো|ভিডিও|ডকুমেন্ট|অডিও|গান|আর্কাইভ|গ্রীষ্মের|গ্রীষ্ম|বর্ষার|বর্ষা|শরতের|শরৎ|হেমন্তের|হেমন্ত|শীতের|শীত|বসন্তের|বসন্ত|লাল|কমলা|হলুদ|সবুজ|নীল|টিল|বেগুনি|গোলাপি|সাদা|কালো|রঙের|রঙ|গত|এই|pdf|jpg|jpeg|png|webp|gif|svg|mp4|webm|mp3|wav|m4a|flac|docx?|xlsx?|pptx?|txt|csv|zip|rar|7z|large|big|small|recent|starred|favou?rite|show|find|all|chobi|chhobi|foto|gaan|gan|nothi|kagoj|boro|choto|chhoto|priyo|borsha|barsha|shorot|sharat|sheet|shit|grishmo|grishma|hemonto|hemanta|boshonto|basanta|monsoon|summer|winter|autumn|spring|red|blue|teal|green|yellow|orange|purple|pink|white|black|dark|nil|neel|lal|laal|sobuj|shobuj|holud|komola|sada|shada|kalo|photo|image|video|movie|audio|music|song|document|doc)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (matchedColor) {
      for (const kw of matchedColor.keywords) {
        stripped = stripped.replace(new RegExp(kw, 'gi'), ' ');
      }
      stripped = stripped.replace(/\s+/g, ' ').trim();
    }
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
  criteria: SmartFilterCriteria,
  textIndexOverride?: Record<string, string>
): FileItem[] {
  const folderNameById = new Map(folders.map((f) => [f.id, f.name.toLowerCase()]));
  const textIndex = textIndexOverride ?? (criteria.text ? loadLocalTextIndex() : {});

  return files.filter((file) => {
    if (file.trashed) return false;
    if (criteria.folderId !== undefined && file.folderId !== criteria.folderId) return false;
    if (criteria.starredOnly && !file.starred) return false;
    if (criteria.categories.length > 0 && !criteria.categories.includes(file.category)) return false;
    if (criteria.extensions.length > 0 && !criteria.extensions.includes(file.extension.toLowerCase())) return false;
    if (criteria.minSizeBytes !== undefined && file.size < criteria.minSizeBytes) return false;
    if (criteria.maxSizeBytes !== undefined && file.size > criteria.maxSizeBytes) return false;
    if (criteria.uploadedAfter && file.createdAt < criteria.uploadedAfter) return false;

    if (criteria.season) {
      const refDate = file.capturedAt || file.createdAt;
      if (getBengaliSeason(refDate).id !== criteria.season) return false;
    }

    if (criteria.colorHex && !isColorCloseToHex(file.dominantColor, criteria.colorHex)) {
      return false;
    }

    if (criteria.text) {
      const folderName = folderNameById.get(file.folderId) || '';
      const indexedContent = [file.indexedText || '', textIndex[file.id] || ''].filter(Boolean).join(' ');
      const haystack = [
        file.name,
        file.originalName,
        file.extension,
        file.description || '',
        indexedContent,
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
  { label: 'গত বর্ষার ছবি', query: 'গত বর্ষার ছবি', category: 'image' },
  { label: 'সব PDF দেখাও', query: 'সব PDF দেখাও', category: 'document' },
  { label: 'বড় ভিডিওগুলো খুঁজে দাও', query: 'বড় ভিডিওগুলো খুঁজে দাও', category: 'video' },
  { label: 'নীল রঙের ছবি', query: 'নীল ছবি', category: 'image' },
  { label: 'গত সপ্তাহে যোগ করা ফাইল', query: 'গত সপ্তাহে যোগ করা ফাইল' },
];

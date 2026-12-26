import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem } from '../types/cloud';
import {
  computeTextStats,
  computeVaultInsights,
  extractTopTags,
  getImageFilterCss,
  matchesSmartLens,
  parseReadableBlocks,
} from './previewHelpers';

function makeFile(overrides: Partial<FileItem>): FileItem {
  return {
    id: overrides.id || 'f1',
    ownerId: 'owner',
    name: overrides.name || 'sample.txt',
    originalName: overrides.originalName || 'sample.txt',
    storagePath: 'files/f1/sample.txt',
    mimeType: 'text/plain',
    extension: 'txt',
    category: 'document',
    size: 1024,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: new Date('2026-12-20T00:00:00Z'),
    updatedAt: new Date('2026-12-20T00:00:00Z'),
    ...overrides,
  };
}

test('getImageFilterCss resolves monsoon and fallback presets', () => {
  assert.equal(getImageFilterCss('original'), 'none');
  assert.ok(getImageFilterCss('monsoon').includes('hue-rotate'));
  assert.ok(getImageFilterCss('mono').includes('grayscale'));
});

test('computeTextStats counts Bengali words, chars, lines, and reading minutes', () => {
  assert.deepEqual(computeTextStats('   '), { words: 0, chars: 0, lines: 0, readMinutes: 0 });
  const stats = computeTextStats('বর্ষার দিনে মেঘঝাঁপি\nনিরাপদ ব্যক্তিগত আকাশ');
  assert.equal(stats.words, 6);
  assert.equal(stats.lines, 2);
  assert.equal(stats.readMinutes, 1);
  assert.ok(stats.chars > 10);
});

test('parseReadableBlocks parses headings, quotes, lists, code fences, and paragraphs safely', () => {
  const md = [
    '# মেঘঝাঁপি নোট',
    '',
    '> বর্ষার প্রথম চিঠি',
    '',
    '- ছবি সাজানো',
    '- নোট সংরক্ষণ',
    '',
    '```',
    'const sky = true;',
    '```',
    '',
    'সাধারণ একটি অনুচ্ছেদ।',
  ].join('\n');

  const blocks = parseReadableBlocks(md);
  assert.equal(blocks[0].type, 'h1');
  assert.equal(blocks[1].type, 'quote');
  assert.equal(blocks[2].type, 'list');
  if (blocks[2].type === 'list') {
    assert.deepEqual(blocks[2].items, ['ছবি সাজানো', 'নোট সংরক্ষণ']);
  }
  assert.equal(blocks[3].type, 'code');
  assert.equal(blocks[4].type, 'p');
});

test('extractTopTags, matchesSmartLens, and computeVaultInsights ignore trashed files', () => {
  const now = new Date('2026-12-26T00:00:00Z').getTime();
  const files = [
    makeFile({ id: 'a', size: 8 * 1024 * 1024, starred: true, tags: ['বর্ষা', 'স্মৃতি'], createdAt: new Date(now - 2 * 86400_000) }),
    makeFile({ id: 'b', size: 2 * 1024 * 1024, category: 'image', folderId: 'fld1', tags: ['বর্ষা'], createdAt: new Date(now - 20 * 86400_000) }),
    makeFile({ id: 'c', size: 50 * 1024 * 1024, trashed: true, tags: ['গোপন'] }),
  ];

  assert.deepEqual(extractTopTags(files), [
    { tag: 'বর্ষা', count: 2 },
    { tag: 'স্মৃতি', count: 1 },
  ]);
  assert.equal(matchesSmartLens(files[0], 'starred', now), true);
  assert.equal(matchesSmartLens(files[0], 'large', now), true);
  assert.equal(matchesSmartLens(files[0], 'recent7', now), true);
  assert.equal(matchesSmartLens(files[1], 'recent7', now), false);
  assert.equal(matchesSmartLens(files[1], 'tagged', now), true);

  const insights = computeVaultInsights(files);
  assert.equal(insights.starredCount, 1);
  assert.equal(insights.taggedCount, 2);
  assert.equal(insights.uncategorizedCount, 1);
  assert.equal(insights.imageCount, 1);
  assert.equal(insights.largestFile?.id, 'a');
});

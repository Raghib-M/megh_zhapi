import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem, Folder } from '../types/cloud';
import {
  colorDistance,
  findSimilarPhotos,
  isColorCloseToHex,
  matchNamedColorFromQuery,
  parseHexRgb,
} from './findHelpers';
import { filterFilesBySmartCriteria, parseSmartQuery } from './smartSearch';

const baseFolders: Folder[] = [
  {
    id: 'f-monsoon',
    ownerId: 'u1',
    name: 'বর্ষার অ্যালবাম',
    parentId: '',
    color: 'teal',
    icon: 'image',
    starred: false,
    trashed: false,
    createdAt: new Date('2026-07-01T00:00:00Z'),
    updatedAt: new Date('2026-07-01T00:00:00Z'),
  },
];

const sampleFiles: FileItem[] = [
  {
    id: 'img-monsoon-blue',
    ownerId: 'u1',
    name: 'শ্রাবণের-আকাশ.jpg',
    originalName: 'শ্রাবণের-আকাশ.jpg',
    storagePath: 'p/1',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 4_000_000,
    folderId: 'f-monsoon',
    starred: true,
    trashed: false,
    tags: ['আকাশ'],
    dominantColor: '#4A6ED8',
    width: 1600,
    height: 1000,
    capturedAt: new Date('2026-07-20T09:00:00Z'), // Asharh / Barsha
    createdAt: new Date('2026-07-20T09:00:00Z'),
    updatedAt: new Date('2026-07-20T09:00:00Z'),
  },
  {
    id: 'img-monsoon-blue-2',
    ownerId: 'u1',
    name: 'নদীর-বৃষ্টি.jpg',
    originalName: 'নদীর-বৃষ্টি.jpg',
    storagePath: 'p/2',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 3_200_000,
    folderId: 'f-monsoon',
    starred: false,
    trashed: false,
    tags: [],
    dominantColor: '#5476DE',
    width: 1600,
    height: 1000,
    capturedAt: new Date('2026-07-22T15:00:00Z'),
    createdAt: new Date('2026-07-22T15:00:00Z'),
    updatedAt: new Date('2026-07-22T15:00:00Z'),
  },
  {
    id: 'img-winter-orange',
    ownerId: 'u1',
    name: 'পৌষের-শিউলি.jpg',
    originalName: 'পৌষের-শিউলি.jpg',
    storagePath: 'p/3',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 2_800_000,
    folderId: '',
    starred: false,
    trashed: false,
    tags: ['শিউলি'],
    dominantColor: '#F0803C',
    width: 1000,
    height: 1600,
    capturedAt: new Date('2026-12-20T07:00:00Z'), // Poush / Sheet
    createdAt: new Date('2026-12-20T07:00:00Z'),
    updatedAt: new Date('2026-12-20T07:00:00Z'),
  },
  {
    id: 'pdf-receipt',
    ownerId: 'u1',
    name: 'স্ক্যান-রসিদ.pdf',
    originalName: 'স্ক্যান-রসিদ.pdf',
    storagePath: 'p/4',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 900_000,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: new Date('2026-11-10T10:00:00Z'),
    updatedAt: new Date('2026-11-10T10:00:00Z'),
  },
];

test('parseHexRgb and perceptual colorDistance handle valid and invalid hex values', () => {
  assert.deepEqual(parseHexRgb('#5FC9BC'), { r: 95, g: 201, b: 188 });
  assert.deepEqual(parseHexRgb('#fff'), { r: 255, g: 255, b: 255 });
  assert.equal(parseHexRgb('invalid'), null);
  assert.equal(colorDistance({ r: 10, g: 20, b: 30 }, { r: 10, g: 20, b: 30 }), 0);
  assert.ok(isColorCloseToHex('#4A6ED8', '#4F6FE0'));
  assert.equal(isColorCloseToHex('#F0803C', '#4F6FE0'), false);
});

test('smartSearch understands "গত বর্ষার ছবি", Banglish, and color tokens', () => {
  const monsoon = parseSmartQuery('গত বর্ষার ছবি', new Date('2026-12-30T00:00:00Z'));
  assert.deepEqual(monsoon.categories, ['image']);
  assert.equal(monsoon.season, 'barsha');
  assert.equal(monsoon.text, '');
  assert.deepEqual(
    filterFilesBySmartCriteria(sampleFiles, baseFolders, monsoon).map((f) => f.id),
    ['img-monsoon-blue', 'img-monsoon-blue-2']
  );

  const banglish = parseSmartQuery('priyo nil chobi', new Date('2026-12-30T00:00:00Z'));
  assert.equal(banglish.starredOnly, true);
  assert.deepEqual(banglish.categories, ['image']);
  assert.equal(banglish.colorHex, '#4F6FE0');
  assert.deepEqual(
    filterFilesBySmartCriteria(sampleFiles, baseFolders, banglish).map((f) => f.id),
    ['img-monsoon-blue']
  );

  const namedOrange = matchNamedColorFromQuery('কমলা ফুল');
  assert.equal(namedOrange?.id, 'orange');
});

test('filterFilesBySmartCriteria matches extracted PDF/OCR text index', () => {
  const query = parseSmartQuery('রবীন্দ্রনাথ');
  const results = filterFilesBySmartCriteria(sampleFiles, baseFolders, query, {
    'pdf-receipt': 'বইমেলা রসিদ রবীন্দ্রনাথ গীতাঞ্জলি মোট মূল্য ৫৪০ টাকা',
  });
  assert.deepEqual(results.map((f) => f.id), ['pdf-receipt']);
});

test('findSimilarPhotos ranks same-color same-ratio recent photos highest', () => {
  const matches = findSimilarPhotos(sampleFiles[0], sampleFiles);
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].file.id, 'img-monsoon-blue-2');
  assert.ok(matches[0].score > 80);
});

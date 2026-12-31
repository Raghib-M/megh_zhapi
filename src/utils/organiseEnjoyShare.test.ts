import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem } from '../types/cloud';
import {
  buildMemoryFilmFrames,
  buildSmartAlbums,
  createPostcardShare,
  getCapsuleDaysRemaining,
  isCapsuleUnlocked,
  isPostcardActive,
  revokePostcardById,
  suggestTitleAndTags,
  togglePdfBookmark,
} from './organiseEnjoyShare';

const sampleFiles: FileItem[] = [
  {
    id: 'a-1',
    ownerId: 'u1',
    name: 'IMG_20260720_101500.jpg',
    originalName: 'IMG_20260720_101500.jpg',
    storagePath: 'p/1',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 4_000_000,
    folderId: '',
    starred: true,
    trashed: false,
    tags: [],
    dominantColor: '#5FC9BC',
    capturedAt: new Date('2026-07-20T10:15:00Z'),
    createdAt: new Date('2026-07-20T10:15:00Z'),
    updatedAt: new Date('2026-07-20T10:15:00Z'),
  },
  {
    id: 'a-2',
    ownerId: 'u1',
    name: 'গানের-রেকর্ডিং.m4a',
    originalName: 'গানের-রেকর্ডিং.m4a',
    storagePath: 'p/2',
    mimeType: 'audio/mp4',
    extension: 'm4a',
    category: 'audio',
    size: 8_200_000,
    folderId: '',
    starred: false,
    trashed: false,
    tags: ['গান'],
    createdAt: new Date('2026-12-10T09:00:00Z'),
    updatedAt: new Date('2026-12-10T09:00:00Z'),
  },
  {
    id: 'a-3',
    ownerId: 'u1',
    name: 'উপন্যাস.pdf',
    originalName: 'উপন্যাস.pdf',
    storagePath: 'p/3',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 2_600_000,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: new Date('2026-12-22T09:00:00Z'),
    updatedAt: new Date('2026-12-22T09:00:00Z'),
  },
];

test('buildSmartAlbums groups starred, monsoon, audio, and reading room files cleanly', () => {
  const albums = buildSmartAlbums(sampleFiles, new Date('2026-12-30T12:00:00Z'));
  const ids = albums.map((a) => a.id);
  assert.ok(ids.includes('starred'));
  assert.ok(ids.includes('barsha'));
  assert.ok(ids.includes('music-room'));
  assert.ok(ids.includes('reading-room'));
});

test('suggestTitleAndTags replaces generic camera filenames with poetic Bengali titles & tags', () => {
  const suggestion = suggestTitleAndTags(sampleFiles[0]);
  assert.match(suggestion.suggestedTitle, /বর্ষা/);
  assert.ok(suggestion.suggestedTags.includes('বর্ষা'));
  assert.ok(suggestion.suggestedTags.includes('প্রিয়'));
});

test('time capsule lock, countdown, and ceremonial unlock evaluation work accurately', () => {
  const capsule = {
    id: 'c-1',
    title: '২০২৭-এর চিঠি',
    letter: 'নতুন বছরের শুভেচ্ছা',
    fileIds: ['a-1'],
    unlockDateIso: '2027-01-10',
    createdAtIso: '2026-12-30T00:00:00Z',
  };
  assert.equal(isCapsuleUnlocked(capsule, new Date('2026-12-30T12:00:00Z')), false);
  assert.ok(getCapsuleDaysRemaining(capsule, new Date('2026-12-30T12:00:00Z')) >= 10);
  assert.equal(isCapsuleUnlocked(capsule, new Date('2027-01-10T01:00:00Z')), true);
});

test('togglePdfBookmark adds, sorts, and removes PDF reading room bookmarks', () => {
  let list = togglePdfBookmark([], 'a-3', 42, 'প্রিয় অধ্যায়');
  list = togglePdfBookmark(list, 'a-3', 12, 'ভূমিকা');
  assert.deepEqual(list.map((b) => b.pageNumber), [12, 42]);
  list = togglePdfBookmark(list, 'a-3', 12);
  assert.deepEqual(list.map((b) => b.pageNumber), [42]);
});

test('postcard share supports expiry checking and one-click revoke', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const card = createPostcardShare({
    title: 'বর্ষার বিকেল',
    messageBn: 'তোমার জন্য এই ছবিটি',
    fileName: 'IMG_20260720_101500.jpg',
    expiryDays: 7,
    now,
  });
  assert.equal(isPostcardActive(card, now), true);
  assert.equal(isPostcardActive(card, new Date('2027-01-10T12:00:00Z')), false);

  const revoked = revokePostcardById([card], card.id);
  assert.equal(isPostcardActive(revoked[0], now), false);
});

test('buildMemoryFilmFrames returns ordered photo frames with captions', () => {
  const frames = buildMemoryFilmFrames(sampleFiles);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].seasonBn, 'বর্ষা');
});

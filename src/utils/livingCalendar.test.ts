import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem } from '../types/cloud';
import {
  buildYearInReviewCards,
  formatDurationBn,
  getCulturalDayLook,
} from './livingCalendar';

function makeFile(overrides: Partial<FileItem>): FileItem {
  return {
    id: overrides.id || 'f1',
    ownerId: overrides.ownerId || 'owner-1',
    name: overrides.name || 'sample.jpg',
    originalName: overrides.originalName || overrides.name || 'sample.jpg',
    storagePath: overrides.storagePath || 'files/sample.jpg',
    extension: overrides.extension || 'jpg',
    mimeType: overrides.mimeType || 'image/jpeg',
    category: overrides.category || 'image',
    size: overrides.size ?? 1_500_000,
    folderId: overrides.folderId || '',
    starred: overrides.starred ?? false,
    trashed: overrides.trashed ?? false,
    tags: overrides.tags || [],
    createdAt: overrides.createdAt || new Date('2026-07-12T10:00:00Z'),
    updatedAt: overrides.updatedAt || new Date('2026-07-12T10:00:00Z'),
  };
}

test('getCulturalDayLook identifies Ekushey silently and Pohela Boishakh warmly', () => {
  const ekushey = getCulturalDayLook(new Date('2026-02-21T08:00:00Z'));
  assert.equal(ekushey.id, 'ekushey');
  assert.equal(ekushey.respectfulQuiet, true);

  const boishakh = getCulturalDayLook(new Date('2026-04-14T08:00:00Z'));
  assert.equal(boishakh.id, 'pohela_boishakh');
  assert.equal(boishakh.respectfulQuiet, false);

  const barsha = getCulturalDayLook(new Date('2026-07-20T08:00:00Z'));
  assert.equal(barsha.id, 'barsha');

  const sharat = getCulturalDayLook(new Date('2026-09-10T08:00:00Z'));
  assert.equal(sharat.id, 'sharat');

  const poush = getCulturalDayLook(new Date('2026-12-30T08:00:00Z'));
  assert.equal(poush.id, 'poush');
});

test('formatDurationBn formats seconds into Bengali mm:ss', () => {
  assert.equal(formatDurationBn(0), '০০:০০');
  assert.equal(formatDurationBn(65), '০১:০৫');
  assert.equal(formatDurationBn(-10), '০০:০০');
  assert.equal(formatDurationBn(600), '১০:০০');
});

test('buildYearInReviewCards returns 8 cards cleanly for 0 and populated files', () => {
  const emptyCards = buildYearInReviewCards([], 2026);
  assert.equal(emptyCards.length, 8);
  assert.equal(emptyCards[0].valueBn, '০ টি');

  const sample: FileItem[] = [
    makeFile({ id: 'a', size: 2_000_000, category: 'image', starred: true, createdAt: new Date('2026-07-10T00:00:00Z') }),
    makeFile({ id: 'b', size: 5_000_000, category: 'image', createdAt: new Date('2026-07-15T00:00:00Z'), name: 'বড়-বর্ষা.jpg' }),
    makeFile({ id: 'c', size: 1_000_000, category: 'document', extension: 'pdf', createdAt: new Date('2025-05-01T00:00:00Z') }),
    makeFile({ id: 'd', size: 9_000_000, trashed: true, createdAt: new Date('2026-07-18T00:00:00Z') }),
  ];

  const cards = buildYearInReviewCards(sample, 2026, new Date('2026-12-30T00:00:00Z'));
  assert.equal(cards.length, 8);
  assert.equal(cards[0].valueBn, '২ টি');
  assert.equal(cards[2].valueBn, 'জুলাই');
  assert.match(cards[5].captionBn, /বড়-বর্ষা\.jpg/);
  assert.equal(cards[6].valueBn, '১ টি');
});

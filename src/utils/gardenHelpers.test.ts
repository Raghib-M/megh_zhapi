import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem } from '../types/cloud';
import {
  computeGardenStage,
  formatTimerClockBn,
  getBreathPhase,
  pickRandomWalkFile,
  summarizeGarden,
} from './gardenHelpers';

function makeFile(overrides: Partial<FileItem> = {}): FileItem {
  const now = new Date('2026-12-28T10:00:00Z');
  return {
    id: overrides.id || 'f1',
    name: overrides.name || 'sample.pdf',
    originalName: overrides.name || 'sample.pdf',
    extension: 'pdf',
    mimeType: 'application/pdf',
    category: 'document',
    size: 1024,
    folderId: '',
    storagePath: 'p/sample.pdf',
    downloadUrl: 'https://example.com/sample.pdf',
    ownerId: 'owner',
    starred: false,
    trashed: false,
    tags: [],
    description: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('computeGardenStage rewards curation cleanly from seed to evergreen', () => {
  assert.equal(computeGardenStage(makeFile()).stage, 'seed');
  assert.equal(computeGardenStage(makeFile({ folderId: 'fld_1' })).stage, 'sprout');
  assert.equal(
    computeGardenStage(makeFile({ folderId: 'fld_1', tags: ['কাজ'] })).stage,
    'sapling'
  );
  assert.equal(
    computeGardenStage(
      makeFile({ folderId: 'fld_1', tags: ['স্মৃতি'], starred: true, description: 'প্রিয় নোট' })
    ).stage,
    'evergreen'
  );
});

test('summarizeGarden ignores trashed items and counts stages accurately', () => {
  const summary = summarizeGarden([
    makeFile({ id: '1' }),
    makeFile({ id: '2', folderId: 'fld_1' }),
    makeFile({ id: '3', folderId: 'fld_1', tags: ['গুরুত্বপূর্ণ'] }),
    makeFile({ id: '4', folderId: 'fld_1', starred: true, tags: ['প্রিয়'] }),
    makeFile({ id: '5', trashed: true, starred: true }),
  ]);
  assert.deepEqual(summary, {
    seed: 1,
    sprout: 1,
    sapling: 1,
    evergreen: 1,
    totalActive: 4,
  });
});

test('pickRandomWalkFile avoids repeating previous file when multiple exist', () => {
  const files = [
    makeFile({ id: 'a' }),
    makeFile({ id: 'b' }),
    makeFile({ id: 'c', trashed: true }),
  ];
  assert.equal(pickRandomWalkFile([], undefined, () => 0), null);
  assert.equal(pickRandomWalkFile([files[0]], 'a', () => 0)?.id, 'a');
  assert.equal(pickRandomWalkFile(files, 'a', () => 0)?.id, 'b');
});

test('formatTimerClockBn formats minutes and seconds with Bengali digits', () => {
  assert.equal(formatTimerClockBn(1500), '২৫:০০');
  assert.equal(formatTimerClockBn(65), '০১:০৫');
  assert.equal(formatTimerClockBn(-4), '০০:০০');
});

test('getBreathPhase follows 4-7-8 breathing cycle boundaries', () => {
  assert.equal(getBreathPhase(0).phase, 'inhale');
  assert.equal(getBreathPhase(3.9).phase, 'inhale');
  assert.equal(getBreathPhase(4).phase, 'hold');
  assert.equal(getBreathPhase(10.5).phase, 'hold');
  assert.equal(getBreathPhase(11).phase, 'exhale');
  assert.equal(getBreathPhase(19).phase, 'inhale');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeAlpanaBn,
  generateFolderAlpana,
  type AlpanaFileInput,
} from './alpanaGenerator.ts';

const NOW_MS = Date.parse('2026-12-31T00:00:00Z');

test('returns calm minimal আলপনা for empty folders', () => {
  const spec = generateFolderAlpana('folder-empty', [], NOW_MS);
  assert.equal(spec.isEmpty, true);
  assert.equal(spec.dominantCategory, 'empty');
  assert.equal(spec.petalCount, 6);
  assert.equal(spec.innerRingCount, 1);
  assert.equal(spec.typeShares.length, 0);
  assert.match(describeAlpanaBn(spec), /খালি/);
});

test('produces identical আলপনা regardless of file input order', () => {
  const items: AlpanaFileInput[] = [
    { category: 'image', size: 4_000_000, createdAt: '2026-12-01T00:00:00Z' },
    { category: 'document', size: 1_500_000, createdAt: '2026-11-15T00:00:00Z' },
    { category: 'audio', size: 8_000_000, createdAt: '2026-10-05T00:00:00Z' },
  ];
  const a = generateFolderAlpana('folder-alpha', items, NOW_MS);
  const b = generateFolderAlpana('folder-alpha', [...items].reverse(), NOW_MS);
  assert.deepEqual(a, b);
});

test('evolves geometry when type mix, size tier, or age changes', () => {
  const imageFolder = generateFolderAlpana(
    'f1',
    [{ category: 'image', size: 3_000_000, createdAt: '2026-12-20T00:00:00Z' }],
    NOW_MS
  );
  const videoFolder = generateFolderAlpana(
    'f1',
    [{ category: 'video', size: 3_000_000, createdAt: '2026-12-20T00:00:00Z' }],
    NOW_MS
  );
  assert.notEqual(imageFolder.petalCount, videoFolder.petalCount);
  assert.notEqual(imageFolder.seed, videoFolder.seed);

  const largeFolder = generateFolderAlpana(
    'f1',
    [{ category: 'image', size: 140 * 1024 * 1024, createdAt: '2026-12-20T00:00:00Z' }],
    NOW_MS
  );
  assert.equal(imageFolder.innerRingCount, 1);
  assert.equal(largeFolder.innerRingCount, 3);
  assert.notEqual(imageFolder.dotCount, largeFolder.dotCount);

  const oldFolder = generateFolderAlpana(
    'f1',
    [{ category: 'image', size: 3_000_000, createdAt: '2025-06-01T00:00:00Z' }],
    NOW_MS
  );
  assert.equal(imageFolder.ageBucket, 'new');
  assert.equal(oldFolder.ageBucket, 'archive');
  assert.notEqual(oldFolder.seed, imageFolder.seed);
});

test('normalizes typeShares to 100 percent and handles 5000 files cleanly', () => {
  const many: AlpanaFileInput[] = Array.from({ length: 5000 }, (_, i) => ({
    category: i % 5 === 0 ? 'video' : i % 3 === 0 ? 'document' : 'image',
    size: 500_000 + (i % 7) * 200_000,
    createdAt: '2026-08-12T00:00:00Z',
  }));
  const spec = generateFolderAlpana('folder-5k', many, NOW_MS);
  assert.equal(spec.totalFiles, 5000);
  const sumPct = spec.typeShares.reduce((s, t) => s + t.percent, 0);
  assert.equal(sumPct, 100);
  assert.equal(spec.dominantCategory, 'image');
  assert.equal(spec.sizeTier, 3);
  assert.match(describeAlpanaBn(spec), /ছবি/);
});

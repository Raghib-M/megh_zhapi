import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeShiuliWiltState,
  extractMemoryYears,
  getRiverBankTheme,
  isOneYearAnniversary,
  layoutShiuliBlossoms,
} from './livingPlaces.ts';

const NOW = new Date('2026-12-31T00:00:00Z');

test('wilts fallen শিউলি blossoms progressively across 30 days', () => {
  const fresh = computeShiuliWiltState('2026-12-30T00:00:00Z', NOW);
  const fading = computeShiuliWiltState('2026-12-15T00:00:00Z', NOW);
  const wilted = computeShiuliWiltState('2026-12-04T00:00:00Z', NOW);

  assert.equal(fresh.stage, 'fresh');
  assert.equal(fading.stage, 'fading');
  assert.equal(wilted.stage, 'wilted');
  assert.ok(fresh.petalOpacity > fading.petalOpacity);
  assert.ok(fading.petalOpacity > wilted.petalOpacity);
});

test('places trashed items deterministically under the শিউলি tree within bounds', () => {
  const items = [
    { id: 't-1', name: 'ভোরের-ছবি.jpg', kind: 'file' as const, trashedAt: '2026-12-29T00:00:00Z' },
    { id: 't-2', name: 'পুরনো-খোপ', kind: 'folder' as const, trashedAt: '2026-12-12T00:00:00Z' },
  ];
  const a = layoutShiuliBlossoms(items, NOW);
  const b = layoutShiuliBlossoms(items, NOW);
  assert.deepEqual(a, b);
  for (const p of a) {
    assert.ok(p.xPct >= 12 && p.xPct <= 88);
    assert.ok(p.yPct >= 66 && p.yPct <= 90);
  }
  assert.ok(a[1].scale > a[0].scale); // folder blossoms are slightly fuller
});

test('returns distinct seasonal river bank themes and extracts sorted years', () => {
  assert.equal(getRiverBankTheme('barsha').weatherKind, 'rain');
  assert.equal(getRiverBankTheme('sharat').weatherKind, 'kash');
  assert.equal(getRiverBankTheme('sheet').weatherKind, 'mist');
  assert.equal(getRiverBankTheme('basanta').weatherKind, 'petals');

  const years = extractMemoryYears([
    new Date('2024-05-01T00:00:00Z'),
    new Date('2026-08-14T00:00:00Z'),
    new Date('2025-11-20T00:00:00Z'),
    new Date('2026-01-03T00:00:00Z'),
  ]);
  assert.deepEqual(years, [2026, 2025, 2024]);
});

test('marks files older than one year with the tiny paper-boat anniversary flag', () => {
  assert.equal(isOneYearAnniversary(new Date('2025-12-20T00:00:00Z'), NOW), true);
  assert.equal(isOneYearAnniversary(new Date('2026-11-15T00:00:00Z'), NOW), false);
});

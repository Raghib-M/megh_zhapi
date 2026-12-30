import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampleKanthaFiles,
  buildSampleTodayFireflies,
  formatMonthKeyBn,
  getMotifForCategory,
  getSkyMoodForHour,
  getStitchDensityTier,
  groupFilesByMonthRows,
  toBanglaDigits,
} from './kanthaLayout.ts';

test('maps every file category to its authentic Bengali kantha motif', () => {
  assert.equal(getMotifForCategory('image'), 'phul');
  assert.equal(getMotifForCategory('document'), 'kolka');
  assert.equal(getMotifForCategory('audio'), 'dheu');
  assert.equal(getMotifForCategory('video'), 'mach');
  assert.equal(getMotifForCategory('archive'), 'dhan');
  assert.equal(getMotifForCategory('other'), 'dhan');
});

test('computes stitch density tier monotonically from file byte size', () => {
  assert.equal(getStitchDensityTier(0), 1);
  assert.equal(getStitchDensityTier(1_500_000), 1);
  assert.equal(getStitchDensityTier(2 * 1024 * 1024), 2);
  assert.equal(getStitchDensityTier(18 * 1024 * 1024), 2);
  assert.equal(getStitchDensityTier(20 * 1024 * 1024), 3);
  assert.equal(getStitchDensityTier(85 * 1024 * 1024), 3);
});

test('groups sample kantha files into newest-first monthly rows with accurate totals', () => {
  const sample = buildSampleKanthaFiles();
  const rows = groupFilesByMonthRows(sample);

  assert.equal(rows.length, 6);
  assert.equal(rows[0].monthKey, '2026-12');
  assert.equal(rows[rows.length - 1].monthKey, '2026-07');
  assert.equal(rows[0].labelBn, 'ডিসেম্বর ২০২৬');

  const totalFromRows = rows.reduce((sum, r) => sum + r.nodes.length, 0);
  assert.equal(totalFromRows, sample.length);

  for (const row of rows) {
    const expectedBytes = row.nodes.reduce((sum, n) => sum + n.file.sizeBytes, 0);
    assert.equal(row.totalBytes, expectedBytes);
    // Within each month row, files are sorted newest day first
    for (let i = 1; i < row.nodes.length; i++) {
      assert.ok(row.nodes[i - 1].file.dateIso >= row.nodes[i].file.dateIso);
    }
  }
});

test('returns distinct sky moods across dawn, noon, dusk, and midnight', () => {
  assert.equal(getSkyMoodForHour(6).id, 'dawn');
  assert.equal(getSkyMoodForHour(13).id, 'noon');
  assert.equal(getSkyMoodForHour(18).id, 'dusk');
  assert.equal(getSkyMoodForHour(23).id, 'midnight');
  assert.equal(getSkyMoodForHour(2).id, 'midnight');
  assert.equal(getSkyMoodForHour(-1).id, 'midnight');
});

test('formats Bengali digits and month keys cleanly', () => {
  assert.equal(toBanglaDigits(2026), '২০২৬');
  assert.equal(formatMonthKeyBn('2026-08'), 'আগস্ট ২০২৬');
  assert.equal(buildSampleTodayFireflies().length, 6);
});

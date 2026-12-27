import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildActivityHeatmap,
  buildCategoryRadarData,
  buildCsvInventory,
  buildDemoPreviewData,
  buildJsonBackupPayload,
  buildTreemapLayout,
} from './vaultExport';

const NOW = new Date('2026-12-27T12:00:00.000Z');

test('buildActivityHeatmap builds 91 days and counts streaks accurately', () => {
  const demo = buildDemoPreviewData(NOW);
  const res = buildActivityHeatmap(demo.files, demo.activities, 91, NOW);
  assert.equal(res.days.length, 91);
  assert.ok(res.totalEvents > 0);
  assert.ok(res.activeDays > 10);
  assert.ok(res.longestStreak >= 3);
  assert.ok(res.days.every((d) => d.level >= 0 && d.level <= 4));
});

test('buildActivityHeatmap handles empty vault cleanly', () => {
  const res = buildActivityHeatmap([], [], 91, NOW);
  assert.equal(res.days.length, 91);
  assert.equal(res.totalEvents, 0);
  assert.equal(res.activeDays, 0);
  assert.equal(res.longestStreak, 0);
  assert.equal(res.currentStreak, 0);
});

test('buildTreemapLayout partitions space within 0..100 bounds', () => {
  const demo = buildDemoPreviewData(NOW);
  const rects = buildTreemapLayout(demo.files);
  assert.ok(rects.length >= 5);
  const totalArea = rects.reduce((sum, r) => sum + r.w * r.h, 0);
  assert.ok(Math.abs(totalArea - 10000) < 0.05, `Expected ~10000 area, got ${totalArea}`);
  for (const r of rects) {
    assert.ok(r.x >= -0.01 && r.y >= -0.01 && r.w > 0 && r.h > 0);
    assert.ok(r.x + r.w <= 100.05 && r.y + r.h <= 100.05);
  }
});

test('buildCategoryRadarData returns 6 normalized axes', () => {
  const demo = buildDemoPreviewData(NOW);
  const radar = buildCategoryRadarData(demo.stats);
  assert.equal(radar.length, 6);
  const maxSizeScore = Math.max(...radar.map((p) => p.sizeScore));
  assert.equal(maxSizeScore, 100);
});

test('buildCsvInventory escapes quotes, commas, and prefixes UTF-8 BOM', () => {
  const demo = buildDemoPreviewData(NOW);
  demo.files[0].name = 'ছবি, "বর্ষা".jpg';
  const csv = buildCsvInventory([demo.files[0]], demo.folders);
  assert.ok(csv.startsWith('\uFEFFName,Category,'));
  assert.ok(csv.includes('"ছবি, ""বর্ষা"".jpg"'));
});

test('buildJsonBackupPayload strips secrets and preserves metadata', () => {
  const demo = buildDemoPreviewData(NOW);
  const payload = buildJsonBackupPayload({
    files: demo.files,
    folders: demo.folders,
    notes: [],
    stats: demo.stats,
    exportedAt: NOW,
  });
  assert.equal(payload.version, 2);
  assert.equal(payload.files.length, demo.files.length);
  assert.equal('downloadUrl' in payload.files[0], false);
  assert.equal('storagePath' in payload.files[0], false);
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FileCategory, FileItem, StorageStats, UploadTask } from '../types/cloud';
import {
  buildFillingJhanpiLayers,
  buildSeasonRiverBuckets,
  computeFlyToTransform2D,
  computeStarBrightness,
  computeStarRadius,
  computeUploadShowerState,
  findConstellationMatches,
  summarizeSeasonCounts,
} from './phase6Helpers';

function makeFile(overrides: Partial<FileItem> = {}): FileItem {
  const dt = overrides.createdAt || new Date('2026-07-10T10:00:00Z');
  return {
    id: overrides.id || 'f1',
    ownerId: 'owner',
    name: overrides.name || 'photo.jpg',
    originalName: overrides.originalName || 'photo.jpg',
    storagePath: 'p/photo.jpg',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 1024 * 1024,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: dt,
    updatedAt: dt,
    ...overrides,
  };
}

function makeStats(files: FileItem[], quotaBytes = 10 * 1024 * 1024 * 1024): StorageStats {
  const cats: FileCategory[] = ['image', 'video', 'document', 'audio', 'archive', 'other'];
  const byCategory = Object.fromEntries(cats.map((c) => [c, { count: 0, bytes: 0 }])) as StorageStats['byCategory'];
  let usedBytes = 0;
  for (const f of files) {
    if (f.trashed) continue;
    usedBytes += f.size;
    byCategory[f.category].count += 1;
    byCategory[f.category].bytes += f.size;
  }
  return {
    totalFiles: files.filter((f) => !f.trashed).length,
    totalFolders: 0,
    trashedFiles: files.filter((f) => f.trashed).length,
    usedBytes,
    quotaBytes,
    availableBytes: Math.max(0, quotaBytes - usedBytes),
    usagePercent: Number(((usedBytes / quotaBytes) * 100).toFixed(2)),
    byCategory,
  };
}

function makeTask(id: string, status: UploadTask['status'], bytesTransferred: number, totalBytes: number): UploadTask {
  return {
    id,
    file: new File(['x'], `${id}.png`, { type: 'image/png' }),
    targetFolderId: '',
    resolvedName: `${id}.png`,
    progress: totalBytes > 0 ? Math.round((bytesTransferred / totalBytes) * 100) : 0,
    bytesTransferred,
    totalBytes,
    status,
    createdAt: Date.now(),
  };
}

describe('Phase 6 — ষড়ঋতু river helpers', () => {
  const files = [
    makeFile({ id: '1', name: 'monsoon-a.jpg', createdAt: new Date('2026-07-02T09:00:00Z'), capturedAt: new Date('2025-07-02T09:00:00Z') }),
    makeFile({ id: '2', name: 'monsoon-b.jpg', createdAt: new Date('2026-07-15T09:00:00Z') }),
    makeFile({ id: '3', name: 'winter.jpg', createdAt: new Date('2026-01-12T09:00:00Z') }),
    makeFile({ id: '4', name: 'trashed.jpg', trashed: true, createdAt: new Date('2026-01-12T09:00:00Z') }),
  ];

  it('uses capturedAt when available and separates buckets across year/month/day zoom', () => {
    const yearBuckets = buildSeasonRiverBuckets(files, 'year');
    assert.equal(yearBuckets.length, 3); // বর্ষা 2026, শীত 2026, বর্ষা 2025
    assert.equal(yearBuckets[0].season.id, 'barsha');

    const monthBuckets = buildSeasonRiverBuckets(files, 'month');
    assert.equal(monthBuckets.length, 3);

    const dayBuckets = buildSeasonRiverBuckets(files, 'day');
    assert.equal(dayBuckets.length, 3);

    const barshaOnly = buildSeasonRiverBuckets(files, 'month', 'barsha');
    assert.equal(barshaOnly.length, 2);
  });

  it('summarizes counts across all six Bengali seasons excluding trashed items', () => {
    const summary = summarizeSeasonCounts(files);
    assert.equal(summary.length, 6);
    const total = summary.reduce((s, r) => s + r.count, 0);
    assert.equal(total, 3);
  });
});

describe('Phase 6 — Sky Map helpers', () => {
  it('brightens recent files relative to older ones within 0.42..1.0', () => {
    const now = new Date('2026-12-30T00:00:00Z');
    const fresh = computeStarBrightness(new Date('2026-12-29T12:00:00Z'), now);
    const old = computeStarBrightness(new Date('2025-01-01T00:00:00Z'), now);
    assert.ok(fresh > old);
    assert.ok(fresh <= 1 && fresh > 0.9);
    assert.ok(old >= 0.42 && old < 0.5);
  });

  it('scales star radius logarithmically with clamped bounds', () => {
    const tiny = computeStarRadius(100);
    const huge = computeStarRadius(500 * 1024 * 1024);
    assert.ok(huge > tiny);
    assert.ok(tiny >= 5.5 && huge <= 15);
  });

  it('computes SVG fly-to pan/scale centering the target node in the viewport', () => {
    const tf = computeFlyToTransform2D(250, 180, 1000, 620, 1.6);
    assert.equal(tf.scale, 1.6);
    assert.equal(250 * tf.scale + tf.x, 500);
    assert.equal(180 * tf.scale + tf.y, 310);
  });

  it('returns matching folders before files and ignores root', () => {
    const matches = findConstellationMatches(
      [
        { id: 'root', label: 'আমার ঝাঁপি', type: 'root' as const },
        { id: 'f1', label: 'rain-photo.png', type: 'file' as const },
        { id: 'd1', label: 'Rain Memories', type: 'folder' as const },
      ],
      'rain'
    );
    assert.deepEqual(matches.map((m) => m.id), ['d1', 'f1']);
  });
});

describe('Phase 6 — Filling ঝাঁপি layer builder', () => {
  it('groups water layers by file type and attaches largest files and duplicates per layer', () => {
    const files = [
      makeFile({ id: 'i1', name: 'big.jpg', category: 'image', size: 4000, checksum: 'abc' }),
      makeFile({ id: 'i2', name: 'big-copy.jpg', category: 'image', size: 4000, checksum: 'abc' }),
      makeFile({ id: 'i3', name: 'small.jpg', category: 'image', size: 500 }),
      makeFile({ id: 'd1', name: 'notes.pdf', category: 'document', size: 2000 }),
    ];
    const data = buildFillingJhanpiLayers(files, makeStats(files));
    assert.equal(data.layers.length, 2);
    assert.ok(data.totalFillRatio >= 0.22);

    const imgLayer = data.layers.find((l) => l.category === 'image')!;
    assert.equal(imgLayer.largestFiles[0].size, 4000);
    assert.equal(imgLayer.duplicateGroups.length, 1);
    assert.equal(imgLayer.wastedBytes, 4000);

    const docLayer = data.layers.find((l) => l.category === 'document')!;
    assert.equal(docLayer.duplicateGroups.length, 0);
  });

  it('returns 0 fill ratio and empty layers when vault is empty', () => {
    const data = buildFillingJhanpiLayers([], makeStats([]));
    assert.equal(data.totalFillRatio, 0);
    assert.equal(data.layers.length, 0);
  });
});

describe('Phase 6 — Upload raindrop & shower state', () => {
  it('tracks individual raindrops below threshold and switches to shower mode at >= 6', () => {
    const smallBatch = [
      makeTask('a', 'uploading', 50, 100),
      makeTask('b', 'completed', 100, 100),
    ];
    const s1 = computeUploadShowerState(smallBatch);
    assert.equal(s1.isShowerMode, false);
    assert.equal(s1.overallProgress, 75);
    assert.equal(s1.visibleDropTasks.length, 1);

    const bigBatch = Array.from({ length: 7 }, (_, i) =>
      makeTask(`t${i}`, i < 2 ? 'completed' : 'uploading', i < 2 ? 100 : 40, 100)
    );
    const s2 = computeUploadShowerState(bigBatch);
    assert.equal(s2.isShowerMode, true);
    assert.equal(s2.activeCount, 5);
    assert.equal(s2.completedInBatch, 2);
    assert.equal(s2.overallProgress, Math.round((400 / 700) * 100));
  });
});

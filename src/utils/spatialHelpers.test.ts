import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryFileTreemap,
  buildGalaxyLayout3D,
  buildTopologyNodes3D,
  computeBandwidthSnapshot,
  computeStorageForecast,
  formatSpeedBn,
} from './spatialHelpers.ts';
import type { FileItem, Folder, StoragePool, UploadTask } from '../types/cloud.ts';

function makeFile(overrides: Partial<FileItem>): FileItem {
  const now = new Date();
  return {
    id: 'f1',
    ownerId: 'u1',
    name: 'photo.jpg',
    originalName: 'photo.jpg',
    storagePath: 'k1',
    downloadUrl: 'https://example.com/photo.jpg',
    folderId: '',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 1024 * 1024,
    starred: false,
    trashed: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeFolder(overrides: Partial<Folder>): Folder {
  const now = new Date();
  return {
    id: 'dir1',
    ownerId: 'u1',
    name: 'ছবি',
    color: 'teal',
    icon: 'image',
    parentId: '',
    starred: false,
    trashed: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('buildGalaxyLayout3D creates root, orbits folders and ignores trashed items', () => {
  const folders = [
    makeFolder({ id: 'd1', name: 'ভ্রমণ' }),
    makeFolder({ id: 'd2', name: 'মুছে ফেলা', trashed: true }),
    makeFolder({ id: 'd3', name: 'সাব', parentId: 'd1', starred: true }),
  ];
  const files = [
    makeFile({ id: 'f1', folderId: 'd1', size: 5 * 1024 * 1024 }),
    makeFile({ id: 'f2', folderId: 'd1', size: 200 * 1024, trashed: true }),
    makeFile({ id: 'f3', folderId: '', starred: true, category: 'document', size: 100 * 1024 }),
  ];

  const all = buildGalaxyLayout3D(files, folders, 'all');
  assert.equal(all.folderCount, 2);
  assert.equal(all.fileCount, 2);
  assert.equal(all.nodes[0].kind, 'root');
  assert.equal(all.edges.length, 4);

  const bigger = all.nodes.find((n) => n.id === 'f1')!;
  const smaller = all.nodes.find((n) => n.id === 'f3')!;
  assert.ok(bigger.radius > smaller.radius, 'larger file should render bigger planet');

  const starredOnly = buildGalaxyLayout3D(files, folders, 'starred');
  assert.equal(starredOnly.folderCount, 1);
  assert.equal(starredOnly.fileCount, 1);
});

test('buildTopologyNodes3D distributes primary B2 and secondary pools on orbital ring', () => {
  const pool: StoragePool = {
    id: 'p1',
    ownerId: 'u1',
    name: 'B2 #2',
    provider: 'backblaze_b2',
    quotaBytes: 10 * 1024 ** 3,
    envPrefix: 'B2_POOL_2',
    routingRule: 'backup',
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const nodes = buildTopologyNodes3D(
    10 * 1024 ** 3,
    2 * 1024 ** 3,
    'megh-bucket',
    [pool],
    [{ prefix: 'B2_POOL_2', provider: 'backblaze_b2', configured: true, bucketName: 'backup-bkt' }],
    () => '#4FD1B8'
  );
  assert.equal(nodes[0].id, 'primary-b2');
  assert.equal(nodes[0].status, 'live');
  assert.equal(nodes[1].status, 'ready');
  assert.ok(Number.isFinite(nodes[1].position.x) && Number.isFinite(nodes[1].position.z));
});

test('buildCategoryFileTreemap partitions within 0..100 bounds summing to ~100%', () => {
  const files = [
    makeFile({ id: 'a', size: 6000, category: 'video' }),
    makeFile({ id: 'b', size: 3000, category: 'video' }),
    makeFile({ id: 'c', size: 1000, category: 'video' }),
    makeFile({ id: 'd', size: 5000, category: 'image' }),
  ];
  const rects = buildCategoryFileTreemap(files, 'video', '#E58A9E');
  assert.equal(rects.length, 3);
  const sumPct = rects.reduce((s, r) => s + r.sharePct, 0);
  assert.ok(Math.abs(sumPct - 100) < 0.01);
  for (const r of rects) {
    assert.ok(r.x >= -0.01 && r.y >= -0.01);
    assert.ok(r.x + r.w <= 100.01 && r.y + r.h <= 100.01);
  }
});

test('computeBandwidthSnapshot and formatSpeedBn calculate real speed and ETA', () => {
  const tasks: UploadTask[] = [
    {
      id: 't1',
      file: new File(['demo'], 'vid.mp4', { type: 'video/mp4' }),
      targetFolderId: '',
      resolvedName: 'vid.mp4',
      totalBytes: 10 * 1024 * 1024,
      bytesTransferred: 5 * 1024 * 1024,
      progress: 50,
      status: 'uploading',
      createdAt: Date.now(),
    },
  ];
  const snap = computeBandwidthSnapshot(
    tasks,
    { bytes: 3 * 1024 * 1024, ts: 1000 },
    2000
  );
  assert.equal(snap.activeCount, 1);
  assert.equal(Math.round(snap.progressPct), 50);
  assert.equal(snap.bytesPerSec, 2 * 1024 * 1024);
  assert.equal(snap.etaSeconds, 3);
  assert.equal(formatSpeedBn(2 * 1024 * 1024), '২.০ এমবি/সে');
  assert.equal(formatSpeedBn(512 * 1024), '৫১২ কেবি/সে');
});

test('computeStorageForecast builds 7 points (4 actual + 3 projected)', () => {
  const now = Date.now();
  const files = [
    makeFile({ id: 'w1', size: 10 * 1024 * 1024, createdAt: new Date(now - 2 * 86400_000) }),
    makeFile({ id: 'w2', size: 20 * 1024 * 1024, createdAt: new Date(now - 10 * 86400_000) }),
  ];
  const forecast = computeStorageForecast(files, 30 * 1024 * 1024, 100 * 1024 * 1024);
  assert.equal(forecast.points.length, 7);
  assert.equal(forecast.points[3].actualMb, 30);
  assert.equal(forecast.points[4].actualMb, null);
  assert.ok(forecast.points[6].projectedMb > 30);
  assert.ok(forecast.daysToFull !== null && forecast.daysToFull > 0);
});

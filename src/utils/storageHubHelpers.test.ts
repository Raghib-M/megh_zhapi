import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileItem, Folder, StorageStats } from '../types/cloud';
import {
  buildEnvSnippet,
  computeCombinedCapacity,
  computeExtensionBreakdown,
  computeFreeComboGb,
  computeSizeBuckets,
  computeUploadTimeline,
  computeVaultHealthScore,
  findDuplicateGroups,
  findEmptyFolders,
  isSafeExternalUrl,
} from './storageHubHelpers';

function makeFile(partial: Partial<FileItem> & { id: string; name: string; size: number }): FileItem {
  const now = new Date('2026-12-27T08:00:00Z');
  return {
    ownerId: 'owner',
    originalName: partial.name,
    storagePath: `files/${partial.id}/${partial.name}`,
    mimeType: 'application/octet-stream',
    extension: partial.extension ?? 'txt',
    category: partial.category ?? 'document',
    folderId: partial.folderId ?? '',
    starred: partial.starred ?? false,
    trashed: partial.trashed ?? false,
    tags: partial.tags ?? [],
    checksum: partial.checksum,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
    ...partial,
  };
}

const BASE_STATS: StorageStats = {
  totalFiles: 3,
  totalFolders: 1,
  trashedFiles: 0,
  usedBytes: 5 * 1024 * 1024,
  quotaBytes: 10 * 1024 * 1024 * 1024,
  availableBytes: 10 * 1024 * 1024 * 1024 - 5 * 1024 * 1024,
  usagePercent: 0.05,
  byCategory: {
    image: { count: 1, bytes: 1024 },
    video: { count: 0, bytes: 0 },
    document: { count: 2, bytes: 5 * 1024 * 1024 },
    audio: { count: 0, bytes: 0 },
    archive: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
  },
};

test('isSafeExternalUrl allows only http and https links', () => {
  assert.equal(isSafeExternalUrl('https://drive.google.com/drive/folders/abc'), true);
  assert.equal(isSafeExternalUrl('http://minio.local:9000'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);
  assert.equal(isSafeExternalUrl('not-a-url'), false);
});

test('buildEnvSnippet sanitizes prefix and includes no hardcoded secrets', () => {
  const snippet = buildEnvSnippet('b2-pool 2!', 'backblaze_b2');
  assert.match(snippet, /B2_POOL_2__KEY_ID=<your-key-id>/);
  assert.match(snippet, /B2_POOL_2__APPLICATION_KEY=<your-secret-key>/);
  assert.match(snippet, /s3\.us-west-004\.backblazeb2\.com/);
});

test('computeCombinedCapacity separates primary, configured env pools, and planned pools', () => {
  const now = new Date();
  const summary = computeCombinedCapacity(
    10e9,
    [
      {
        id: 'p1',
        ownerId: 'owner',
        name: 'B2 #2',
        provider: 'backblaze_b2',
        quotaBytes: 10e9,
        envPrefix: 'B2_POOL_2',
        routingRule: 'video',
        enabled: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p2',
        ownerId: 'owner',
        name: 'Google Drive',
        provider: 'google_drive',
        quotaBytes: 15e9,
        routingRule: 'backup',
        enabled: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p3',
        ownerId: 'owner',
        name: 'Disabled MEGA',
        provider: 'mega',
        quotaBytes: 20e9,
        routingRule: 'all',
        enabled: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [{ prefix: 'B2_POOL_2', provider: 'backblaze_b2', configured: true }]
  );
  assert.equal(summary.extraConfiguredBytes, 10e9);
  assert.equal(summary.plannedExternalBytes, 15e9);
  assert.equal(summary.totalCombinedBytes, 35e9);
  assert.equal(summary.activePoolCount, 2);
});

test('computeSizeBuckets, timeline, duplicates, empty folders, health score, and extensions work', () => {
  const now = new Date('2026-12-27T08:00:00Z');
  const files = [
    makeFile({ id: '1', name: 'poem.md', size: 1024, extension: 'md', folderId: 'f1', tags: ['কবিতা'], checksum: 'abc', createdAt: now }),
    makeFile({ id: '2', name: 'poem-copy.md', size: 1024, extension: 'md', folderId: 'f1', checksum: 'abc', createdAt: now }),
    makeFile({ id: '3', name: 'video.mp4', size: 60 * 1024 * 1024, extension: 'mp4', category: 'video', createdAt: new Date('2026-12-20T08:00:00Z') }),
    makeFile({ id: '4', name: 'trashed.zip', size: 999999, trashed: true }),
  ];
  const folders: Folder[] = [
    { id: 'f1', ownerId: 'owner', name: 'নোট', color: 'indigo', icon: 'book', parentId: '', starred: false, trashed: false, createdAt: now, updatedAt: now },
    { id: 'f2', ownerId: 'owner', name: 'খালি', color: 'teal', icon: 'folder', parentId: '', starred: false, trashed: false, createdAt: now, updatedAt: now },
  ];

  const buckets = computeSizeBuckets(files);
  assert.equal(buckets[0].count, 2);
  assert.equal(buckets[4].count, 1);

  const timeline = computeUploadTimeline(files, 14, now);
  assert.equal(timeline.length, 14);
  assert.equal(timeline[timeline.length - 1].count, 2);

  const dups = findDuplicateGroups(files);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].wastedBytes, 1024);

  const emptyFolders = findEmptyFolders(folders, files);
  assert.deepEqual(emptyFolders.map((f) => f.id), ['f2']);

  const health = computeVaultHealthScore(files, folders, BASE_STATS);
  assert.ok(health.score >= 15 && health.score <= 100);
  assert.equal(health.duplicateCount, 1);
  assert.equal(health.emptyFolderCount, 1);

  const exts = computeExtensionBreakdown(files);
  assert.equal(exts[0].extension, 'MP4');
});

test('computeFreeComboGb accurately totals stackable free cloud accounts', () => {
  assert.equal(
    computeFreeComboGb({
      b2Accounts: 3,
      googleDriveAccounts: 2,
      megaAccounts: 1,
      r2Accounts: 0,
      protonAccounts: 1,
      mediafireAccounts: 1,
    }),
    95
  );
});

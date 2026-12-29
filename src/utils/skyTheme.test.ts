import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BENGALI_SEASONS,
  getBengaliSeason,
  getJhanpiFillLevels,
  getSkyPhase,
  pickOnThisDayMemory,
} from './skyTheme';
import type { FileItem, StorageStats } from '../types/cloud';

function makeFile(overrides: Partial<FileItem>): FileItem {
  const now = new Date('2026-12-29T10:00:00.000Z');
  return {
    id: overrides.id || 'f1',
    ownerId: 'owner',
    name: overrides.name || 'file.jpg',
    originalName: overrides.name || 'file.jpg',
    storagePath: 'files/f1/file.jpg',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 1000,
    folderId: '',
    starred: false,
    trashed: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('skyTheme helpers', () => {
  it('maps hours into six calm time-of-day sky phases', () => {
    assert.equal(getSkyPhase(5).id, 'dawn');
    assert.equal(getSkyPhase(9).id, 'morning');
    assert.equal(getSkyPhase(13).id, 'midday');
    assert.equal(getSkyPhase(17).id, 'afternoon');
    assert.equal(getSkyPhase(19).id, 'dusk');
    assert.equal(getSkyPhase(23).id, 'night');
    assert.equal(getSkyPhase(2).id, 'night');
  });

  it('maps dates accurately to the six Bengali seasons (ষড়ঋতু)', () => {
    assert.equal(BENGALI_SEASONS.length, 6);
    assert.equal(getBengaliSeason(new Date('2026-05-01')).id, 'grishma');
    assert.equal(getBengaliSeason(new Date('2026-07-15')).id, 'barsha');
    assert.equal(getBengaliSeason(new Date('2026-09-20')).id, 'sharat');
    assert.equal(getBengaliSeason(new Date('2026-11-10')).id, 'hemanta');
    assert.equal(getBengaliSeason(new Date('2026-01-05')).id, 'sheet');
    assert.equal(getBengaliSeason(new Date('2026-03-10')).id, 'basanta');
  });

  it('returns null on empty vault and picks anniversary memory first', () => {
    const today = new Date('2026-12-29T12:00:00.000Z');
    assert.equal(pickOnThisDayMemory([], today), null);
    assert.equal(pickOnThisDayMemory([makeFile({ trashed: true })], today), null);

    const ann = makeFile({
      id: 'ann',
      createdAt: new Date('2024-12-29T08:00:00.000Z'),
      name: 'পুরোনো.jpg',
    });
    const starred = makeFile({
      id: 'star',
      starred: true,
      createdAt: new Date('2026-12-01T08:00:00.000Z'),
    });
    const picked = pickOnThisDayMemory([starred, ann], today);
    assert.equal(picked?.kind, 'anniversary');
    assert.equal(picked?.file.id, 'ann');
    assert.ok(picked?.labelBn.includes('২ বছর আগে'));
  });

  it('computes proportional jhanpi water layers', () => {
    const emptyStats: StorageStats = {
      totalFiles: 0,
      totalFolders: 0,
      trashedFiles: 0,
      usedBytes: 0,
      quotaBytes: 1000,
      availableBytes: 1000,
      usagePercent: 0,
      byCategory: {
        image: { count: 0, bytes: 0 },
        video: { count: 0, bytes: 0 },
        document: { count: 0, bytes: 0 },
        audio: { count: 0, bytes: 0 },
        archive: { count: 0, bytes: 0 },
        other: { count: 0, bytes: 0 },
      },
    };
    assert.equal(getJhanpiFillLevels(emptyStats).totalRatio, 0);

    const stats: StorageStats = {
      ...emptyStats,
      usedBytes: 500,
      byCategory: {
        ...emptyStats.byCategory,
        image: { count: 2, bytes: 250 },
        video: { count: 1, bytes: 150 },
        document: { count: 1, bytes: 100 },
      },
    };
    const layers = getJhanpiFillLevels(stats);
    assert.equal(layers.totalRatio, 0.5);
    assert.equal(layers.imageRatio, 0.5);
    assert.equal(layers.mediaRatio, 0.3);
    assert.equal(layers.otherRatio, 0.2);
  });
});

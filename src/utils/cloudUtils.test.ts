import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFile,
  computeStorageStats,
  getFileExtension,
  isActiveContentFile,
  resolveDuplicateName,
  validateUploadFile,
} from './fileHelpers';
import { formatBytesBn } from './formatBn';
import { filterFilesBySmartCriteria, parseSmartQuery } from './smartSearch';
import type { FileItem, Folder } from '../types/cloud';

const now = new Date('2026-12-26T12:00:00Z');

const sampleFolders: Folder[] = [
  {
    id: 'f_notes',
    ownerId: 'u1',
    name: 'পদার্থবিজ্ঞান নোটস',
    color: 'indigo',
    icon: 'book',
    parentId: '',
    starred: false,
    trashed: false,
    createdAt: now,
    updatedAt: now,
  },
];

const sampleFiles: FileItem[] = [
  {
    id: 'file_1',
    ownerId: 'u1',
    name: 'quantum-lecture.pdf',
    originalName: 'quantum-lecture.pdf',
    storagePath: 'users/u1/files/file_1/quantum-lecture.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    category: 'document',
    size: 2 * 1024 * 1024,
    folderId: 'f_notes',
    starred: false,
    trashed: false,
    tags: ['পদার্থবিজ্ঞান'],
    createdAt: new Date('2026-12-24T12:00:00Z'),
    updatedAt: now,
  },
  {
    id: 'file_2',
    ownerId: 'u1',
    name: 'monsoon-river.mp4',
    originalName: 'monsoon-river.mp4',
    storagePath: 'users/u1/files/file_2/monsoon-river.mp4',
    mimeType: 'video/mp4',
    extension: 'mp4',
    category: 'video',
    size: 42 * 1024 * 1024,
    folderId: '',
    starred: true,
    trashed: false,
    tags: ['ভ্রমণ'],
    createdAt: new Date('2026-11-15T12:00:00Z'),
    updatedAt: now,
  },
  {
    id: 'file_3',
    ownerId: 'u1',
    name: 'sundarbans.jpg',
    originalName: 'sundarbans.jpg',
    storagePath: 'users/u1/files/file_3/sundarbans.jpg',
    mimeType: 'image/jpeg',
    extension: 'jpg',
    category: 'image',
    size: 3 * 1024 * 1024,
    folderId: '',
    starred: true,
    trashed: false,
    tags: ['ভ্রমণ'],
    createdAt: new Date('2026-12-25T12:00:00Z'),
    updatedAt: now,
  },
  {
    id: 'file_4',
    ownerId: 'u1',
    name: 'old-draft.txt',
    originalName: 'old-draft.txt',
    storagePath: 'users/u1/files/file_4/old-draft.txt',
    mimeType: 'text/plain',
    extension: 'txt',
    category: 'document',
    size: 1024,
    folderId: '',
    starred: false,
    trashed: true,
    tags: [],
    createdAt: new Date('2026-12-20T12:00:00Z'),
    updatedAt: now,
  },
];

test('file extension and classification work accurately', () => {
  assert.equal(getFileExtension('Report.2026.PDF'), 'pdf');
  assert.equal(getFileExtension('README'), '');
  assert.equal(classifyFile('image/webp', 'webp'), 'image');
  assert.equal(classifyFile('application/pdf', 'pdf'), 'document');
  assert.equal(classifyFile('audio/mpeg', 'mp3'), 'audio');
  assert.equal(classifyFile('application/zip', 'zip'), 'archive');
});

test('active content safety guard flags SVG and HTML files', () => {
  assert.equal(isActiveContentFile('svg', 'image/svg+xml'), true);
  assert.equal(isActiveContentFile('html', 'text/html'), true);
  assert.equal(isActiveContentFile('pdf', 'application/pdf'), false);
  assert.equal(isActiveContentFile('jpg', 'image/jpeg'), false);
});

test('duplicate filename resolution appends incrementing counter', () => {
  const existing = ['notes.pdf', 'notes (1).pdf', 'photo.JPG'];
  assert.equal(resolveDuplicateName('notes.pdf', existing), 'notes (2).pdf');
  assert.equal(resolveDuplicateName('photo.jpg', existing), 'photo (1).jpg');
  assert.equal(resolveDuplicateName('fresh.txt', existing), 'fresh.txt');
});

test('upload validation rejects empty files and allows large multipart files', () => {
  assert.equal(validateUploadFile({ name: 'ok.pdf', size: 1024 }).valid, true);
  assert.equal(validateUploadFile({ name: 'empty.txt', size: 0 }).valid, false);
  assert.equal(validateUploadFile({ name: 'huge.mp4', size: 600 * 1024 * 1024 }).valid, true);
});

test('storage statistics compute real active/trashed counts and totals', () => {
  const stats = computeStorageStats(sampleFiles, sampleFolders, 1024 * 1024 * 1024);
  assert.equal(stats.totalFiles, 3);
  assert.equal(stats.trashedFiles, 1);
  assert.equal(stats.totalFolders, 1);
  assert.equal(stats.byCategory.video.count, 1);
  assert.equal(stats.byCategory.document.count, 1);
  assert.equal(stats.usedBytes, 47 * 1024 * 1024 + 1024);
});

test('smart Bengali queries filter files properly', () => {
  const pdfQuery = parseSmartQuery('সব PDF দেখাও', now);
  const pdfMatches = filterFilesBySmartCriteria(sampleFiles, sampleFolders, pdfQuery);
  assert.deepEqual(pdfMatches.map((f) => f.id), ['file_1']);

  const bigVideoQuery = parseSmartQuery('বড় ভিডিওগুলো খুঁজে দাও', now);
  const videoMatches = filterFilesBySmartCriteria(sampleFiles, sampleFolders, bigVideoQuery);
  assert.deepEqual(videoMatches.map((f) => f.id), ['file_2']);

  const favImageQuery = parseSmartQuery('আমার প্রিয় ছবিগুলো', now);
  const favImageMatches = filterFilesBySmartCriteria(sampleFiles, sampleFolders, favImageQuery);
  assert.deepEqual(favImageMatches.map((f) => f.id), ['file_3']);

  const recentQuery = parseSmartQuery('গত সপ্তাহে যোগ করা ফাইল', now);
  const recentMatches = filterFilesBySmartCriteria(sampleFiles, sampleFolders, recentQuery);
  assert.deepEqual(recentMatches.map((f) => f.id).sort(), ['file_1', 'file_3']);
});

test('Bengali byte formatter outputs bn-BD digits and units', () => {
  assert.equal(formatBytesBn(0), '০ বাইট');
  assert.match(formatBytesBn(2 * 1024 * 1024), /এমবি/);
});

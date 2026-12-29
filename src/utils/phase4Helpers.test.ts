import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractExifCaptureDate } from './exifReader';
import {
  formatTrashRemainingBn,
  getTrashCutoffIso,
  getTrashRemainingDays,
  isTrashExpired,
} from './trashHelpers';
import { isValidHexColor, isValidThumbnailDataUrl } from './thumbnailGenerator';

function buildMinimalJpegWithExif(dateStr: string, littleEndian: boolean): ArrayBuffer {
  const ascii = `${dateStr}\0`;
  // TIFF header (8) + IFD0 (2 + 12 + 4 = 18) + Exif SubIFD (2 + 12 + 4 = 18) + date string (20)
  const exifIfdOffset = 8 + 18;
  const dateOffset = exifIfdOffset + 18;
  const tiffLen = dateOffset + ascii.length;
  const app1PayloadLen = 6 + tiffLen; // "Exif\0\0" + TIFF
  const segLen = 2 + app1PayloadLen;
  const buf = new ArrayBuffer(2 + 2 + segLen);
  const view = new DataView(buf);

  // SOI + APP1
  view.setUint16(0, 0xffd8, false);
  view.setUint16(2, 0xffe1, false);
  view.setUint16(4, segLen, false);
  // "Exif\0\0"
  [0x45, 0x78, 0x69, 0x66, 0x00, 0x00].forEach((b, i) => view.setUint8(6 + i, b));

  const t = 12; // tiffStart
  view.setUint16(t, littleEndian ? 0x4949 : 0x4d4d, false);
  view.setUint16(t + 2, 0x002a, littleEndian);
  view.setUint32(t + 4, 8, littleEndian);

  // IFD0: 1 entry -> Exif SubIFD pointer 0x8769
  view.setUint16(t + 8, 1, littleEndian);
  view.setUint16(t + 10, 0x8769, littleEndian);
  view.setUint16(t + 12, 4, littleEndian); // LONG
  view.setUint32(t + 14, 1, littleEndian);
  view.setUint32(t + 18, exifIfdOffset, littleEndian);
  view.setUint32(t + 22, 0, littleEndian);

  // Exif SubIFD: 1 entry -> DateTimeOriginal 0x9003
  const e = t + exifIfdOffset;
  view.setUint16(e, 1, littleEndian);
  view.setUint16(e + 2, 0x9003, littleEndian);
  view.setUint16(e + 4, 2, littleEndian); // ASCII
  view.setUint32(e + 6, ascii.length, littleEndian);
  view.setUint32(e + 10, dateOffset, littleEndian);
  view.setUint32(e + 14, 0, littleEndian);

  for (let i = 0; i < ascii.length; i += 1) {
    view.setUint8(t + dateOffset + i, ascii.charCodeAt(i));
  }
  return buf;
}

describe('Phase 4 helpers', () => {
  it('extracts EXIF DateTimeOriginal for both little-endian and big-endian JPEGs', () => {
    const le = extractExifCaptureDate(buildMinimalJpegWithExif('2024:08:15 14:22:09', true));
    assert.ok(le);
    assert.equal(le.getFullYear(), 2024);
    assert.equal(le.getMonth(), 7); // Aug
    assert.equal(le.getDate(), 15);

    const be = extractExifCaptureDate(buildMinimalJpegWithExif('2023:12:01 07:05:00', false));
    assert.ok(be);
    assert.equal(be.getFullYear(), 2023);
    assert.equal(be.getMonth(), 11); // Dec
    assert.equal(be.getDate(), 1);
  });

  it('returns null for non-JPEG buffers', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).buffer;
    assert.equal(extractExifCaptureDate(png), null);
  });

  it('handles 30-day trash auto-empty expiration and Bengali remaining labels', () => {
    const now = new Date('2026-12-29T12:00:00Z');
    const recent = new Date('2026-12-28T12:00:00Z');
    const old = new Date('2026-11-28T12:00:00Z');

    assert.equal(isTrashExpired(recent, now), false);
    assert.equal(isTrashExpired(old, now), true);
    assert.equal(getTrashRemainingDays(recent, now), 29);
    assert.equal(formatTrashRemainingBn(recent, now), '২৯ দিন বাকি');
    assert.equal(formatTrashRemainingBn(old, now), 'আজ মুছে যাবে');
    assert.ok(getTrashCutoffIso(now) < recent.toISOString());
  });

  it('validates compact thumbnail data URLs and dominant hex colors safely', () => {
    assert.equal(isValidThumbnailDataUrl('data:image/webp;base64,UklGRh4='), true);
    assert.equal(isValidThumbnailDataUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
    assert.equal(isValidThumbnailDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isValidThumbnailDataUrl('javascript:alert(1)'), false);
    assert.equal(isValidHexColor('#62D6C5'), true);
    assert.equal(isValidHexColor('#123'), false);
    assert.equal(isValidHexColor('red'), false);
  });
});

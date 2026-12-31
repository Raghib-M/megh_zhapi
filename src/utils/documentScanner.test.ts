import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSimpleMultiPagePdf, detectDocumentBounds } from './documentScanner';

test('detectDocumentBounds identifies a bright paper rectangle over a dark surface', () => {
  const width = 40;
  const height = 40;
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isPaper = x >= 8 && x < 32 && y >= 6 && y < 34;
      const v = isPaper ? 245 : 28;
      rgba[idx] = v;
      rgba[idx + 1] = v;
      rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }
  }

  const bounds = detectDocumentBounds(rgba, width, height);
  assert.ok(bounds.leftPct >= 15 && bounds.leftPct <= 24);
  assert.ok(bounds.rightPct >= 78 && bounds.rightPct <= 86);
  assert.ok(bounds.topPct >= 10 && bounds.topPct <= 18);
  assert.ok(bounds.bottomPct >= 82 && bounds.bottomPct <= 90);
  assert.ok(bounds.confidence >= 0.8);
});

test('detectDocumentBounds falls back gracefully on uniform or tiny frames', () => {
  const tiny = detectDocumentBounds(new Uint8ClampedArray(16), 2, 2);
  assert.equal(tiny.leftPct, 4);
  assert.equal(tiny.rightPct, 96);
  assert.ok(tiny.confidence < 0.5);
});

test('buildSimpleMultiPagePdf generates a valid multi-page PDF 1.4 structure with xref and EOF', () => {
  // Minimal fake JPEG header/footer bytes sufficient to test PDF container generation
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const pdfBytes = buildSimpleMultiPagePdf([
    { jpegBytes: fakeJpeg, widthPx: 1200, heightPx: 1600 },
    { jpegBytes: fakeJpeg, widthPx: 1200, heightPx: 1600 },
  ]);

  const text = new TextDecoder().decode(pdfBytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('/Type /Pages /Kids [3 0 R 6 0 R] /Count 2'));
  assert.ok(text.includes('/Subtype /Image'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.includes('xref\n0 9\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.throws(() => buildSimpleMultiPagePdf([]));
});

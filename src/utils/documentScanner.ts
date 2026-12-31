export interface DocumentBounds {
  topPct: number;
  rightPct: number;
  bottomPct: number;
  leftPct: number;
  confidence: number; // 0..1
}

export interface PdfJpegPage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/**
 * Detects a bright document rectangle over a darker surface from RGBA pixel data.
 * Pure function so it can be unit-tested in Node without canvas/DOM.
 */
export function detectDocumentBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): DocumentBounds {
  if (width < 4 || height < 4 || rgba.length < width * height * 4) {
    return { topPct: 4, rightPct: 96, bottomPct: 96, leftPct: 4, confidence: 0.2 };
  }

  let totalLuma = 0;
  const pixelCount = width * height;
  for (let i = 0; i < pixelCount * 4; i += 4) {
    totalLuma += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }
  const avgLuma = totalLuma / pixelCount;
  const threshold = Math.min(220, Math.max(110, avgLuma * 1.12));

  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let brightCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      if (luma >= threshold) {
        brightCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const coverage = brightCount / pixelCount;
  if (maxX <= minX || maxY <= minY || coverage < 0.08 || coverage > 0.96) {
    return { topPct: 4, rightPct: 96, bottomPct: 96, leftPct: 4, confidence: 0.35 };
  }

  const padX = Math.max(1, Math.round((maxX - minX) * 0.02));
  const padY = Math.max(1, Math.round((maxY - minY) * 0.02));

  const leftPct = Math.max(0, Math.round(((minX - padX) / width) * 100));
  const rightPct = Math.min(100, Math.round(((maxX + padX + 1) / width) * 100));
  const topPct = Math.max(0, Math.round(((minY - padY) / height) * 100));
  const bottomPct = Math.min(100, Math.round(((maxY + padY + 1) / height) * 100));

  const areaFrac = ((rightPct - leftPct) * (bottomPct - topPct)) / 10000;
  const confidence = areaFrac >= 0.15 && areaFrac <= 0.92 ? 0.86 : 0.58;

  return { topPct, rightPct, bottomPct, leftPct, confidence };
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const textEnc = new TextEncoder();

/**
 * Pure browser/Node PDF 1.4 multi-page builder embedding JPEG images directly via DCTDecode.
 * Zero external libraries — runs instantaneously inside Cloudflare limits and offline!
 */
export function buildSimpleMultiPagePdf(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('At least one page is required to build a PDF.');
  }

  // Object allocation:
  // 1: Catalog
  // 2: Pages
  // For each page i (0-based):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 unused (free obj 0)
  let byteOffset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteOffset += bytes.length;
  };
  const pushStr = (str: string) => pushBytes(textEnc.encode(str));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageObjectIds: number[] = pages.map((_, i) => 3 + i * 3);

  // Obj 1: Catalog
  offsets.push(byteOffset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages tree
  offsets.push(byteOffset);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );

  // Per-page objects
  pages.forEach((page, i) => {
    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imageObjId = 5 + i * 3;
    const imgName = `Im${i + 1}`;

    // Normalize page size to A4 width (595 pt) preserving aspect ratio
    const safeW = Math.max(1, Math.round(page.widthPx));
    const safeH = Math.max(1, Math.round(page.heightPx));
    const ptW = 595;
    const ptH = Math.max(200, Math.round((safeH / safeW) * ptW));

    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/${imgName} Do\nQ\n`;
    const contentBytes = textEnc.encode(contentStream);

    // Page object
    offsets.push(byteOffset);
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /${imgName} ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // Content stream
    offsets.push(byteOffset);
    pushStr(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('\nendstream\nendobj\n');

    // JPEG XObject stream
    offsets.push(byteOffset);
    pushStr(
      `${imageObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${safeW} /Height ${safeH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  // Cross-reference table
  const xrefStart = byteOffset;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjects; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  return concatChunks(chunks);
}

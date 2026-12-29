/**
 * Zero-dependency binary JPEG EXIF capture date reader.
 * Extracts DateTimeOriginal (0x9003), DateTimeDigitized (0x9004), or DateTime (0x0132).
 * Handles both Intel little-endian (II) and Motorola big-endian (MM) TIFF byte orders.
 */

const EXIF_DATE_RE = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

function parseExifDateString(raw: string): Date | null {
  const m = raw.trim().match(EXIF_DATE_RE);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const min = Number(m[5]);
  const sec = Number(m[6]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day, hour, min, sec);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function readAscii(view: DataView, offset: number, count: number): string {
  const end = Math.min(view.byteLength, offset + count);
  let out = '';
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean
): Map<number, { type: number; count: number; valueOffset: number }> {
  const entries = new Map<number, { type: number; count: number; valueOffset: number }>();
  const pos = tiffStart + ifdOffset;
  if (pos + 2 > view.byteLength) return entries;
  const count = view.getUint16(pos, littleEndian);
  for (let i = 0; i < count; i += 1) {
    const entryPos = pos + 2 + i * 12;
    if (entryPos + 12 > view.byteLength) break;
    const tag = view.getUint16(entryPos, littleEndian);
    const type = view.getUint16(entryPos + 2, littleEndian);
    const numValues = view.getUint32(entryPos + 4, littleEndian);
    const valueOffset =
      type === 2 && numValues > 4
        ? tiffStart + view.getUint32(entryPos + 8, littleEndian)
        : type === 4
          ? view.getUint32(entryPos + 8, littleEndian)
          : entryPos + 8;
    entries.set(tag, { type, count: numValues, valueOffset });
  }
  return entries;
}

export function extractExifCaptureDate(buffer: ArrayBuffer): Date | null {
  if (buffer.byteLength < 12) return null;
  const view = new DataView(buffer);

  // Must start with JPEG SOI marker 0xFFD8
  if (view.getUint16(0, false) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    if ((marker & 0xff00) !== 0xff00) break;
    if (marker === 0xffda || marker === 0xffd9) break; // SOS or EOI

    const segmentLen = view.getUint16(offset + 2, false);
    if (segmentLen < 2) break;

    // APP1 marker containing "Exif\0\0"
    if (marker === 0xffe1 && offset + 10 <= view.byteLength) {
      const header = readAscii(view, offset + 4, 6);
      if (header === 'Exif') {
        const tiffStart = offset + 10;
        if (tiffStart + 8 > view.byteLength) return null;

        const endianTag = view.getUint16(tiffStart, false);
        const littleEndian = endianTag === 0x4949;
        if (!littleEndian && endianTag !== 0x4d4d) return null;
        if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return null;

        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifd0 = readIfdEntries(view, tiffStart, firstIfdOffset, littleEndian);

        // Prefer Exif SubIFD (0x8769) -> DateTimeOriginal (0x9003) / DateTimeDigitized (0x9004)
        const exifPtr = ifd0.get(0x8769);
        if (exifPtr && exifPtr.type === 4) {
          const exifIfd = readIfdEntries(view, tiffStart, exifPtr.valueOffset, littleEndian);
          for (const tag of [0x9003, 0x9004]) {
            const entry = exifIfd.get(tag);
            if (entry && entry.type === 2 && entry.count >= 19) {
              const dt = parseExifDateString(readAscii(view, entry.valueOffset, entry.count));
              if (dt) return dt;
            }
          }
        }

        // Fallback to IFD0 DateTime (0x0132)
        const dtEntry = ifd0.get(0x0132);
        if (dtEntry && dtEntry.type === 2 && dtEntry.count >= 19) {
          const dt = parseExifDateString(readAscii(view, dtEntry.valueOffset, dtEntry.count));
          if (dt) return dt;
        }
        return null;
      }
    }

    offset += 2 + segmentLen;
  }

  return null;
}

export async function readCaptureDateFromBlob(blob: Blob): Promise<Date | null> {
  const mime = (blob.type || '').toLowerCase();
  if (mime && !mime.includes('jpeg') && !mime.includes('jpg')) return null;
  try {
    // Only need the first 128 KB where JPEG APP1/EXIF resides
    const slice = blob.slice(0, 128 * 1024);
    const buffer = await slice.arrayBuffer();
    return extractExifCaptureDate(buffer);
  } catch {
    return null;
  }
}

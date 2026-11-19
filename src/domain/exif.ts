interface TiffContext {
  readonly view: DataView;
  readonly bytes: Uint8Array;
  readonly tiffStart: number;
  readonly littleEndian: boolean;
}

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00] as const;

function hasExifSignature(bytes: Uint8Array, offset: number): boolean {
  if (offset + EXIF_HEADER.length > bytes.length) return false;
  return EXIF_HEADER.every((expected, i) => bytes[offset + i] === expected);
}

function isJpegSoi(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function findTiffStartInJpeg(bytes: Uint8Array, view: DataView): number | null {
  if (!isJpegSoi(bytes)) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    const segLen = view.getUint16(offset + 2, false);
    if (marker === 0xda || marker === 0xd9 || segLen < 2 || offset + 2 + segLen > bytes.length) {
      return null;
    }
    if (marker === 0xe1 && hasExifSignature(bytes, offset + 4)) return offset + 10;
    offset += 2 + segLen;
  }
  return null;
}

function readAsciiValue(ctx: TiffContext, entryOffset: number): string | null {
  const count = ctx.view.getUint32(entryOffset + 4, ctx.littleEndian);
  if (count === 0 || count > 64) return null;
  const start =
    count <= 4
      ? entryOffset + 8
      : ctx.tiffStart + ctx.view.getUint32(entryOffset + 8, ctx.littleEndian);
  if (start < ctx.tiffStart || start + count > ctx.bytes.length) return null;
  let text = "";
  for (let i = 0; i < count; i += 1) {
    const byte = ctx.bytes[start + i];
    if (byte === undefined || byte === 0) break;
    text += String.fromCharCode(byte);
  }
  return text.trim();
}

function findIfdTagOffset(
  ctx: TiffContext,
  ifdRelOffset: number,
  targetTag: number,
): number | null {
  const ifdStart = ctx.tiffStart + ifdRelOffset;
  if (ifdStart < ctx.tiffStart || ifdStart + 2 > ctx.bytes.length) return null;
  const entries = ctx.view.getUint16(ifdStart, ctx.littleEndian);
  for (let i = 0; i < entries; i += 1) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > ctx.bytes.length) return null;
    if (ctx.view.getUint16(entryOffset, ctx.littleEndian) === targetTag) return entryOffset;
  }
  return null;
}

function formatExifIso(rawDate: string, rawOffset: string | null): string | null {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(rawDate);
  if (match === null) return null;
  const [, year, month, day, hour, minute, second] = match;
  const tz = rawOffset !== null && /^([+-]\d{2}:\d{2}|Z)$/.test(rawOffset) ? rawOffset : "Z";
  const candidate = `${year}-${month}-${day}T${hour}:${minute}:${second}${tz}`;
  const parsed = Date.parse(candidate);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/** Extracts DateTimeOriginal (+ optional OffsetTimeOriginal) from JPEG EXIF metadata cleanly. */
export function extractExifCapturedAt(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tiffStart = findTiffStartInJpeg(bytes, view);
  if (tiffStart === null || tiffStart + 8 > bytes.length) return null;

  const endianMarker = view.getUint16(tiffStart, false);
  if (endianMarker !== 0x4949 && endianMarker !== 0x4d4d) return null;
  const littleEndian = endianMarker === 0x4949;
  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return null;

  const ctx: TiffContext = { view, bytes, tiffStart, littleEndian };
  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const exifPtrEntry = findIfdTagOffset(ctx, ifd0Offset, 0x8769);
  if (exifPtrEntry === null) return null;

  const exifIfdOffset = view.getUint32(exifPtrEntry + 8, littleEndian);
  const dateEntry = findIfdTagOffset(ctx, exifIfdOffset, 0x9003);
  if (dateEntry === null) return null;

  const rawDate = readAsciiValue(ctx, dateEntry);
  if (rawDate === null) return null;
  const offsetEntry = findIfdTagOffset(ctx, exifIfdOffset, 0x9011);
  const rawOffset = offsetEntry === null ? null : readAsciiValue(ctx, offsetEntry);
  return formatExifIso(rawDate, rawOffset);
}

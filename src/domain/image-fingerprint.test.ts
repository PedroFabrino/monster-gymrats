import { describe, expect, it } from "vitest";
import { extractExifCapturedAt } from "./exif";
import {
  computePerceptualHashFromLuma,
  computeSha256Hex,
  decodeBase64ImageDataUrl,
  findDuplicatePhoto,
  hammingDistanceHex64,
  isSafeRasterImageDataUrl,
} from "./image-fingerprint";

function encodeAscii(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length + 1);
  for (let i = 0; i < str.length; i += 1) bytes[i] = str.charCodeAt(i);
  bytes[str.length] = 0;
  return bytes;
}

function buildSyntheticExifJpeg(opts: {
  readonly littleEndian: boolean;
  readonly dateTime: string;
  readonly offset?: string;
}): Uint8Array {
  const dtBytes = encodeAscii(opts.dateTime);
  const offBytes = opts.offset === undefined ? new Uint8Array(0) : encodeAscii(opts.offset);
  const exifEntryCount = opts.offset === undefined ? 1 : 2;
  const exifIfdOffset = 26;
  const dtOffset = exifIfdOffset + 2 + exifEntryCount * 12 + 4;
  const offOffset = dtOffset + dtBytes.length;
  const tiffSize = offOffset + offBytes.length;
  const t = 12;
  const buf = new Uint8Array(t + tiffSize);
  const view = new DataView(buf.buffer);

  buf.set([0xff, 0xd8, 0xff, 0xe1], 0);
  view.setUint16(4, 2 + 6 + tiffSize, false);
  buf.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);

  const le = opts.littleEndian;
  buf.set(le ? [0x49, 0x49] : [0x4d, 0x4d], t);
  view.setUint16(t + 2, 42, le);
  view.setUint32(t + 4, 8, le);

  view.setUint16(t + 8, 1, le);
  view.setUint16(t + 10, 0x8769, le);
  view.setUint16(t + 12, 4, le);
  view.setUint32(t + 14, 1, le);
  view.setUint32(t + 18, exifIfdOffset, le);
  view.setUint32(t + 22, 0, le);

  view.setUint16(t + exifIfdOffset, exifEntryCount, le);
  view.setUint16(t + exifIfdOffset + 2, 0x9003, le);
  view.setUint16(t + exifIfdOffset + 4, 2, le);
  view.setUint32(t + exifIfdOffset + 6, dtBytes.length, le);
  view.setUint32(t + exifIfdOffset + 10, dtOffset, le);

  if (opts.offset !== undefined) {
    view.setUint16(t + exifIfdOffset + 14, 0x9011, le);
    view.setUint16(t + exifIfdOffset + 16, 2, le);
    view.setUint32(t + exifIfdOffset + 18, offBytes.length, le);
    view.setUint32(t + exifIfdOffset + 22, offOffset, le);
  }
  buf.set(dtBytes, t + dtOffset);
  if (offBytes.length > 0) buf.set(offBytes, t + offOffset);
  return buf;
}

describe("extractExifCapturedAt", () => {
  it("extracts DateTimeOriginal with OffsetTimeOriginal in little-endian JPEGs", () => {
    const jpeg = buildSyntheticExifJpeg({
      littleEndian: true,
      dateTime: "2026:11:18 19:15:30",
      offset: "-03:00",
    });
    expect(extractExifCapturedAt(jpeg)).toBe("2026-11-18T22:15:30.000Z");
  });

  it("extracts DateTimeOriginal defaulting to UTC in big-endian JPEGs without offset tag", () => {
    const jpeg = buildSyntheticExifJpeg({
      littleEndian: false,
      dateTime: "2026:11:18 19:15:30",
    });
    expect(extractExifCapturedAt(jpeg)).toBe("2026-11-18T19:15:30.000Z");
  });

  it("returns null safely for PNG, empty, or truncated buffers", () => {
    expect(extractExifCapturedAt(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(extractExifCapturedAt(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(extractExifCapturedAt(new Uint8Array(0))).toBeNull();
  });
});

describe("photo hashing and duplicate detection", () => {
  it("computes deterministic 64-hex SHA-256 digests", async () => {
    const a = await computeSha256Hex(new Uint8Array([1, 2, 3, 4]));
    const b = await computeSha256Hex(new Uint8Array([1, 2, 3, 4]));
    const c = await computeSha256Hex(new Uint8Array([1, 2, 3, 5]));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("computes 64-bit DCT pHash tolerant to uniform brightness shift and sensitive to pattern invert", () => {
    const base = Float32Array.from({ length: 1024 }, (_, i) => {
      const x = i % 32;
      const y = Math.floor(i / 32);
      return 40 + x * 3 + y * 2;
    });
    const brighter = base.map((v) => v + 25);
    const horizontalStripe = Float32Array.from({ length: 1024 }, (_, i) =>
      Math.floor(i / 32) % 4 < 2 ? 220 : 20,
    );

    const hashA = computePerceptualHashFromLuma(base);
    const hashBrighter = computePerceptualHashFromLuma(brighter);
    const hashDifferent = computePerceptualHashFromLuma(horizontalStripe);

    expect(hashA).toMatch(/^[0-9a-f]{16}$/);
    expect(hammingDistanceHex64(hashA, hashBrighter)).toBeLessThanOrEqual(4);
    expect(hammingDistanceHex64(hashA, hashDifferent)).toBeGreaterThan(10);
  });

  it("detects global exact SHA-256 and near-duplicate perceptual pHash matches", () => {
    const existing = [{ checkInId: "ci-1", sha256: "a".repeat(64), pHash: "ffffffff00000000" }];
    expect(
      findDuplicatePhoto({ sha256: "a".repeat(64), pHash: "0000000000000000" }, existing),
    ).toEqual({
      kind: "exact_sha256",
      matchedCheckInId: "ci-1",
      distance: 0,
    });
    expect(
      findDuplicatePhoto({ sha256: "b".repeat(64), pHash: "ffffffff0000000f" }, existing),
    ).toEqual({
      kind: "perceptual_phash",
      matchedCheckInId: "ci-1",
      distance: 4,
    });
    expect(
      findDuplicatePhoto({ sha256: "b".repeat(64), pHash: "00000000ffffffff" }, existing),
    ).toBeNull();
  });

  it("validates and decodes safe image data URLs only", () => {
    const decoded = decodeBase64ImageDataUrl("data:image/jpeg;base64,AQIDBA==");
    expect(decoded.mimeType).toBe("image/jpeg");
    expect(Array.from(decoded.bytes)).toEqual([1, 2, 3, 4]);

    expect(isSafeRasterImageDataUrl("data:image/jpeg;base64,AQIDBA==")).toBe(true);
    expect(isSafeRasterImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isSafeRasterImageDataUrl("data:image/jpeg;base64,AQID<script>")).toBe(false);
    expect(isSafeRasterImageDataUrl("data:image/jpeg;base64,")).toBe(false);
    expect(isSafeRasterImageDataUrl(null)).toBe(false);

    expect(() => decodeBase64ImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => decodeBase64ImageDataUrl("data:image/jpeg;base64,===")).toThrow(
      "Photo contains invalid base64 data",
    );
    expect(() => decodeBase64ImageDataUrl("https://evil.com/can.jpg")).toThrow();
  });
});

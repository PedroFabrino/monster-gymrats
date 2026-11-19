import type { PhotoFingerprint } from "@/types/domain";

export const DEFAULT_PHASH_THRESHOLD = 10;
export const MAX_IMAGE_BYTES = 6_000_000;

export type ImageMimeType = "image/jpeg" | "image/png" | "image/webp";

export type DuplicatePhotoMatch =
  | { readonly kind: "exact_sha256"; readonly matchedCheckInId: string; readonly distance: 0 }
  | {
      readonly kind: "perceptual_phash";
      readonly matchedCheckInId: string;
      readonly distance: number;
    };

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const SAFE_RASTER_DATA_URL_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4;
export const MAX_DATA_URL_CHARS = MAX_BASE64_CHARS + 32;
const HEX_64_RE = /^[0-9a-f]{16}$/i;
const DCT_SIZE = 32;
const HASH_GRID = 8;

/** Reports whether a string is a safe inline raster JPEG, PNG, or WebP base64 data URL. */
export function isSafeRasterImageDataUrl(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length <= MAX_DATA_URL_CHARS && SAFE_RASTER_DATA_URL_RE.test(trimmed);
}

/** Computes lowercase hex SHA-256 digest of raw image bytes using Web Crypto. */
export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Converts a 32x32 RGBA pixel buffer into a 1024-element perceptual luminance grid. */
export function rgba32x32ToLuma(rgba: Uint8ClampedArray): Float32Array {
  const luma = new Float32Array(DCT_SIZE * DCT_SIZE);
  for (let i = 0; i < luma.length; i += 1) {
    const idx = i * 4;
    const r = rgba[idx] ?? 0;
    const g = rgba[idx + 1] ?? 0;
    const b = rgba[idx + 2] ?? 0;
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  return luma;
}

function dctCoefficient(luma: Float32Array, u: number, v: number): number {
  let sum = 0;
  for (let x = 0; x < DCT_SIZE; x += 1) {
    const cosX = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * DCT_SIZE));
    for (let y = 0; y < DCT_SIZE; y += 1) {
      const cosY = Math.cos(((2 * y + 1) * v * Math.PI) / (2 * DCT_SIZE));
      sum += (luma[y * DCT_SIZE + x] ?? 0) * cosX * cosY;
    }
  }
  return sum;
}

function meanCenterLuma(luma: Float32Array): Float32Array {
  let total = 0;
  for (let i = 0; i < luma.length; i += 1) total += luma[i] ?? 0;
  const mean = total / luma.length;
  return luma.map((v) => v - mean);
}

function collectAcCoefficients(centered: Float32Array): readonly number[] {
  const ac: number[] = [];
  for (let u = 0; u < HASH_GRID; u += 1) {
    for (let v = 0; v < HASH_GRID; v += 1) {
      if (u !== 0 || v !== 0) ac.push(dctCoefficient(centered, u, v));
    }
  }
  ac.push(dctCoefficient(centered, HASH_GRID, 0));
  return ac;
}

function encodeMedianBits(ac: readonly number[]): string {
  const sorted = ac.toSorted((a, b) => a - b);
  const median = ((sorted[31] ?? 0) + (sorted[32] ?? 0)) / 2;
  let bits = 0n;
  for (let i = 0; i < ac.length; i += 1) {
    if ((ac[i] ?? 0) > median) bits |= 1n << BigInt(i);
  }
  return bits.toString(16).padStart(16, "0");
}

/** Computes a 64-bit 2D-DCT perceptual hash from a 32x32 luminance array as 16 lowercase hex chars. */
export function computePerceptualHashFromLuma(luma: Float32Array): string {
  if (luma.length !== DCT_SIZE * DCT_SIZE) {
    throw new Error(`Expected ${DCT_SIZE * DCT_SIZE} luminance samples`);
  }
  return encodeMedianBits(collectAcCoefficients(meanCenterLuma(luma)));
}

/** Computes Hamming distance between two 64-bit hex perceptual hashes. */
export function hammingDistanceHex64(a: string, b: string): number {
  if (!HEX_64_RE.test(a) || !HEX_64_RE.test(b)) {
    throw new Error("Expected 16-char hexadecimal pHash strings");
  }
  let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (xor > 0n) {
    count += Number(xor & 1n);
    xor >>= 1n;
  }
  return count;
}

/** Checks candidate image hashes against global Check-In fingerprints. */
export function findDuplicatePhoto(
  candidate: { readonly sha256: string; readonly pHash: string },
  existing: readonly PhotoFingerprint[],
  threshold: number = DEFAULT_PHASH_THRESHOLD,
): DuplicatePhotoMatch | null {
  for (const row of existing) {
    if (row.sha256 === candidate.sha256) {
      return { kind: "exact_sha256", matchedCheckInId: row.checkInId, distance: 0 };
    }
    const distance = hammingDistanceHex64(row.pHash, candidate.pHash);
    if (distance <= threshold) {
      return { kind: "perceptual_phash", matchedCheckInId: row.checkInId, distance };
    }
  }
  return null;
}

function parseImageMimeType(raw: string): ImageMimeType {
  if (raw === "image/png" || raw === "image/webp" || raw === "image/jpeg") return raw;
  throw new Error("Photo must be a valid JPEG, PNG, or WebP base64 data URL");
}

function decodeBase64Bytes(base64: string): Uint8Array {
  if (base64.length > MAX_BASE64_CHARS) {
    throw new Error("Photo size must be between 1 byte and 6 MB");
  }
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw new Error("Photo contains invalid base64 data");
  }
  if (binary.length === 0 || binary.length > MAX_IMAGE_BYTES) {
    throw new Error("Photo size must be between 1 byte and 6 MB");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Validates and decodes a base64 JPEG/PNG/WebP data URL into bytes. */
export function decodeBase64ImageDataUrl(dataUrl: string): {
  readonly mimeType: ImageMimeType;
  readonly bytes: Uint8Array;
} {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  const mimeRaw = match?.[1];
  const base64 = match?.[2];
  if (mimeRaw === undefined || base64 === undefined) {
    throw new Error("Photo must be a valid JPEG, PNG, or WebP base64 data URL");
  }
  return {
    mimeType: parseImageMimeType(mimeRaw),
    bytes: decodeBase64Bytes(base64),
  };
}

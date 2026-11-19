import { extractExifCapturedAt } from "@/domain/exif";
import {
  computePerceptualHashFromLuma,
  computeSha256Hex,
  decodeBase64ImageDataUrl,
  MAX_IMAGE_BYTES,
  rgba32x32ToLuma,
} from "@/domain/image-fingerprint";

export interface UploadedPhotoCapture {
  readonly dataUrl: string;
  readonly sha256: string;
  readonly pHash: string;
  readonly exifCapturedAt: string | null;
}

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_RAW_UPLOAD_BYTES = 15_000_000;
const MAX_RESIZE_DIMENSION = 1024;
const HASH_GRID_SIZE = 32;

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode uploaded image"));
    img.src = objectUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not encode uploaded image"));
    };
    reader.onerror = () => reject(new Error("Could not read uploaded image"));
    reader.readAsDataURL(file);
  });
}

function renderResizedDataUrl(img: HTMLImageElement): string {
  const maxSide = Math.max(img.naturalWidth, img.naturalHeight, 1);
  const scale = maxSide > MAX_RESIZE_DIMENSION ? MAX_RESIZE_DIMENSION / maxSide : 1;
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function renderPerceptualHash(img: HTMLImageElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = HASH_GRID_SIZE;
  canvas.height = HASH_GRID_SIZE;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(img, 0, 0, HASH_GRID_SIZE, HASH_GRID_SIZE);
  const pixels = ctx.getImageData(0, 0, HASH_GRID_SIZE, HASH_GRID_SIZE);
  return computePerceptualHashFromLuma(rgba32x32ToLuma(pixels.data));
}

function canKeepOriginalJpeg(file: File, byteLength: number, img: HTMLImageElement): boolean {
  return (
    file.type === "image/jpeg" &&
    byteLength <= MAX_IMAGE_BYTES &&
    Math.max(img.naturalWidth, img.naturalHeight) <= MAX_RESIZE_DIMENSION
  );
}

/** Processes an uploaded can photo into normalized JPEG data URL, SHA-256, pHash, and EXIF time. */
export async function processUploadedPhoto(file: File): Promise<UploadedPhotoCapture> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Please select a JPEG, PNG, or WebP photo");
  }
  if (file.size === 0 || file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error("Photo file must be under 15 MB");
  }
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const exifCapturedAt = extractExifCapturedAt(rawBytes);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const dataUrl = canKeepOriginalJpeg(file, rawBytes.length, img)
      ? await readFileAsDataUrl(file)
      : renderResizedDataUrl(img);
    const decoded = decodeBase64ImageDataUrl(dataUrl);
    const sha256 = await computeSha256Hex(decoded.bytes);
    return {
      dataUrl,
      sha256,
      pHash: renderPerceptualHash(img),
      exifCapturedAt,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

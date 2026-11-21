import { z } from "zod";
import type { BrandId, CanSizeMl, CheckIn, PhotoScene } from "@/types/domain";
import { isSafeRasterImageDataUrl, MAX_DATA_URL_CHARS } from "./image-fingerprint";
import { hoursBetween } from "./time";

export interface NewCheckInInput {
  readonly id: string;
  readonly memberId: string;
  readonly brand: BrandId;
  readonly flavorId: string | null;
  readonly requestedFlavorName?: string | null;
  readonly volumeMl: CanSizeMl;
  readonly rating: number;
  readonly priceCents?: number | null;
  readonly caption?: string;
  readonly consumedAt: string;
  readonly postedAt: string;
  readonly scene: PhotoScene;
  readonly unverified?: boolean;
  readonly retroactive?: boolean;
}

export const RETRO_WINDOW_HOURS = 24;
export const RETRO_BADGE_THRESHOLD_HOURS = 1;
export const EXIF_EARLIER_THRESHOLD_MS = 5 * 60_000;
const MAX_FUTURE_SKEW_MS = 5 * 60_000;

export type CheckInTimingEvaluation =
  | {
      readonly ok: true;
      readonly retroactive: boolean;
      readonly effectiveConsumedAt: string;
    }
  | { readonly ok: false; readonly reason: "invalid_timestamp" | "future" | "too_old" };

function parseValidTimestamps(input: {
  readonly consumedAt: string;
  readonly exifCapturedAt: string | null;
  readonly postedAt: string;
}): {
  readonly postedMs: number;
  readonly consumedMs: number;
  readonly exifMs: number | null;
} | null {
  const postedMs = Date.parse(input.postedAt);
  const consumedMs = Date.parse(input.consumedAt);
  const exifMs = input.exifCapturedAt === null ? null : Date.parse(input.exifCapturedAt);
  const exifValid = exifMs === null || Number.isFinite(exifMs);
  return Number.isFinite(postedMs) && Number.isFinite(consumedMs) && exifValid
    ? { postedMs, consumedMs, exifMs }
    : null;
}

/** Validates consumption & EXIF capture timestamps against the 24-hour retroactive rule. */
export function evaluateCheckInTiming(input: {
  readonly consumedAt: string;
  readonly exifCapturedAt: string | null;
  readonly postedAt: string;
}): CheckInTimingEvaluation {
  const parsed = parseValidTimestamps(input);
  if (parsed === null) return { ok: false, reason: "invalid_timestamp" };
  const maxFuture = parsed.postedMs + MAX_FUTURE_SKEW_MS;
  if (parsed.consumedMs > maxFuture || (parsed.exifMs !== null && parsed.exifMs > maxFuture)) {
    return { ok: false, reason: "future" };
  }
  const earliestMs =
    parsed.exifMs === null ? parsed.consumedMs : Math.min(parsed.consumedMs, parsed.exifMs);
  const gapHours = (parsed.postedMs - earliestMs) / 3_600_000;
  if (gapHours > RETRO_WINDOW_HOURS) return { ok: false, reason: "too_old" };
  const exifIsEarlier =
    parsed.exifMs !== null && parsed.postedMs - parsed.exifMs >= EXIF_EARLIER_THRESHOLD_MS;
  return {
    ok: true,
    retroactive: gapHours >= RETRO_BADGE_THRESHOLD_HOURS || exifIsEarlier,
    effectiveConsumedAt: new Date(earliestMs).toISOString(),
  };
}

function isValidIsoTimestamp(raw: string): boolean {
  return Number.isFinite(Date.parse(raw));
}

export const BrandIdSchema = z.enum(["monster", "redbull", "reign"]);
export const FlavorSeriesSchema = z.enum([
  "Ultra",
  "Original",
  "Juice",
  "Rehab",
  "Java",
  "Reserve",
  "Nitro",
  "Off-Brand",
]);
export const CanSizeMlSchema = z.union([
  z.literal(355),
  z.literal(473),
  z.literal(500),
  z.literal(710),
]);

export const IdentifyRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("vision"),
    photoDataUrl: z.string().min(20),
  }),
  z.object({
    mode: z.literal("barcode"),
    barcode: z.string().trim().min(4).max(32),
  }),
]);

export const SubmitFlavorRequestInputSchema = z.object({
  brand: BrandIdSchema,
  name: z.string().trim().min(1, "Flavor name is required").max(60),
  series: FlavorSeriesSchema,
  barcode: z
    .string()
    .trim()
    .regex(/^\d{6,14}$/, "Barcode must be 6-14 digits")
    .nullable()
    .optional(),
});

export const MergeFlavorRequestInputSchema = z.object({
  targetFlavorId: z.string().trim().min(1, "Target canonical flavorId is required"),
});

export const CreateCheckInInputSchema = z
  .object({
    flavorId: z.string().trim().min(1).nullable(),
    brand: BrandIdSchema,
    volumeMl: CanSizeMlSchema,
    rating: z.number().int().min(1).max(5).nullable(),
    priceCents: z.number().int().min(0).max(100_000).nullable(),
    caption: z.string().trim().max(140),
    consumedAt: z
      .string()
      .trim()
      .min(1)
      .refine(isValidIsoTimestamp, "Invalid consumption timestamp"),
    photoDataUrl: z
      .string()
      .min(20)
      .max(MAX_DATA_URL_CHARS)
      .refine(isSafeRasterImageDataUrl, "Photo must be a valid JPEG, PNG, or WebP base64 data URL"),
    photoPhash: z.string().regex(/^[0-9a-f]{16}$/i, "Expected 16-hex perceptual hash"),
    exifCapturedAt: z
      .string()
      .trim()
      .refine(isValidIsoTimestamp, "Invalid EXIF timestamp")
      .nullable(),
    visionDetectedCan: z.boolean(),
    overrideUnverified: z.boolean(),
    flavorRequest: z
      .object({
        name: z.string().trim().min(1, "Requested flavor name is required").max(60),
        series: FlavorSeriesSchema,
      })
      .nullable(),
    clubIds: z.array(z.string().trim().min(1).max(64)).max(50).optional().default([]),
    challengeIds: z.array(z.string().trim().min(1).max(64)).max(50).optional().default([]),
  })
  .refine((data) => data.flavorId !== null || data.flavorRequest !== null, {
    message: "Select a canonical Flavor or submit a Flavor Request",
    path: ["flavorId"],
  })
  .refine((data) => data.visionDetectedCan || data.overrideUnverified, {
    message: "Retake photo or explicitly confirm override for Unverified Can",
    path: ["overrideUnverified"],
  });

export type CreateCheckInInput = z.input<typeof CreateCheckInInputSchema>;
export type ParsedCreateCheckInInput = z.infer<typeof CreateCheckInInputSchema>;

export function createCheckIn(input: NewCheckInInput): CheckIn {
  return {
    id: input.id,
    memberId: input.memberId,
    brand: input.brand,
    flavorId: input.flavorId,
    requestedFlavorName: input.requestedFlavorName ?? null,
    volumeMl: input.volumeMl,
    rating: Math.min(5, Math.max(1, Math.round(input.rating))),
    priceCents: input.priceCents ?? null,
    caption: input.caption ?? "",
    consumedAt: input.consumedAt,
    postedAt: input.postedAt,
    retroactive: input.retroactive ?? hoursBetween(input.consumedAt, input.postedAt) >= 1,
    unverified: input.unverified ?? false,
    status: input.flavorId === null ? "pending_flavor" : "verified",
    scene: input.scene,
    reactions: { bolt: [], heart: [], siren: [] },
    comments: [],
    dispute: null,
  };
}

export function isWithinRetroWindow(consumedAt: string, postedAt: string): boolean {
  const gap = hoursBetween(consumedAt, postedAt);
  return gap >= 0 && gap <= RETRO_WINDOW_HOURS;
}

export function formatPrice(cents: number | null): string | null {
  return cents === null ? null : `$${(cents / 100).toFixed(2)}`;
}

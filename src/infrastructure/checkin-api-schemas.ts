import { z } from "zod";
import { BrandIdSchema, CanSizeMlSchema, FlavorSeriesSchema } from "@/domain/check-in";
import { VisionDetectionSchema } from "@/domain/vision";

const VisionCandidateSchema = z.object({
  flavorId: z.string(),
  confidence: z.number(),
});

export const IdentifyResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("match"),
    flavorId: z.string(),
    confidence: z.number(),
    runnersUp: z.array(VisionCandidateSchema),
  }),
  z.object({
    kind: z.literal("low_confidence"),
    candidates: z.array(VisionCandidateSchema),
  }),
  z.object({
    kind: z.literal("not_in_catalog"),
    guessName: z.string(),
    brand: BrandIdSchema,
  }),
  z.object({ kind: z.literal("non_can") }),
  z.object({ kind: z.literal("invalid") }),
]);

export const FlavorPayloadSchema = z.object({
  id: z.string(),
  brand: BrandIdSchema,
  name: z.string(),
  series: FlavorSeriesSchema,
  volumeMl: CanSizeMlSchema,
  caffeineMg: z.number(),
  sugarG: z.number(),
  color: z.string(),
  accent: z.string(),
  barcode: z.string(),
  barcodes: z.array(z.string()),
  visualCues: z.string(),
  catalogStatus: z.enum(["canonical", "provisional", "merged", "rejected"]),
  globalCount: z.number(),
});

export const BrandPayloadSchema = z.object({
  slug: BrandIdSchema,
  name: z.string(),
  isPrimaryMonster: z.boolean(),
});

export const CatalogListSuccessSchema = z.object({
  brands: z.array(BrandPayloadSchema),
  flavors: z.array(FlavorPayloadSchema),
});

export const VisionIdentifySuccessSchema = z.object({
  mode: z.literal("vision"),
  detection: VisionDetectionSchema,
  result: IdentifyResultSchema,
});

export const BarcodeIdentifySuccessSchema = z.object({
  mode: z.literal("barcode"),
  flavor: FlavorPayloadSchema.nullable(),
});

export const StoredCheckInResponseSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  brand: BrandIdSchema,
  flavorId: z.string(),
  requestedFlavorName: z.string().nullable(),
  volumeMl: CanSizeMlSchema,
  rating: z.number().nullable(),
  priceCents: z.number().nullable(),
  caption: z.string(),
  photoPath: z.string().nullable(),
  photoSha256: z.string(),
  photoPhash: z.string(),
  exifCapturedAt: z.string().nullable(),
  consumedAt: z.string(),
  postedAt: z.string(),
  retroactive: z.boolean(),
  unverified: z.boolean(),
  offBrand: z.boolean(),
  status: z.enum(["verified", "pending_flavor", "voided"]),
});

export const CatalogRequestResponseSchema = z.object({
  id: z.string(),
  provisionalFlavorId: z.string(),
  submittedBy: z.string(),
  brand: BrandIdSchema,
  requestedName: z.string(),
  series: FlavorSeriesSchema,
  barcode: z.string().nullable(),
  status: z.enum(["pending", "merged", "rejected"]),
  mergedIntoFlavorId: z.string().nullable(),
  createdAt: z.string(),
});

export const GroupSharePayloadSchema = z.object({
  checkInId: z.string(),
  targetType: z.enum(["club", "challenge"]),
  targetId: z.string(),
});

export const CreateCheckInSuccessSchema = z.object({
  checkIn: StoredCheckInResponseSchema,
  flavorRequest: CatalogRequestResponseSchema.nullable(),
  shares: z.array(GroupSharePayloadSchema).optional(),
});

export const CheckInApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

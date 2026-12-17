import { z } from "zod";
import type { BrandId, Flavor } from "@/types/domain";

export interface VisionCandidate {
  readonly flavorId: string;
  readonly confidence: number;
}

export interface VisionResponse {
  readonly isCan: boolean;
  readonly brand: BrandId | null;
  readonly flavorGuess: string | null;
  readonly confidence: number;
  readonly candidates: readonly VisionCandidate[];
}

export type IdentifyResult =
  | {
      readonly kind: "match";
      readonly flavorId: string;
      readonly confidence: number;
      readonly runnersUp: readonly VisionCandidate[];
    }
  | { readonly kind: "low_confidence"; readonly candidates: readonly VisionCandidate[] }
  | { readonly kind: "not_in_catalog"; readonly guessName: string; readonly brand: BrandId }
  | { readonly kind: "non_can" }
  | { readonly kind: "invalid" };

export const MATCH_THRESHOLD = 0.7;

const BRANDS: readonly BrandId[] = ["monster", "redbull", "reign"];

export const VisionDetectionSchema = z.object({
  isBeverageCan: z.boolean(),
  isMonsterCan: z.boolean(),
  detectedBrandSlug: z.enum(["monster", "redbull", "reign"]).nullable(),
  flavorGuess: z.string().trim().min(1).max(80).nullable(),
  topMatches: z
    .array(
      z.object({
        flavorId: z.string().min(1),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(5),
  reason: z.string().trim().max(300),
});

export type VisionDetection = z.infer<typeof VisionDetectionSchema>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseBrand(value: unknown): BrandId | null {
  return BRANDS.find((b) => b === value) ?? null;
}

function parseCandidate(value: unknown): VisionCandidate | null {
  if (!isRecord(value)) return null;
  const { flavor_id: flavorId, confidence } = value;
  if (typeof flavorId !== "string" || typeof confidence !== "number") return null;
  return { flavorId, confidence };
}

export function parseVisionResponse(raw: unknown): VisionResponse | null {
  if (!isRecord(raw) || typeof raw.is_can !== "boolean" || typeof raw.confidence !== "number") {
    return null;
  }
  const candidates = Array.isArray(raw.candidates)
    ? raw.candidates.map(parseCandidate).filter((c): c is VisionCandidate => c !== null)
    : [];
  return {
    isCan: raw.is_can,
    brand: parseBrand(raw.brand),
    flavorGuess: typeof raw.flavor_guess === "string" ? raw.flavor_guess : null,
    confidence: raw.confidence,
    candidates: candidates.toSorted((a, b) => b.confidence - a.confidence),
  };
}

function isSelectableCatalogFlavor(flavor: Flavor): boolean {
  return flavor.catalogStatus === "canonical" || flavor.catalogStatus === "provisional";
}

function rankKnownMatches(input: {
  readonly candidates: readonly VisionCandidate[];
  readonly guessName: string | null;
  readonly brand: BrandId;
  readonly catalog: readonly Flavor[];
}): IdentifyResult {
  const known = input.candidates
    .filter((c) => input.catalog.some((f) => f.id === c.flavorId && isSelectableCatalogFlavor(f)))
    .toSorted((a, b) => b.confidence - a.confidence);
  const [top, ...rest] = known;
  if (top === undefined) {
    return {
      kind: "not_in_catalog",
      guessName: input.guessName ?? "Unknown flavor",
      brand: input.brand,
    };
  }
  if (top.confidence < MATCH_THRESHOLD) return { kind: "low_confidence", candidates: known };
  return {
    kind: "match",
    flavorId: top.flavorId,
    confidence: top.confidence,
    runnersUp: rest.slice(0, 3),
  };
}

export function interpretVision(raw: unknown, catalog: readonly Flavor[]): IdentifyResult {
  const response = parseVisionResponse(raw);
  if (response === null) return { kind: "invalid" };
  if (!response.isCan) return { kind: "non_can" };
  return rankKnownMatches({
    candidates: response.candidates,
    guessName: response.flavorGuess,
    brand: response.brand ?? "monster",
    catalog,
  });
}

/** Converts a structured VisionDetection gateway response into an IdentifyResult. */
export function interpretVisionDetection(
  detection: VisionDetection,
  catalog: readonly Flavor[],
): IdentifyResult {
  if (!detection.isBeverageCan) return { kind: "non_can" };
  const inferredBrand: BrandId =
    detection.detectedBrandSlug ?? (detection.isMonsterCan ? "monster" : "redbull");
  return rankKnownMatches({
    candidates: detection.topMatches,
    guessName: detection.flavorGuess,
    brand: inferredBrand,
    catalog,
  });
}

/** Builds normalized barcode lookup candidates (handling UPC-A 12-digit / EAN-13 leading zero). */
export function expandBarcodeCandidates(rawCode: string): readonly string[] {
  const normalized = rawCode.replace(/\D/g, "");
  if (normalized.length === 0) return [];
  if (normalized.length === 12) return [normalized, `0${normalized}`];
  if (normalized.length === 13 && normalized.startsWith("0")) {
    return [normalized, normalized.slice(1)];
  }
  return [normalized];
}

export function lookupBarcode(code: string, catalog: readonly Flavor[]): Flavor | null {
  const candidates = expandBarcodeCandidates(code);
  if (candidates.length === 0) return null;
  const matches = (f: Flavor): boolean =>
    isSelectableCatalogFlavor(f) &&
    candidates.some((c) => f.barcodes.includes(c) || (f.barcode !== "" && f.barcode === c));
  return (
    catalog.find((f) => f.catalogStatus === "canonical" && matches(f)) ??
    catalog.find((f) => f.catalogStatus === "provisional" && matches(f)) ??
    null
  );
}

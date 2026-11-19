import { buildCanonicalCatalogSeed, formatCatalogForVisionPrompt } from "@/domain/catalog-seed";
import { MergeFlavorRequestInputSchema, SubmitFlavorRequestInputSchema } from "@/domain/check-in";
import { decodeBase64ImageDataUrl } from "@/domain/image-fingerprint";
import {
  interpretVisionDetection,
  lookupBarcode,
  type IdentifyResult,
  type VisionDetection,
} from "@/domain/vision";
import type { Brand, CatalogFlavorRequest, Flavor } from "@/types/domain";
import { collectFieldErrors, NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  CheckInRepository,
  Clock,
  IdGenerator,
  VisionGateway,
} from "./ports";
import { createProvisionalCatalogEntry, type ProvisionalFlavorOutcome } from "./provisional-flavor";

export interface CatalogServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly catalog: CatalogRepository;
  readonly checkIns: CheckInRepository;
  readonly vision: VisionGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export interface VisionIdentifyResult {
  readonly detection: VisionDetection;
  readonly result: IdentifyResult;
}

/** Coordinates canonical Flavor seeding, Vision & barcode matching, and Flavor Request merges. */
export class CatalogService {
  public constructor(private readonly deps: CatalogServiceDeps) {}

  public async listCatalog(): Promise<{
    readonly brands: readonly Brand[];
    readonly flavors: readonly Flavor[];
  }> {
    const [brands, allFlavors] = await Promise.all([
      this.deps.catalog.listBrands(),
      this.deps.catalog.listFlavors(),
    ]);
    return {
      brands,
      flavors: allFlavors.filter(
        (f) => f.catalogStatus === "canonical" || f.catalogStatus === "provisional",
      ),
    };
  }

  public async seedCanonicalCatalog(): Promise<{
    readonly brandsCount: number;
    readonly flavorsCount: number;
  }> {
    const seed = buildCanonicalCatalogSeed();
    await this.deps.catalog.upsertCanonicalSeed(seed);
    return { brandsCount: seed.brands.length, flavorsCount: seed.flavors.length };
  }

  public async lookupByBarcode(rawCode: string): Promise<Flavor | null> {
    const flavors = await this.deps.catalog.listFlavors();
    return lookupBarcode(rawCode, flavors);
  }

  public async identifyCanPhoto(
    input: { readonly requireAuth: boolean; readonly photoDataUrl: string },
    signal?: AbortSignal,
  ): Promise<VisionIdentifyResult> {
    if (input.requireAuth && (await this.deps.auth.getCurrentUser()) === null) {
      throw new UnauthorizedError();
    }
    try {
      decodeBase64ImageDataUrl(input.photoDataUrl);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Invalid photo data URL";
      throw new ValidationError(msg, { photoDataUrl: [msg] });
    }
    const flavors = await this.deps.catalog.listFlavors();
    const catalogPrompt = formatCatalogForVisionPrompt(flavors);
    const detection = await this.deps.vision.analyzeCanPhoto(
      { photoDataUrl: input.photoDataUrl, catalogPrompt },
      signal,
    );
    return { detection, result: interpretVisionDetection(detection, flavors) };
  }

  public async submitFlavorRequest(rawInput: unknown): Promise<ProvisionalFlavorOutcome> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();

    const parsed = SubmitFlavorRequestInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError("Invalid Flavor Request input", collectFieldErrors(parsed.error));
    }

    return createProvisionalCatalogEntry({
      catalog: this.deps.catalog,
      clock: this.deps.clock,
      ids: this.deps.ids,
      memberId: user.id,
      brand: parsed.data.brand,
      name: parsed.data.name,
      series: parsed.data.series,
      barcode: parsed.data.barcode ?? null,
    });
  }

  public async mergeFlavorRequest(input: {
    readonly requestId: string;
    readonly targetFlavorId: unknown;
  }): Promise<{ readonly request: CatalogFlavorRequest; readonly upgradedCheckInsCount: number }> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const parsed = MergeFlavorRequestInputSchema.safeParse({
      targetFlavorId: input.targetFlavorId,
    });
    if (!parsed.success) {
      throw new ValidationError("Invalid merge target", collectFieldErrors(parsed.error));
    }
    const request = await this.deps.catalog.findFlavorRequestById(input.requestId);
    if (request === null) throw new NotFoundError("Flavor Request not found");
    if (request.status !== "pending") {
      throw new ValidationError("Flavor Request is already resolved", {
        requestId: ["Already resolved"],
      });
    }

    const targetFlavor = await this.deps.catalog.findFlavorById(parsed.data.targetFlavorId);
    if (targetFlavor === null || targetFlavor.catalogStatus !== "canonical") {
      throw new NotFoundError("Target canonical Flavor not found");
    }

    const merged = await this.deps.catalog.markFlavorRequestMerged({
      requestId: request.id,
      provisionalFlavorId: request.provisionalFlavorId,
      targetFlavorId: targetFlavor.id,
    });
    const upgradedCheckInsCount =
      merged.upgradedCheckInsCount ??
      (await this.deps.checkIns.reassignFlavorForPendingCheckIns({
        fromFlavorId: request.provisionalFlavorId,
        toFlavor: targetFlavor,
      }));
    return { request: merged.request, upgradedCheckInsCount };
  }
}

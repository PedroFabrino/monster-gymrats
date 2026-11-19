import {
  CreateCheckInInputSchema,
  evaluateCheckInTiming,
  type CreateCheckInInput,
} from "@/domain/check-in";
import { extractExifCapturedAt } from "@/domain/exif";
import {
  computeSha256Hex,
  decodeBase64ImageDataUrl,
  findDuplicatePhoto,
  type ImageMimeType,
} from "@/domain/image-fingerprint";
import type { BrandId, CatalogFlavorRequest, Flavor, StoredCheckIn } from "@/types/domain";
import {
  collectFieldErrors,
  DuplicatePhotoError,
  NotFoundError,
  RetroactiveWindowError,
  UnauthorizedError,
  ValidationError,
} from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  CheckInRepository,
  Clock,
  IdGenerator,
  PhotoStorageGateway,
} from "./ports";
import { createProvisionalCatalogEntry } from "./provisional-flavor";

export interface CheckInServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly catalog: CatalogRepository;
  readonly checkIns: CheckInRepository;
  readonly photoStorage?: PhotoStorageGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export interface CreateCheckInResult {
  readonly checkIn: StoredCheckIn;
  readonly flavorRequest: CatalogFlavorRequest | null;
}

interface PersistValidatedCheckInInput {
  readonly userId: string;
  readonly data: CreateCheckInInput;
  readonly decoded: {
    readonly sha256: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  };
  readonly normalizedPhash: string;
  readonly exifCapturedAt: string | null;
  readonly consumedAt: string;
  readonly postedAt: string;
  readonly retroactive: boolean;
}

function parseCreateCheckIn(rawInput: unknown): CreateCheckInInput {
  const parsed = CreateCheckInInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Invalid Check-In input", collectFieldErrors(parsed.error));
  }
  return parsed.data;
}

async function decodeAndHashPhoto(photoDataUrl: string): Promise<{
  readonly sha256: string;
  readonly detectedExif: string | null;
  readonly mimeType: ImageMimeType;
  readonly bytes: Uint8Array;
}> {
  try {
    const decoded = decodeBase64ImageDataUrl(photoDataUrl);
    const sha256 = await computeSha256Hex(decoded.bytes);
    const detectedExif = extractExifCapturedAt(decoded.bytes);
    return { sha256, detectedExif, mimeType: decoded.mimeType, bytes: decoded.bytes };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Invalid photo data";
    throw new ValidationError(msg, { photoDataUrl: [msg] });
  }
}

function validateTiming(input: {
  readonly consumedAt: string;
  readonly exifCapturedAt: string | null;
  readonly postedAt: string;
}) {
  const timing = evaluateCheckInTiming(input);
  if (timing.ok) return timing;
  if (timing.reason === "too_old") throw new RetroactiveWindowError();
  const message =
    timing.reason === "future"
      ? "Check-In timestamp cannot be in the future"
      : "Invalid Check-In timestamp";
  throw new ValidationError(message, { consumedAt: [message] });
}

/** Coordinates Check-In validation, EXIF/retroactive enforcement, duplicate blocking, and saves. */
export class CheckInService {
  public constructor(private readonly deps: CheckInServiceDeps) {}

  public async listMyCheckIns(): Promise<readonly StoredCheckIn[]> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    return this.deps.checkIns.listByMember(user.id);
  }

  public async createCheckIn(rawInput: unknown): Promise<CreateCheckInResult> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();

    const data = parseCreateCheckIn(rawInput);
    const postedAt = this.deps.clock.nowIso();
    const decoded = await decodeAndHashPhoto(data.photoDataUrl);
    const exifCapturedAt = decoded.detectedExif ?? data.exifCapturedAt;
    const timing = validateTiming({ consumedAt: data.consumedAt, exifCapturedAt, postedAt });

    const normalizedPhash = data.photoPhash.toLowerCase();
    const fingerprints = await this.deps.checkIns.findAllPhotoFingerprints();
    const duplicate = findDuplicatePhoto(
      { sha256: decoded.sha256, pHash: normalizedPhash },
      fingerprints,
    );
    if (duplicate !== null) {
      throw new DuplicatePhotoError(duplicate.kind, duplicate.matchedCheckInId);
    }

    return this.persistValidatedCheckIn({
      userId: user.id,
      data,
      decoded,
      normalizedPhash,
      exifCapturedAt,
      consumedAt: timing.effectiveConsumedAt,
      postedAt,
      retroactive: timing.retroactive,
    });
  }

  private uploadPhoto(input: {
    readonly memberId: string;
    readonly checkInId: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  }): Promise<string | null> {
    if (this.deps.photoStorage === undefined) return Promise.resolve(null);
    return this.deps.photoStorage.uploadCheckInPhoto(input);
  }

  private async persistValidatedCheckIn(
    opts: PersistValidatedCheckInInput,
  ): Promise<CreateCheckInResult> {
    const checkInId = this.deps.ids.nextId();
    const resolved = await this.resolveFlavorAndRequest(opts.userId, opts.data);
    const photoPath = await this.uploadPhoto({
      memberId: opts.userId,
      checkInId,
      mimeType: opts.decoded.mimeType,
      bytes: opts.decoded.bytes,
    });
    const saved = await this.deps.checkIns.createCheckIn({
      id: checkInId,
      memberId: opts.userId,
      brand: resolved.brand,
      flavorId: resolved.flavor.id,
      requestedFlavorName: opts.data.flavorRequest?.name ?? null,
      volumeMl: opts.data.volumeMl,
      rating: opts.data.rating,
      priceCents: opts.data.priceCents,
      caption: opts.data.caption,
      photoPath,
      photoSha256: opts.decoded.sha256,
      photoPhash: opts.normalizedPhash,
      exifCapturedAt: opts.exifCapturedAt,
      consumedAt: opts.consumedAt,
      postedAt: opts.postedAt,
      retroactive: opts.retroactive,
      unverified: opts.data.overrideUnverified && !opts.data.visionDetectedCan,
      offBrand: resolved.brand !== "monster",
      status: resolved.provisional ? "pending_flavor" : "verified",
    });
    return { checkIn: saved, flavorRequest: resolved.request };
  }

  private async resolveExistingFlavor(flavorId: string) {
    const found = await this.deps.catalog.findFlavorById(flavorId);
    if (found === null || found.catalogStatus === "rejected" || found.catalogStatus === "merged") {
      throw new NotFoundError("Selected Flavor was not found in catalog");
    }
    return {
      flavor: found,
      brand: found.brand,
      provisional: found.catalogStatus === "provisional",
      request: null,
    };
  }

  private async resolveFlavorAndRequest(
    memberId: string,
    data: CreateCheckInInput,
  ): Promise<{
    readonly flavor: Flavor;
    readonly brand: BrandId;
    readonly provisional: boolean;
    readonly request: CatalogFlavorRequest | null;
  }> {
    if (data.flavorId !== null) return this.resolveExistingFlavor(data.flavorId);
    if (data.flavorRequest === null) {
      throw new ValidationError("Select a Flavor or submit a Flavor Request", {
        flavorId: ["Required"],
      });
    }
    const created = await createProvisionalCatalogEntry({
      catalog: this.deps.catalog,
      clock: this.deps.clock,
      ids: this.deps.ids,
      memberId,
      brand: data.brand,
      name: data.flavorRequest.name,
      series: data.flavorRequest.series,
      barcode: null,
    });
    return {
      flavor: created.provisionalFlavor,
      brand: data.brand,
      provisional: true,
      request: created.request,
    };
  }
}

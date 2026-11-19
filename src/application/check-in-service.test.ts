import { describe, expect, it } from "vitest";
import { computeSha256Hex } from "@/domain/image-fingerprint";
import { addHours } from "@/domain/time";
import { CatalogService } from "./catalog-service";
import { CheckInService } from "./check-in-service";
import {
  DuplicatePhotoError,
  NotFoundError,
  RetroactiveWindowError,
  UnauthorizedError,
  ValidationError,
} from "./errors";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakePhotoStorageGateway,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "./test-fakes";

const NOW = "2026-11-18T21:30:00.000Z";
const SAMPLE_PHOTO = "data:image/jpeg;base64,AQIDBAU=";
const SECOND_PHOTO = "data:image/jpeg;base64,BwgJCgs=";

function buildServices(user: typeof SAMPLE_AUTH_USER | null = SAMPLE_AUTH_USER) {
  const catalogRepo = new FakeCatalogRepository();
  const checkInRepo = new FakeCheckInRepository();
  const photoStorage = new FakePhotoStorageGateway();
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const auth = new FakeAuthGateway(user);
  const vision = new FakeVisionGateway({
    isBeverageCan: true,
    isMonsterCan: true,
    detectedBrandSlug: "monster",
    flavorGuess: "Ultra Zero",
    topMatches: [{ flavorId: "ultra-zero", confidence: 0.95 }],
    reason: "Can matched",
  });
  const catalogService = new CatalogService({
    auth,
    catalog: catalogRepo,
    checkIns: checkInRepo,
    vision,
    clock,
    ids,
  });
  const checkInService = new CheckInService({
    auth,
    catalog: catalogRepo,
    checkIns: checkInRepo,
    photoStorage,
    clock,
    ids,
  });
  return { catalogService, checkInService, checkInRepo, catalogRepo, photoStorage };
}

function validInput(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    flavorId: "ultra-zero",
    brand: "monster",
    volumeMl: 473,
    rating: 5,
    priceCents: 299,
    caption: "Gym warm-up",
    consumedAt: NOW,
    photoDataUrl: SAMPLE_PHOTO,
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    ...overrides,
  };
}

describe("CheckInService", () => {
  it("enforces authentication before listing or creating Check-Ins", async () => {
    const { checkInService } = buildServices(null);
    await expect(checkInService.listMyCheckIns()).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(checkInService.createCheckIn(validInput())).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("logs Monster Check-Ins and Off-Brand Check-Ins cleanly with metadata and storage path", async () => {
    const { catalogService, checkInService, photoStorage } = buildServices();
    await catalogService.seedCanonicalCatalog();

    const monster = await checkInService.createCheckIn(validInput());
    expect(monster.checkIn).toMatchObject({
      brand: "monster",
      flavorId: "ultra-zero",
      offBrand: false,
      retroactive: false,
      unverified: false,
      status: "verified",
      rating: 5,
      priceCents: 299,
      photoPath: `${SAMPLE_AUTH_USER.id}/id-1.jpg`,
    });
    expect(photoStorage.uploads).toHaveLength(1);

    const offBrand = await checkInService.createCheckIn(
      validInput({
        flavorId: "redbull-sugarfree",
        brand: "monster",
        volumeMl: 355,
        photoDataUrl: SECOND_PHOTO,
        photoPhash: "fedcba9876543210",
      }),
    );
    expect(offBrand.checkIn).toMatchObject({
      brand: "redbull",
      flavorId: "redbull-sugarfree",
      offBrand: true,
      volumeMl: 355,
    });
  });

  it("requires explicit override for non-can photos and attaches unverified badge", async () => {
    const { catalogService, checkInService } = buildServices();
    await catalogService.seedCanonicalCatalog();

    await expect(
      checkInService.createCheckIn(
        validInput({ visionDetectedCan: false, overrideUnverified: false }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const saved = await checkInService.createCheckIn(
      validInput({ visionDetectedCan: false, overrideUnverified: true }),
    );
    expect(saved.checkIn.unverified).toBe(true);
  });

  it("posts provisional Flavor Request immediately and upgrades on later merge", async () => {
    const { catalogService, checkInService, checkInRepo } = buildServices();
    await catalogService.seedCanonicalCatalog();

    const created = await checkInService.createCheckIn(
      validInput({
        flavorId: null,
        brand: "monster",
        flavorRequest: { name: "Ultra Yuzu KR", series: "Ultra" },
      }),
    );
    expect(created.checkIn.status).toBe("pending_flavor");
    expect(created.checkIn.requestedFlavorName).toBe("Ultra Yuzu KR");
    expect(created.flavorRequest?.status).toBe("pending");

    await catalogService.mergeFlavorRequest({
      requestId: created.flavorRequest?.id ?? "",
      targetFlavorId: "ultra-gold",
    });
    expect(checkInRepo.records[0]).toMatchObject({
      flavorId: "ultra-gold",
      status: "verified",
    });
  });

  it("rejects global duplicate photos across members by SHA-256 or perceptual pHash", async () => {
    const { catalogService, checkInService, checkInRepo } = buildServices();
    await catalogService.seedCanonicalCatalog();

    const otherUserBytes = new Uint8Array([9, 8, 7, 6]);
    const otherSha = await computeSha256Hex(otherUserBytes);
    await checkInRepo.createCheckIn({
      id: "ci-other",
      memberId: "u-another-member",
      brand: "monster",
      flavorId: "ultra-zero",
      requestedFlavorName: null,
      volumeMl: 473,
      rating: 4,
      priceCents: null,
      caption: "",
      photoPath: null,
      photoSha256: otherSha,
      photoPhash: "ffffffff00000000",
      exifCapturedAt: null,
      consumedAt: NOW,
      postedAt: NOW,
      retroactive: false,
      unverified: false,
      offBrand: false,
      status: "verified",
    });

    await expect(
      checkInService.createCheckIn(
        validInput({
          photoDataUrl: "data:image/jpeg;base64,CQgHBg==",
          photoPhash: "00000000ffffffff",
        }),
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_PHOTO", matchKind: "exact_sha256" });

    let phashError: unknown;
    try {
      await checkInService.createCheckIn(
        validInput({
          photoDataUrl: SECOND_PHOTO,
          photoPhash: "ffffffff00000007",
        }),
      );
    } catch (err) {
      phashError = err;
    }
    expect(phashError).toBeInstanceOf(DuplicatePhotoError);
    if (phashError instanceof DuplicatePhotoError) {
      expect(phashError.matchKind).toBe("perceptual_phash");
    }

    const fresh = await checkInService.createCheckIn(
      validInput({
        photoDataUrl: SECOND_PHOTO,
        photoPhash: "00000000ffffffff",
      }),
    );
    expect(fresh.checkIn.status).toBe("verified");
  });

  it("enforces 24h retroactive boundary for consumedAt and EXIF capture timestamps", async () => {
    const { catalogService, checkInService } = buildServices();
    await catalogService.seedCanonicalCatalog();

    const withinExif = await checkInService.createCheckIn(
      validInput({
        consumedAt: NOW,
        exifCapturedAt: addHours(NOW, -20 / 60),
        photoPhash: "1111222233334444",
      }),
    );
    expect(withinExif.checkIn.retroactive).toBe(true);

    await expect(
      checkInService.createCheckIn(
        validInput({
          consumedAt: addHours(NOW, -24.1),
          photoDataUrl: SECOND_PHOTO,
          photoPhash: "5555666677778888",
        }),
      ),
    ).rejects.toBeInstanceOf(RetroactiveWindowError);

    await expect(
      checkInService.createCheckIn(
        validInput({
          consumedAt: NOW,
          exifCapturedAt: addHours(NOW, -25),
          photoDataUrl: SECOND_PHOTO,
          photoPhash: "5555666677778888",
        }),
      ),
    ).rejects.toBeInstanceOf(RetroactiveWindowError);
  });

  it("sets pending_flavor when referencing a provisional flavorId and rejects merged flavors", async () => {
    const { catalogService, checkInService } = buildServices();
    await catalogService.seedCanonicalCatalog();
    const provisional = await catalogService.submitFlavorRequest({
      brand: "monster",
      name: "Ultra Pink Test",
      series: "Ultra",
    });

    const pendingCheckIn = await checkInService.createCheckIn(
      validInput({ flavorId: provisional.provisionalFlavor.id }),
    );
    expect(pendingCheckIn.checkIn.status).toBe("pending_flavor");

    await catalogService.mergeFlavorRequest({
      requestId: provisional.request.id,
      targetFlavorId: "ultra-zero",
    });
    await expect(
      checkInService.createCheckIn(
        validInput({
          flavorId: provisional.provisionalFlavor.id,
          photoDataUrl: SECOND_PHOTO,
          photoPhash: "2222333344445555",
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

import { describe, expect, it } from "vitest";
import { DuplicatePhotoError } from "@/application/errors";
import { SupabaseCatalogRepository } from "./catalog-repository";
import { SupabaseCheckInRepository } from "./check-in-repository";
import { SeededCatalogRepository } from "./in-memory-catalog";

describe("SupabaseCatalogRepository", () => {
  it("maps brands, canonical flavors, and atomic flavor requests cleanly", async () => {
    const repo = new SupabaseCatalogRepository({
      async listBrandRows() {
        return {
          data: [{ slug: "monster", name: "Monster Energy", is_primary_monster: true }],
          error: null,
        };
      },
      async listFlavorRows() {
        return {
          data: [
            {
              id: "ultra-zero",
              brand_slug: "monster",
              name: "Ultra Zero",
              series: "Ultra",
              default_volume_ml: 473,
              caffeine_mg: 150,
              sugar_g: 0,
              color_hex: "#E2E8F0",
              accent_hex: "#00D4FF",
              visual_cues: "White textured can",
              barcodes: ["070910000000"],
              catalog_status: "canonical",
            },
          ],
          error: null,
        };
      },
      async findFlavorRowById() {
        return { data: null, error: null };
      },
      async upsertBrands() {
        return { error: null };
      },
      async upsertFlavors() {
        return { error: null };
      },
      async createProvisionalEntryRpc(input) {
        return {
          data: {
            id: input.requestId,
            provisional_flavor_id: input.flavorId,
            submitted_by: "u-1",
            brand_slug: input.brand,
            requested_name: input.name,
            series: input.series,
            barcode: input.barcode,
            status: "pending",
            merged_into_flavor_id: null,
            created_at: "2026-11-18T21:00:00.000Z",
          },
          error: null,
        };
      },
      async findRequestById() {
        return { data: null, error: null };
      },
      async markMergedRpc() {
        return {
          data: {
            id: "req-1",
            provisional_flavor_id: "prov-x",
            submitted_by: "u-1",
            brand_slug: "monster",
            requested_name: "Test",
            series: "Ultra",
            barcode: null,
            status: "merged",
            merged_into_flavor_id: "ultra-zero",
            created_at: "2026-11-18T21:00:00.000Z",
            upgraded_count: 3,
          },
          error: null,
        };
      },
    });

    expect(await repo.listBrands()).toEqual([
      { slug: "monster", name: "Monster Energy", isPrimaryMonster: true },
    ]);
    const flavors = await repo.listFlavors();
    expect(flavors[0]).toMatchObject({
      id: "ultra-zero",
      barcode: "070910000000",
      barcodes: ["070910000000"],
      catalogStatus: "canonical",
    });
    const merged = await repo.markFlavorRequestMerged({
      requestId: "req-1",
      provisionalFlavorId: "prov-x",
      targetFlavorId: "ultra-zero",
    });
    expect(merged.upgradedCheckInsCount).toBe(3);
  });

  it("wraps repository database failures cleanly and updates in-memory merged flavors", async () => {
    const broken = new SupabaseCatalogRepository({
      async listBrandRows() {
        return { data: null, error: { message: "connection dropped" } };
      },
      async listFlavorRows() {
        return { data: null, error: { message: "connection dropped" } };
      },
      async findFlavorRowById() {
        return { data: null, error: { message: "timeout" } };
      },
      async upsertBrands() {
        return { error: null };
      },
      async upsertFlavors() {
        return { error: null };
      },
      async createProvisionalEntryRpc() {
        return { data: null, error: { message: "rls denied" } };
      },
      async findRequestById() {
        return { data: null, error: null };
      },
      async markMergedRpc() {
        return { data: null, error: null };
      },
    });
    await expect(broken.listBrands()).rejects.toThrow("Failed to load brands");

    const seeded = new SeededCatalogRepository();
    const entry = await seeded.createProvisionalEntry({
      flavor: {
        id: "prov-1",
        brand: "monster",
        name: "Temp Flavor",
        series: "Ultra",
        volumeMl: 473,
        caffeineMg: 150,
        sugarG: 0,
        color: "#A3E635",
        accent: "#00D4FF",
        barcode: "",
        barcodes: [],
        visualCues: "Provisional",
        catalogStatus: "provisional",
        globalCount: 0,
      },
      request: {
        id: "req-1",
        provisionalFlavorId: "prov-1",
        submittedBy: "u-1",
        brand: "monster",
        requestedName: "Temp Flavor",
        series: "Ultra",
        barcode: null,
        status: "pending",
        mergedIntoFlavorId: null,
        createdAt: "2026-11-18T21:00:00.000Z",
      },
    });
    await seeded.markFlavorRequestMerged({
      requestId: entry.request.id,
      provisionalFlavorId: entry.provisionalFlavor.id,
      targetFlavorId: "ultra-zero",
    });
    expect((await seeded.findFlavorById("prov-1"))?.catalogStatus).toBe("merged");
  });
});

describe("SupabaseCheckInRepository", () => {
  it("maps PostgreSQL 23505 photo_sha256 unique violation to DuplicatePhotoError", async () => {
    const repo = new SupabaseCheckInRepository({
      async listFingerprintRows() {
        return {
          data: [
            {
              id: "ci-1",
              photo_sha256: "a".repeat(64),
              photo_phash: "0".repeat(16),
            },
          ],
          error: null,
        };
      },
      async insertCheckIn() {
        return { data: null, error: { code: "23505", message: "duplicate photo_sha256" } };
      },
      async listByMemberRows() {
        return { data: [], error: null };
      },
      async listGlobalFlavorCountRows() {
        return {
          data: [
            { flavor_id: "ultra-zero", check_in_count: 14 },
            { flavor_id: "mango-loco", check_in_count: 9 },
          ],
          error: null,
        };
      },
      async updatePendingFlavorRows() {
        return { count: 2, error: null };
      },
    });

    expect(await repo.findAllPhotoFingerprints()).toEqual([
      { checkInId: "ci-1", sha256: "a".repeat(64), pHash: "0".repeat(16) },
    ]);
    expect(
      await repo.listGlobalFlavorCounts({
        window: "week",
        offBrand: false,
        nowIso: "2026-11-18T21:00:00.000Z",
      }),
    ).toEqual([
      { flavorId: "ultra-zero", count: 14 },
      { flavorId: "mango-loco", count: 9 },
    ]);

    await expect(
      repo.createCheckIn({
        id: "ci-new",
        memberId: "u-1",
        brand: "monster",
        flavorId: "ultra-zero",
        requestedFlavorName: null,
        volumeMl: 473,
        rating: 5,
        priceCents: null,
        caption: "",
        photoPath: "u-1/ci-new.jpg",
        photoSha256: "a".repeat(64),
        photoPhash: "0".repeat(16),
        exifCapturedAt: null,
        consumedAt: "2026-11-18T21:00:00.000Z",
        postedAt: "2026-11-18T21:00:00.000Z",
        retroactive: false,
        unverified: false,
        offBrand: false,
        status: "verified",
      }),
    ).rejects.toBeInstanceOf(DuplicatePhotoError);

    const errRepo = new SupabaseCheckInRepository({
      listFingerprintRows: async () => ({ data: [], error: null }),
      insertCheckIn: async () => ({ data: null, error: null }),
      listByMemberRows: async () => ({ data: [], error: null }),
      listGlobalFlavorCountRows: async () => ({
        data: null,
        error: { message: "rpc boom" },
      }),
      updatePendingFlavorRows: async () => ({ count: 0, error: null }),
    });
    await expect(
      errRepo.listGlobalFlavorCounts({
        window: "all",
        offBrand: false,
        nowIso: "2026-11-18T21:00:00Z",
      }),
    ).rejects.toThrow("Failed to list global flavor counts: rpc boom");

    const badRowRepo = new SupabaseCheckInRepository({
      listFingerprintRows: async () => ({ data: [], error: null }),
      insertCheckIn: async () => ({ data: null, error: null }),
      listByMemberRows: async () => ({ data: [], error: null }),
      listGlobalFlavorCountRows: async () => ({
        data: [{ flavor_id: "ultra-zero", check_in_count: "not-a-number" }],
        error: null,
      }),
      updatePendingFlavorRows: async () => ({ count: 0, error: null }),
    });
    await expect(
      badRowRepo.listGlobalFlavorCounts({
        window: "all",
        offBrand: false,
        nowIso: "2026-11-18T21:00:00Z",
      }),
    ).rejects.toThrow();
  });
});

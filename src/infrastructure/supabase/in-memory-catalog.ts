import type {
  CatalogRepository,
  CatalogSeedPayload,
  CheckInRepository,
  MergedFlavorRequestOutcome,
} from "@/application/ports";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";
import type { FlavorCount } from "@/domain/stats";
import type {
  Brand,
  CatalogFlavorRequest,
  Flavor,
  PhotoFingerprint,
  StoredCheckIn,
} from "@/types/domain";

/** Read-only seeded catalog repository used when Supabase env vars are absent. */
export class SeededCatalogRepository implements CatalogRepository {
  private readonly brands = new Map<Brand["slug"], Brand>();
  private readonly flavors = new Map<string, Flavor>();
  private readonly requests = new Map<string, CatalogFlavorRequest>();

  public constructor() {
    const seed = buildCanonicalCatalogSeed();
    for (const b of seed.brands) this.brands.set(b.slug, b);
    for (const f of seed.flavors) this.flavors.set(f.id, f);
  }

  public async listBrands(): Promise<readonly Brand[]> {
    return [...this.brands.values()];
  }

  public async listFlavors(): Promise<readonly Flavor[]> {
    return [...this.flavors.values()];
  }

  public async findFlavorById(id: string): Promise<Flavor | null> {
    return this.flavors.get(id) ?? null;
  }

  public async upsertCanonicalSeed(seed: CatalogSeedPayload): Promise<void> {
    for (const b of seed.brands) this.brands.set(b.slug, b);
    for (const f of seed.flavors) this.flavors.set(f.id, f);
  }

  public async createProvisionalEntry(input: {
    readonly flavor: Flavor;
    readonly request: CatalogFlavorRequest;
  }): Promise<{ readonly provisionalFlavor: Flavor; readonly request: CatalogFlavorRequest }> {
    this.flavors.set(input.flavor.id, input.flavor);
    this.requests.set(input.request.id, input.request);
    return { provisionalFlavor: input.flavor, request: input.request };
  }

  public async findFlavorRequestById(id: string): Promise<CatalogFlavorRequest | null> {
    return this.requests.get(id) ?? null;
  }

  public async markFlavorRequestMerged(input: {
    readonly requestId: string;
    readonly provisionalFlavorId: string;
    readonly targetFlavorId: string;
  }): Promise<MergedFlavorRequestOutcome> {
    const existing = this.requests.get(input.requestId);
    if (existing === undefined) throw new Error("Flavor request not found");
    const provisional = this.flavors.get(input.provisionalFlavorId);
    if (provisional !== undefined) {
      this.flavors.set(provisional.id, { ...provisional, catalogStatus: "merged" });
    }
    const updated: CatalogFlavorRequest = {
      ...existing,
      status: "merged",
      mergedIntoFlavorId: input.targetFlavorId,
    };
    this.requests.set(updated.id, updated);
    return { request: updated };
  }
}

/** No-op read-only Check-In repository paired with fallback public CatalogService. */
export class EmptyCheckInRepository implements CheckInRepository {
  public async findAllPhotoFingerprints(): Promise<readonly PhotoFingerprint[]> {
    return [];
  }
  public async createCheckIn(record: StoredCheckIn): Promise<StoredCheckIn> {
    return record;
  }
  public async listByMember(): Promise<readonly StoredCheckIn[]> {
    return [];
  }
  public async listGlobalFlavorCounts(): Promise<readonly FlavorCount[]> {
    return [];
  }
  public async reassignFlavorForPendingCheckIns(): Promise<number> {
    return 0;
  }
}

import type { AuthUser } from "@/domain/auth";
import type { ImageMimeType } from "@/domain/image-fingerprint";
import { localFlavorCounts, type FlavorCount } from "@/domain/stats";
import type { VisionDetection } from "@/domain/vision";
import type {
  Brand,
  CatalogFlavorRequest,
  Flavor,
  Member,
  PhotoFingerprint,
  StoredCheckIn,
  TimeWindow,
} from "@/types/domain";
import type {
  AuthSessionGateway,
  CatalogRepository,
  CatalogSeedPayload,
  CheckInRepository,
  Clock,
  IdGenerator,
  MemberProfileRepository,
  MergedFlavorRequestOutcome,
  PhotoStorageGateway,
  VisionAnalyzeInput,
  VisionGateway,
} from "./ports";

export const SAMPLE_AUTH_USER: AuthUser = {
  id: "a1b2c3d4-1111-2222-3333-444455556666",
  email: "rafa@example.com",
  suggestedName: "Rafa",
  avatarUrl: null,
};

export class FakeMemberProfileRepository implements MemberProfileRepository {
  public readonly profiles = new Map<string, Member>();

  public async findById(id: string): Promise<Member | null> {
    return this.profiles.get(id) ?? null;
  }
  public async upsert(member: Member): Promise<Member> {
    this.profiles.set(member.id, member);
    return member;
  }
}

export class FakeAuthGateway implements AuthSessionGateway {
  public constructor(private readonly user: AuthUser | null) {}
  public async getCurrentUser(): Promise<AuthUser | null> {
    return this.user;
  }
}

export class FixedClock implements Clock {
  public constructor(private readonly iso: string) {}
  public nowIso(): string {
    return this.iso;
  }
}

export class SequentialIds implements IdGenerator {
  private seq = 0;
  public nextId(): string {
    this.seq += 1;
    return `id-${this.seq}`;
  }
}

export class FakeVisionGateway implements VisionGateway {
  public lastPrompt = "";
  public constructor(private readonly response: VisionDetection) {}
  public async analyzeCanPhoto(input: VisionAnalyzeInput): Promise<VisionDetection> {
    this.lastPrompt = input.catalogPrompt;
    return this.response;
  }
}

export class FakeCatalogRepository implements CatalogRepository {
  public readonly brands = new Map<Brand["slug"], Brand>();
  public readonly flavors = new Map<string, Flavor>();
  public readonly requests = new Map<string, CatalogFlavorRequest>();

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
    const flavor = this.flavors.get(input.provisionalFlavorId);
    if (flavor !== undefined) this.flavors.set(flavor.id, { ...flavor, catalogStatus: "merged" });
    const req = this.requests.get(input.requestId);
    if (req === undefined) throw new Error("Missing request");
    const updated: CatalogFlavorRequest = {
      ...req,
      status: "merged",
      mergedIntoFlavorId: input.targetFlavorId,
    };
    this.requests.set(req.id, updated);
    return { request: updated };
  }
}

export class FakePhotoStorageGateway implements PhotoStorageGateway {
  public readonly uploads: {
    readonly memberId: string;
    readonly checkInId: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  }[] = [];

  public async uploadCheckInPhoto(input: {
    readonly memberId: string;
    readonly checkInId: string;
    readonly mimeType: ImageMimeType;
    readonly bytes: Uint8Array;
  }): Promise<string | null> {
    this.uploads.push(input);
    return `${input.memberId}/${input.checkInId}.jpg`;
  }

  public async createSignedPhotoUrls(
    paths: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    return new Map(paths.map((p) => [p, `https://signed.local/${p}`]));
  }
}

export class FakeCheckInRepository implements CheckInRepository {
  public readonly records: StoredCheckIn[] = [];

  public async findAllPhotoFingerprints(): Promise<readonly PhotoFingerprint[]> {
    return this.records.map((r) => ({
      checkInId: r.id,
      sha256: r.photoSha256,
      pHash: r.photoPhash,
    }));
  }
  public async createCheckIn(record: StoredCheckIn): Promise<StoredCheckIn> {
    this.records.push(record);
    return record;
  }
  public async listByMember(memberId: string): Promise<readonly StoredCheckIn[]> {
    return this.records.filter((r) => r.memberId === memberId);
  }
  public async listGlobalFlavorCounts(input: {
    readonly window: TimeWindow;
    readonly offBrand: boolean;
    readonly nowIso: string;
  }): Promise<readonly FlavorCount[]> {
    return localFlavorCounts(this.records, input);
  }
  public async reassignFlavorForPendingCheckIns(input: {
    readonly fromFlavorId: string;
    readonly toFlavor: Flavor;
  }): Promise<number> {
    let count = 0;
    for (let i = 0; i < this.records.length; i += 1) {
      const r = this.records[i];
      if (r !== undefined && r.flavorId === input.fromFlavorId && r.status === "pending_flavor") {
        this.records[i] = {
          ...r,
          flavorId: input.toFlavor.id,
          brand: input.toFlavor.brand,
          offBrand: input.toFlavor.brand !== "monster",
          status: "verified",
        };
        count += 1;
      }
    }
    return count;
  }
}

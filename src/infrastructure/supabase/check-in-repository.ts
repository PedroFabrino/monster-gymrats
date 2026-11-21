import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DuplicatePhotoError } from "@/application/errors";
import type { CheckInRepository } from "@/application/ports";
import { BrandIdSchema, CanSizeMlSchema } from "@/domain/check-in";
import type { FlavorCount } from "@/domain/stats";
import type { Flavor, PhotoFingerprint, StoredCheckIn, TimeWindow } from "@/types/domain";

const GlobalCountRowSchema = z.object({
  flavor_id: z.string(),
  check_in_count: z.coerce.number().int().min(0),
});

const CheckInStatusSchema = z.enum(["verified", "pending_flavor", "voided"]);

const FingerprintRowSchema = z.object({
  id: z.string(),
  photo_sha256: z.string(),
  photo_phash: z.string(),
});

const CheckInRowSchema = z.object({
  id: z.string(),
  member_id: z.string(),
  brand_slug: BrandIdSchema,
  flavor_id: z.string(),
  requested_flavor_name: z.string().nullable(),
  volume_ml: CanSizeMlSchema,
  rating: z.number().nullable(),
  price_cents: z.number().nullable(),
  caption: z.string(),
  photo_path: z.string().nullable(),
  photo_sha256: z.string(),
  photo_phash: z.string(),
  exif_captured_at: z.string().nullable(),
  consumed_at: z.string(),
  posted_at: z.string(),
  retroactive: z.boolean(),
  unverified: z.boolean(),
  off_brand: z.boolean(),
  status: CheckInStatusSchema,
});

export interface CheckInRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

export interface CheckInTableStore {
  listFingerprintRows(): Promise<CheckInRowResult>;
  insertCheckIn(row: Readonly<Record<string, unknown>>): Promise<CheckInRowResult>;
  listByMemberRows(memberId: string): Promise<CheckInRowResult>;
  listGlobalFlavorCountRows(input: {
    readonly window: TimeWindow;
    readonly offBrand: boolean;
  }): Promise<CheckInRowResult>;
  updatePendingFlavorRows(input: {
    readonly fromFlavorId: string;
    readonly toFlavorId: string;
    readonly toBrandSlug: string;
    readonly offBrand: boolean;
  }): Promise<{
    readonly count: number | null;
    readonly error: { readonly message: string } | null;
  }>;
}

export function rowToStoredCheckIn(raw: unknown): StoredCheckIn {
  const row = CheckInRowSchema.parse(raw);
  return {
    id: row.id,
    memberId: row.member_id,
    brand: row.brand_slug,
    flavorId: row.flavor_id,
    requestedFlavorName: row.requested_flavor_name,
    volumeMl: row.volume_ml,
    rating: row.rating,
    priceCents: row.price_cents,
    caption: row.caption,
    photoPath: row.photo_path,
    photoSha256: row.photo_sha256,
    photoPhash: row.photo_phash,
    exifCapturedAt: row.exif_captured_at,
    consumedAt: row.consumed_at,
    postedAt: row.posted_at,
    retroactive: row.retroactive,
    unverified: row.unverified,
    offBrand: row.off_brand,
    status: row.status,
  };
}

export const CHECK_IN_COLS =
  "id, member_id, brand_slug, flavor_id, requested_flavor_name, volume_ml, rating, price_cents, caption, photo_path, photo_sha256, photo_phash, exif_captured_at, consumed_at, posted_at, retroactive, unverified, off_brand, status";

/** Wraps a SupabaseClient in a narrow CheckInTableStore boundary. */
export function createSupabaseCheckInTableStore(client: SupabaseClient): CheckInTableStore {
  return {
    listFingerprintRows: () => Promise.resolve(client.rpc("list_global_photo_fingerprints")),
    insertCheckIn: (row) =>
      Promise.resolve(client.from("check_ins").insert(row).select(CHECK_IN_COLS).single()),
    listByMemberRows: (memberId) =>
      Promise.resolve(
        client
          .from("check_ins")
          .select(CHECK_IN_COLS)
          .eq("member_id", memberId)
          .order("posted_at", { ascending: false }),
      ),
    listGlobalFlavorCountRows: (input) =>
      Promise.resolve(
        client.rpc("list_global_flavor_counts", {
          p_window: input.window,
          p_off_brand: input.offBrand,
        }),
      ),
    updatePendingFlavorRows: (input) =>
      Promise.resolve(
        client
          .from("check_ins")
          .update(
            {
              flavor_id: input.toFlavorId,
              brand_slug: input.toBrandSlug,
              off_brand: input.offBrand,
              status: "verified",
            },
            { count: "exact" },
          )
          .eq("flavor_id", input.fromFlavorId)
          .eq("status", "pending_flavor"),
      ),
  };
}

/** Supabase-backed repository for persistent Check-Ins and global photo fingerprints. */
export class SupabaseCheckInRepository implements CheckInRepository {
  public constructor(private readonly store: CheckInTableStore) {}

  public async findAllPhotoFingerprints(): Promise<readonly PhotoFingerprint[]> {
    const { data, error } = await this.store.listFingerprintRows();
    if (error !== null) throw new Error(`Failed to load photo fingerprints: ${error.message}`);
    return z
      .array(FingerprintRowSchema)
      .parse(data)
      .map((row) => ({
        checkInId: row.id,
        sha256: row.photo_sha256,
        pHash: row.photo_phash,
      }));
  }

  public async createCheckIn(record: StoredCheckIn): Promise<StoredCheckIn> {
    const { data, error } = await this.store.insertCheckIn({
      id: record.id,
      member_id: record.memberId,
      brand_slug: record.brand,
      flavor_id: record.flavorId,
      requested_flavor_name: record.requestedFlavorName,
      volume_ml: record.volumeMl,
      rating: record.rating,
      price_cents: record.priceCents,
      caption: record.caption,
      photo_path: record.photoPath,
      photo_sha256: record.photoSha256,
      photo_phash: record.photoPhash,
      exif_captured_at: record.exifCapturedAt,
      consumed_at: record.consumedAt,
      posted_at: record.postedAt,
      retroactive: record.retroactive,
      unverified: record.unverified,
      off_brand: record.offBrand,
      status: record.status,
    });
    if (error !== null) {
      if (error.code === "23505") {
        throw new DuplicatePhotoError("exact_sha256", "existing");
      }
      throw new Error(`Failed to persist Check-In: ${error.message}`);
    }
    return rowToStoredCheckIn(data);
  }

  public async listByMember(memberId: string): Promise<readonly StoredCheckIn[]> {
    const { data, error } = await this.store.listByMemberRows(memberId);
    if (error !== null) throw new Error(`Failed to list Check-Ins: ${error.message}`);
    return z.array(z.unknown()).parse(data).map(rowToStoredCheckIn);
  }

  public async listGlobalFlavorCounts(input: {
    readonly window: TimeWindow;
    readonly offBrand: boolean;
    readonly nowIso: string;
  }): Promise<readonly FlavorCount[]> {
    const { data, error } = await this.store.listGlobalFlavorCountRows({
      window: input.window,
      offBrand: input.offBrand,
    });
    if (error !== null) throw new Error(`Failed to list global flavor counts: ${error.message}`);
    return z
      .array(GlobalCountRowSchema)
      .parse(data)
      .map((row) => ({ flavorId: row.flavor_id, count: row.check_in_count }));
  }

  public async reassignFlavorForPendingCheckIns(input: {
    readonly fromFlavorId: string;
    readonly toFlavor: Flavor;
  }): Promise<number> {
    const { count, error } = await this.store.updatePendingFlavorRows({
      fromFlavorId: input.fromFlavorId,
      toFlavorId: input.toFlavor.id,
      toBrandSlug: input.toFlavor.brand,
      offBrand: input.toFlavor.brand !== "monster",
    });
    if (error !== null) throw new Error(`Failed to reassign Check-In flavors: ${error.message}`);
    return count ?? 0;
  }
}

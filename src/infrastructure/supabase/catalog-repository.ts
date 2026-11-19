import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type {
  CatalogRepository,
  CatalogSeedPayload,
  MergedFlavorRequestOutcome,
} from "@/application/ports";
import { BrandIdSchema, CanSizeMlSchema, FlavorSeriesSchema } from "@/domain/check-in";
import type { Brand, CatalogFlavorRequest, Flavor } from "@/types/domain";

const CatalogStatusSchema = z.enum(["canonical", "provisional", "merged", "rejected"]);
const RequestStatusSchema = z.enum(["pending", "merged", "rejected"]);

const BrandRowSchema = z.object({
  slug: BrandIdSchema,
  name: z.string(),
  is_primary_monster: z.boolean(),
});

const FlavorRowSchema = z.object({
  id: z.string(),
  brand_slug: BrandIdSchema,
  name: z.string(),
  series: FlavorSeriesSchema,
  default_volume_ml: CanSizeMlSchema,
  caffeine_mg: z.number(),
  sugar_g: z.number(),
  color_hex: z.string(),
  accent_hex: z.string(),
  visual_cues: z.string(),
  barcodes: z.array(z.string()),
  catalog_status: CatalogStatusSchema,
});

const FlavorRequestRowSchema = z.object({
  id: z.string(),
  provisional_flavor_id: z.string(),
  submitted_by: z.string(),
  brand_slug: BrandIdSchema,
  requested_name: z.string(),
  series: FlavorSeriesSchema,
  barcode: z.string().nullable(),
  status: RequestStatusSchema,
  merged_into_flavor_id: z.string().nullable(),
  created_at: z.string(),
});

const MergedFlavorRequestRowSchema = FlavorRequestRowSchema.extend({
  upgraded_count: z.number().int().min(0).optional(),
});

export interface QueryListResult {
  readonly data: unknown;
  readonly error: { readonly message: string } | null;
}

export interface ProvisionalRpcInput {
  readonly flavorId: string;
  readonly requestId: string;
  readonly brand: string;
  readonly name: string;
  readonly series: string;
  readonly barcode: string | null;
  readonly accentHex: string;
}

export interface CatalogTableStore {
  listBrandRows(): Promise<QueryListResult>;
  listFlavorRows(): Promise<QueryListResult>;
  findFlavorRowById(id: string): Promise<QueryListResult>;
  upsertBrands(
    rows: readonly Readonly<Record<string, unknown>>[],
  ): Promise<{ readonly error: { readonly message: string } | null }>;
  upsertFlavors(
    rows: readonly Readonly<Record<string, unknown>>[],
  ): Promise<{ readonly error: { readonly message: string } | null }>;
  createProvisionalEntryRpc(input: ProvisionalRpcInput): Promise<QueryListResult>;
  findRequestById(id: string): Promise<QueryListResult>;
  markMergedRpc(input: {
    readonly requestId: string;
    readonly targetFlavorId: string;
  }): Promise<QueryListResult>;
}

function rowToFlavor(raw: unknown): Flavor {
  const row = FlavorRowSchema.parse(raw);
  return {
    id: row.id,
    brand: row.brand_slug,
    name: row.name,
    series: row.series,
    volumeMl: row.default_volume_ml,
    caffeineMg: row.caffeine_mg,
    sugarG: row.sugar_g,
    color: row.color_hex,
    accent: row.accent_hex,
    barcode: row.barcodes[0] ?? "",
    barcodes: row.barcodes,
    visualCues: row.visual_cues,
    catalogStatus: row.catalog_status,
    globalCount: 0,
  };
}

function flavorToRow(flavor: Flavor): Readonly<Record<string, unknown>> {
  return {
    id: flavor.id,
    brand_slug: flavor.brand,
    name: flavor.name,
    series: flavor.series,
    default_volume_ml: flavor.volumeMl,
    caffeine_mg: flavor.caffeineMg,
    sugar_g: flavor.sugarG,
    color_hex: flavor.color,
    accent_hex: flavor.accent,
    visual_cues: flavor.visualCues,
    barcodes: flavor.barcodes,
    catalog_status: flavor.catalogStatus,
  };
}

function rowToRequest(raw: unknown): CatalogFlavorRequest {
  const row = FlavorRequestRowSchema.parse(raw);
  return {
    id: row.id,
    provisionalFlavorId: row.provisional_flavor_id,
    submittedBy: row.submitted_by,
    brand: row.brand_slug,
    requestedName: row.requested_name,
    series: row.series,
    barcode: row.barcode,
    status: row.status,
    mergedIntoFlavorId: row.merged_into_flavor_id,
    createdAt: row.created_at,
  };
}

const FLAVOR_COLS =
  "id, brand_slug, name, series, default_volume_ml, caffeine_mg, sugar_g, color_hex, accent_hex, visual_cues, barcodes, catalog_status";
const REQUEST_COLS =
  "id, provisional_flavor_id, submitted_by, brand_slug, requested_name, series, barcode, status, merged_into_flavor_id, created_at";

/** Wraps a SupabaseClient in a narrow CatalogTableStore boundary. */
export function createSupabaseCatalogTableStore(client: SupabaseClient): CatalogTableStore {
  return {
    listBrandRows: () =>
      Promise.resolve(client.from("brands").select("slug, name, is_primary_monster")),
    listFlavorRows: () => Promise.resolve(client.from("flavors").select(FLAVOR_COLS)),
    findFlavorRowById: (id) =>
      Promise.resolve(client.from("flavors").select(FLAVOR_COLS).eq("id", id).maybeSingle()),
    upsertBrands: (rows) =>
      Promise.resolve(client.from("brands").upsert(rows, { onConflict: "slug" })),
    upsertFlavors: (rows) =>
      Promise.resolve(client.from("flavors").upsert(rows, { onConflict: "id" })),
    createProvisionalEntryRpc: (input) =>
      Promise.resolve(
        client
          .rpc("create_provisional_flavor_request", {
            p_flavor_id: input.flavorId,
            p_request_id: input.requestId,
            p_brand_slug: input.brand,
            p_name: input.name,
            p_series: input.series,
            p_barcode: input.barcode,
            p_accent_hex: input.accentHex,
          })
          .single(),
      ),
    findRequestById: (id) =>
      Promise.resolve(
        client.from("flavor_requests").select(REQUEST_COLS).eq("id", id).maybeSingle(),
      ),
    markMergedRpc: (input) =>
      Promise.resolve(
        client
          .rpc("merge_flavor_request", {
            p_request_id: input.requestId,
            p_target_flavor_id: input.targetFlavorId,
          })
          .single(),
      ),
  };
}

/** Supabase-backed repository for canonical Brands, Flavors, and Flavor Requests. */
export class SupabaseCatalogRepository implements CatalogRepository {
  public constructor(private readonly store: CatalogTableStore) {}

  public async listBrands(): Promise<readonly Brand[]> {
    const { data, error } = await this.store.listBrandRows();
    if (error !== null) throw new Error(`Failed to load brands: ${error.message}`);
    return z
      .array(BrandRowSchema)
      .parse(data)
      .map((row) => ({
        slug: row.slug,
        name: row.name,
        isPrimaryMonster: row.is_primary_monster,
      }));
  }

  public async listFlavors(): Promise<readonly Flavor[]> {
    const { data, error } = await this.store.listFlavorRows();
    if (error !== null) throw new Error(`Failed to load flavors: ${error.message}`);
    return z.array(z.unknown()).parse(data).map(rowToFlavor);
  }

  public async findFlavorById(id: string): Promise<Flavor | null> {
    const { data, error } = await this.store.findFlavorRowById(id);
    if (error !== null) throw new Error(`Failed to load flavor: ${error.message}`);
    return data === null ? null : rowToFlavor(data);
  }

  public async upsertCanonicalSeed(seed: CatalogSeedPayload): Promise<void> {
    const bRes = await this.store.upsertBrands(
      seed.brands.map((b) => ({
        slug: b.slug,
        name: b.name,
        is_primary_monster: b.isPrimaryMonster,
      })),
    );
    if (bRes.error !== null) throw new Error(`Failed to seed brands: ${bRes.error.message}`);
    const fRes = await this.store.upsertFlavors(seed.flavors.map(flavorToRow));
    if (fRes.error !== null) throw new Error(`Failed to seed flavors: ${fRes.error.message}`);
  }

  public async createProvisionalEntry(input: {
    readonly flavor: Flavor;
    readonly request: CatalogFlavorRequest;
  }): Promise<{ readonly provisionalFlavor: Flavor; readonly request: CatalogFlavorRequest }> {
    const { data, error } = await this.store.createProvisionalEntryRpc({
      flavorId: input.flavor.id,
      requestId: input.request.id,
      brand: input.flavor.brand,
      name: input.flavor.name,
      series: input.flavor.series,
      barcode: input.request.barcode,
      accentHex: input.flavor.accent,
    });
    if (error !== null) throw new Error(`Failed to create provisional flavor: ${error.message}`);
    const request = rowToRequest(data);
    return {
      provisionalFlavor: { ...input.flavor, id: request.provisionalFlavorId },
      request,
    };
  }

  public async findFlavorRequestById(id: string): Promise<CatalogFlavorRequest | null> {
    const { data, error } = await this.store.findRequestById(id);
    if (error !== null) throw new Error(`Failed to fetch flavor request: ${error.message}`);
    return data === null ? null : rowToRequest(data);
  }

  public async markFlavorRequestMerged(input: {
    readonly requestId: string;
    readonly provisionalFlavorId: string;
    readonly targetFlavorId: string;
  }): Promise<MergedFlavorRequestOutcome> {
    const { data, error } = await this.store.markMergedRpc({
      requestId: input.requestId,
      targetFlavorId: input.targetFlavorId,
    });
    if (error !== null) throw new Error(`Failed to merge flavor request: ${error.message}`);
    const row = MergedFlavorRequestRowSchema.parse(data);
    const request = rowToRequest(row);
    return row.upgraded_count === undefined
      ? { request }
      : { request, upgradedCheckInsCount: row.upgraded_count };
  }
}

import { CANONICAL_BRANDS, FLAVORS } from "@/data/flavors";
import type { Brand, Flavor } from "@/types/domain";

export interface CanonicalCatalogSeed {
  readonly brands: readonly Brand[];
  readonly flavors: readonly Flavor[];
}

/** Builds the deterministic canonical Brand and Flavor catalog seed. */
export function buildCanonicalCatalogSeed(): CanonicalCatalogSeed {
  return {
    brands: CANONICAL_BRANDS,
    flavors: FLAVORS.filter((f) => f.catalogStatus === "canonical"),
  };
}

/** Formats canonical catalog flavors into compact prompt context for Vision matching. */
export function formatCatalogForVisionPrompt(flavors: readonly Flavor[]): string {
  return flavors
    .filter((f) => f.catalogStatus === "canonical")
    .map((f) => `${f.id} | ${f.brand} | ${f.series} | ${f.name} | ${f.visualCues}`)
    .join("\n");
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlTextArray(values: readonly string[]): string {
  if (values.length === 0) return "array[]::text[]";
  return `array[${values.map(sqlString).join(", ")}]`;
}

function brandInsertRow(brand: Brand): string {
  return `(${sqlString(brand.slug)}, ${sqlString(brand.name)}, ${brand.isPrimaryMonster})`;
}

function flavorInsertRow(flavor: Flavor): string {
  const cols = [
    sqlString(flavor.id),
    sqlString(flavor.brand),
    sqlString(flavor.name),
    sqlString(flavor.series),
    String(flavor.volumeMl),
    String(flavor.caffeineMg),
    String(flavor.sugarG),
    sqlString(flavor.color),
    sqlString(flavor.accent),
    sqlString(flavor.visualCues),
    sqlTextArray(flavor.barcodes),
    sqlString(flavor.catalogStatus),
  ];
  return `(${cols.join(", ")})`;
}

/** Formats an idempotent PostgreSQL seed script for canonical Brands and Flavors. */
export function formatCatalogSeedSql(seed: CanonicalCatalogSeed): string {
  const brandValues = seed.brands.map(brandInsertRow).join(",\n  ");
  const flavorValues = seed.flavors.map(flavorInsertRow).join(",\n  ");
  return [
    "-- Idempotent canonical Brand and Flavor catalog seed (generated from src/domain/catalog-seed.ts)",
    "insert into public.brands (slug, name, is_primary_monster) values",
    `  ${brandValues}`,
    "on conflict (slug) do update set",
    "  name = excluded.name,",
    "  is_primary_monster = excluded.is_primary_monster;",
    "",
    "insert into public.flavors (",
    "  id, brand_slug, name, series, default_volume_ml, caffeine_mg, sugar_g,",
    "  color_hex, accent_hex, visual_cues, barcodes, catalog_status",
    ") values",
    `  ${flavorValues}`,
    "on conflict (id) do update set",
    "  brand_slug = excluded.brand_slug,",
    "  name = excluded.name,",
    "  series = excluded.series,",
    "  default_volume_ml = excluded.default_volume_ml,",
    "  caffeine_mg = excluded.caffeine_mg,",
    "  sugar_g = excluded.sugar_g,",
    "  color_hex = excluded.color_hex,",
    "  accent_hex = excluded.accent_hex,",
    "  visual_cues = excluded.visual_cues,",
    "  barcodes = excluded.barcodes,",
    "  catalog_status = excluded.catalog_status;",
    "",
  ].join("\n");
}

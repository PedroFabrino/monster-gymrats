import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCanonicalCatalogSeed,
  formatCatalogForVisionPrompt,
  formatCatalogSeedSql,
} from "./catalog-seed";

const MONSTER_SERIES = ["Original", "Ultra", "Juice", "Rehab", "Java", "Reserve", "Nitro"] as const;

describe("buildCanonicalCatalogSeed", () => {
  it("seeds canonical Monster and off-brand Brands cleanly and deterministically", () => {
    const first = buildCanonicalCatalogSeed();
    const second = buildCanonicalCatalogSeed();
    expect(first).toEqual(second);

    expect(first.brands.map((b) => b.slug)).toEqual(["monster", "redbull", "reign"]);
    expect(first.brands.find((b) => b.slug === "monster")?.isPrimaryMonster).toBe(true);
    expect(first.brands.find((b) => b.slug === "redbull")?.isPrimaryMonster).toBe(false);
  });

  it("populates 60+ canonical Monster flavors across every Monster Flavor Series and starter off-brands", () => {
    const { flavors } = buildCanonicalCatalogSeed();
    const monster = flavors.filter((f) => f.brand === "monster");
    const offBrand = flavors.filter((f) => f.brand !== "monster");

    expect(monster.length).toBeGreaterThanOrEqual(60);
    expect(offBrand.length).toBeGreaterThanOrEqual(3);

    for (const series of MONSTER_SERIES) {
      expect(
        monster.some((f) => f.series === series),
        `series ${series}`,
      ).toBe(true);
    }

    const ids = new Set(flavors.map((f) => f.id));
    expect(ids.size).toBe(flavors.length);

    const barcodes = new Set(flavors.flatMap((f) => f.barcodes));
    expect(barcodes.size).toBe(flavors.length);

    for (const flavor of flavors) {
      expect(flavor.catalogStatus).toBe("canonical");
      expect(flavor.barcodes.length).toBeGreaterThanOrEqual(1);
      expect(flavor.visualCues.length).toBeGreaterThan(10);
    }
  });
});

describe("formatCatalogForVisionPrompt", () => {
  it("includes flavor IDs, brands, and visual cues for canonical flavors", () => {
    const { flavors } = buildCanonicalCatalogSeed();
    const summary = formatCatalogForVisionPrompt(flavors);
    expect(summary).toContain("ultra-zero");
    expect(summary).toContain("redbull-original");
    expect(summary).toContain("monster");
  });

  it("matches generated supabase/seed.sql verbatim", () => {
    const expectedSql = formatCatalogSeedSql(buildCanonicalCatalogSeed());
    const diskSql = readFileSync(resolve(process.cwd(), "supabase/seed.sql"), "utf8");
    expect(diskSql).toBe(expectedSql);
  });
});

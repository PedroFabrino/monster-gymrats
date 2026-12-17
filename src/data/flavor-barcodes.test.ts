import { describe, expect, it } from "vitest";
import { MONSTER_FLAVOR_BARCODES } from "./flavor-barcodes";
import { FLAVORS } from "./flavors";

function hasValidUpcCheckDigit(code: string): boolean {
  if (!/^\d{12}$/.test(code)) return false;
  const digits = [...code].map(Number);
  const sum = digits
    .slice(0, 11)
    .reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[11];
}

describe("catalog barcodes", () => {
  it("only references flavors that exist in the catalog", () => {
    const ids = new Set(FLAVORS.map((f) => f.id));
    for (const id of Object.keys(MONSTER_FLAVOR_BARCODES)) expect(ids.has(id)).toBe(true);
  });

  it("uses valid 12-digit UPC-A codes with the Monster 070847 prefix", () => {
    const RETAILER_PACK_CODES = new Set(["773821416168"]);
    for (const codes of Object.values(MONSTER_FLAVOR_BARCODES)) {
      for (const code of codes) {
        expect(hasValidUpcCheckDigit(code)).toBe(true);
        expect(code.startsWith("070847") || RETAILER_PACK_CODES.has(code)).toBe(true);
      }
    }
  });

  it("covers every product listed on the source page except the variety pack", () => {
    const all = new Set(Object.values(MONSTER_FLAVOR_BARCODES).flat());
    expect(all.size).toBe(44);
    expect(all.has("070847896005")).toBe(false);
  });

  it("assigns no barcode to more than one flavor", () => {
    const seen = new Map<string, string>();
    for (const flavor of FLAVORS) {
      for (const code of flavor.barcodes) {
        expect(seen.get(code)).toBeUndefined();
        seen.set(code, flavor.id);
      }
    }
  });

  it("keeps barcode as the first alias and empty when a flavor has none", () => {
    for (const flavor of FLAVORS) expect(flavor.barcode).toBe(flavor.barcodes[0] ?? "");
    expect(FLAVORS.find((f) => f.id === "mango-loco")?.barcodes).toEqual([]);
    expect(FLAVORS.find((f) => f.id === "ultra-zero")?.barcodes[0]).toBe("070847012474");
  });
});

import { describe, expect, it } from "vitest";
import { FLAVORS, MONSTER_FLAVORS } from "./flavors";

function find(id: string) {
  const flavor = FLAVORS.find((f) => f.id === id);
  if (!flavor) throw new Error(`missing flavor ${id}`);
  return flavor;
}

describe("flavors catalog", () => {
  it("assigns can volumes", () => {
    expect(find("maxx-super-dry").volumeMl).toBe(355);
    expect(find("nitro-super-dry").volumeMl).toBe(500);
    expect(find("ultra-zero").volumeMl).toBe(473);
  });

  it("keeps every Monster volume in the allowed set", () => {
    for (const flavor of MONSTER_FLAVORS) {
      expect([355, 473, 500, 710]).toContain(flavor.volumeMl);
    }
  });

  it("distinguishes absolutely-zero visual cues from ultra-zero", () => {
    const absolutely = find("absolutely-zero").visualCues;
    expect(absolutely).toContain("Absolutely Zero");
    expect(absolutely).not.toBe(find("ultra-zero").visualCues);
  });

  it("gives java-coffee-energy a different color from java-mean-bean", () => {
    expect(find("java-coffee-energy").color).not.toBe(find("java-mean-bean").color);
  });
});

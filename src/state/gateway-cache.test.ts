import { describe, expect, it } from "vitest";
import { createGatewayCache, mergeSettled } from "./gateway-cache";

const ok = (key: string, data: number) => ({ key, outcome: { ok: true as const, data } });
const err = (key: string) => ({ key, outcome: { ok: false as const, message: "boom" } });

type Settled = ReturnType<typeof ok> | ReturnType<typeof err>;

describe("mergeSettled", () => {
  it("adopts a successful next outcome", () => {
    expect(mergeSettled<Settled>(ok("a", 1), ok("a", 2))).toEqual(ok("a", 2));
  });

  it("keeps prior data when a background revalidation fails", () => {
    const prev: Settled = ok("a", 1);
    expect(mergeSettled<Settled>(prev, err("a"))).toBe(prev);
  });

  it("surfaces the error on first load", () => {
    expect(mergeSettled<Settled>(null, err("a"))).toEqual(err("a"));
  });

  it("surfaces the error when prior data is for a different resource", () => {
    expect(mergeSettled<Settled>(ok("b", 1), err("a"))).toEqual(err("a"));
  });

  it("replaces a prior error with a new error", () => {
    expect(mergeSettled<Settled>(err("a"), err("a"))).toEqual(err("a"));
  });
});

describe("createGatewayCache", () => {
  it("returns null for unknown keys and stored entries for known keys", () => {
    const cache = createGatewayCache();
    expect(cache.get<Settled>("a")).toBeNull();
    cache.set("a", ok("a", 1));
    expect(cache.get<Settled>("a")).toEqual(ok("a", 1));
  });

  it("clears every entry", () => {
    const cache = createGatewayCache();
    cache.set("a", ok("a", 1));
    cache.clear();
    expect(cache.get<Settled>("a")).toBeNull();
  });
});

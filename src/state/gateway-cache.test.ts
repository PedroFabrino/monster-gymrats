import { describe, expect, it } from "vitest";
import {
  cacheIfOk,
  createGatewayCache,
  mergeSettled,
  shouldReportBackgroundError,
} from "./gateway-cache";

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

describe("cacheIfOk", () => {
  it("stores successful outcomes", () => {
    const cache = createGatewayCache();
    cacheIfOk(cache, "a", ok("a", 1));
    expect(cache.get<Settled>("a")).toEqual(ok("a", 1));
  });

  it("does not store failed outcomes", () => {
    const cache = createGatewayCache();
    cacheIfOk(cache, "a", err("a"));
    expect(cache.get<Settled>("a")).toBeNull();
  });

  it("does not replace cached data with a failure and tolerates a missing cache", () => {
    const cache = createGatewayCache();
    cache.set("a", ok("a", 1));
    cacheIfOk(cache, "a", err("a"));
    cacheIfOk(null, "a", ok("a", 2));
    expect(cache.get<Settled>("a")).toEqual(ok("a", 1));
  });
});

describe("shouldReportBackgroundError", () => {
  const base = { key: "a", ok: false, keptPrior: true, lastErrorKey: null };

  it("reports a background failure once", () => {
    expect(shouldReportBackgroundError(base)).toEqual({ report: true, lastErrorKey: "a" });
  });

  it("does not repeat for the same key", () => {
    const again = shouldReportBackgroundError({ ...base, lastErrorKey: "a" });
    expect(again).toEqual({ report: false, lastErrorKey: "a" });
  });

  it("re-arms after a success", () => {
    const success = shouldReportBackgroundError({ ...base, ok: true, lastErrorKey: "a" });
    expect(success).toEqual({ report: false, lastErrorKey: null });
    expect(
      shouldReportBackgroundError({ ...base, lastErrorKey: success.lastErrorKey }).report,
    ).toBe(true);
  });

  it("does not report first-load errors", () => {
    const first = shouldReportBackgroundError({ ...base, keptPrior: false });
    expect(first).toEqual({ report: false, lastErrorKey: null });
  });

  it("reports again for a different key", () => {
    expect(shouldReportBackgroundError({ ...base, lastErrorKey: "b" }).report).toBe(true);
  });
});

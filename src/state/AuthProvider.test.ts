import { describe, expect, it } from "vitest";
import { shouldBlockUnconfigured } from "./AuthProvider";

describe("shouldBlockUnconfigured", () => {
  it("blocks unconfigured clients in production", () => {
    expect(shouldBlockUnconfigured("unconfigured", "production")).toBe(true);
  });

  it("allows preview fallback outside production", () => {
    expect(shouldBlockUnconfigured("unconfigured", "development")).toBe(false);
    expect(shouldBlockUnconfigured("unconfigured", undefined)).toBe(false);
  });

  it("never blocks configured states", () => {
    expect(shouldBlockUnconfigured("authenticated", "production")).toBe(false);
    expect(shouldBlockUnconfigured("error", "production")).toBe(false);
    expect(shouldBlockUnconfigured("loading", "production")).toBe(false);
    expect(shouldBlockUnconfigured("unauthenticated", "production")).toBe(false);
  });
});

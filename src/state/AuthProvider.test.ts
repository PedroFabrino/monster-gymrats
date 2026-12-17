import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/domain/auth";
import type { Member } from "@/types/domain";
import { sessionSyncActions, shouldBlockUnconfigured } from "./AuthProvider";

const USER: AuthUser = { id: "u1", email: "a@b.co", suggestedName: "Ann", avatarUrl: null };
const PROFILE: Member = {
  id: "u1",
  displayName: "Ann",
  handle: "ann",
  avatarColor: "#95D600",
  avatarUrl: null,
  timezone: "UTC",
  signatureFlavorId: "flavor-1",
};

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

describe("sessionSyncActions", () => {
  it("returns nothing when unconfigured", () => {
    expect(sessionSyncActions({ kind: "unconfigured" })).toEqual([]);
  });

  it("only clears the seed world on error", () => {
    expect(sessionSyncActions({ kind: "error", message: "x" })).toEqual([
      { type: "clear_seed_world" },
    ]);
  });

  it("clears then hydrates when signed in with a profile", () => {
    const actions = sessionSyncActions({ kind: "ok", user: USER, profile: PROFILE });
    expect(actions.map((a) => a.type)).toEqual(["clear_seed_world", "hydrate_profile"]);
    expect(actions[1]).toEqual({
      type: "hydrate_profile",
      profile: {
        displayName: "Ann",
        handle: "ann",
        avatarColor: "#95D600",
        avatarUrl: null,
        timezone: "UTC",
        signatureFlavorId: "flavor-1",
      },
    });
  });

  it("only clears the seed world when the profile is null", () => {
    expect(sessionSyncActions({ kind: "ok", user: USER, profile: null })).toEqual([
      { type: "clear_seed_world" },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { applyOptimisticReactions, settleDesiredReactions } from "./reactions";

const reactions = { bolt: ["a", "me"], heart: ["a"], siren: [] };

describe("applyOptimisticReactions", () => {
  it("adds the active Member when toggled on", () => {
    expect(applyOptimisticReactions(reactions, "me", { heart: true }).heart).toEqual(["a", "me"]);
  });

  it("removes the active Member when toggled off and never goes negative", () => {
    const off = applyOptimisticReactions(reactions, "me", { bolt: false, siren: false });
    expect(off.bolt).toEqual(["a"]);
    expect(off.siren).toEqual([]);
  });

  it("is a no-op when the intent already matches the server", () => {
    const next = applyOptimisticReactions(reactions, "me", { bolt: true, heart: false });
    expect(next).toEqual(reactions);
  });

  it("ignores intent without an active Member", () => {
    expect(applyOptimisticReactions(reactions, "", { heart: true })).toBe(reactions);
  });
});

describe("settleDesiredReactions", () => {
  it("clears intents the server already reflects", () => {
    expect(settleDesiredReactions(reactions, "me", { bolt: true, heart: true })).toEqual({
      heart: true,
    });
  });

  it("returns the same object when nothing settled", () => {
    const desired = { heart: true } as const;
    expect(settleDesiredReactions(reactions, "me", desired)).toBe(desired);
  });

  it("returns empty when everything settled", () => {
    expect(settleDesiredReactions(reactions, "me", { bolt: true })).toEqual({});
  });
});

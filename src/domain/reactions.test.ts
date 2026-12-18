import { describe, expect, it } from "vitest";
import {
  applyOptimisticReactions,
  dropCompletedKinds,
  dropKind,
  settleDesiredReactions,
} from "./reactions";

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

describe("dropKind", () => {
  it("removes only the named kind", () => {
    expect(dropKind({ bolt: true, heart: false }, "bolt")).toEqual({ heart: false });
  });

  it("returns the same object when the kind has no intent", () => {
    const desired = { heart: true };
    expect(dropKind(desired, "bolt")).toBe(desired);
  });
});

describe("dropCompletedKinds", () => {
  it("drops completed kinds even when the server state mismatches the intent", () => {
    const next = dropCompletedKinds({ bolt: false, heart: true }, new Set(["bolt"]));
    expect(next).toEqual({ heart: true });
  });

  it("keeps pending kinds that have not completed", () => {
    expect(dropCompletedKinds({ siren: true }, new Set(["bolt"]))).toEqual({ siren: true });
  });

  it("is a no-op for an empty completed set", () => {
    const desired = { bolt: true };
    expect(dropCompletedKinds(desired, new Set())).toBe(desired);
  });
});

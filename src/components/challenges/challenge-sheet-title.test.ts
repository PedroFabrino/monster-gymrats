import { describe, expect, it } from "vitest";
import type { Challenge } from "@/types/domain";
import { buildSheetTitle } from "./challenge-sheet-title";

const base: Challenge = {
  id: "c1",
  name: "Dex Rush",
  scope: "club",
  clubId: "club-1",
  brandRule: "monster_only",
  scoring: "total_cans",
  dailyPointCap: 3,
  startsAt: "2026-01-01T00:00:00.000Z",
  endsAt: "2026-02-01T00:00:00.000Z",
  playerCount: 4,
  joined: false,
};

const clubs = [{ id: "club-1", name: "Night Shift" }];

describe("buildSheetTitle", () => {
  it("shows a generic loading header without a preview", () => {
    expect(
      buildSheetTitle({ mode: "loading", challenge: null, preview: undefined, clubs }),
    ).toEqual({ title: "Challenge", subtitle: "Loading..." });
  });
  it("uses the preview name and club while loading", () => {
    expect(buildSheetTitle({ mode: "loading", challenge: null, preview: base, clubs })).toEqual({
      title: "Dex Rush",
      subtitle: "Night Shift Challenge",
    });
  });
  it("labels community previews and unknown clubs", () => {
    const community: Challenge = { ...base, scope: "community", clubId: null };
    expect(
      buildSheetTitle({ mode: "loading", challenge: null, preview: community, clubs }).subtitle,
    ).toBe("Community Challenge");
    expect(
      buildSheetTitle({ mode: "loading", challenge: null, preview: base, clubs: [] }).subtitle,
    ).toBe("Club Challenge");
  });
  it("prefers the loaded challenge when ready", () => {
    const loaded: Challenge = { ...base, name: "Fresh" };
    expect(buildSheetTitle({ mode: "ready", challenge: loaded, preview: base, clubs }).title).toBe(
      "Fresh",
    );
  });
  it("reports unavailable on error or empty ready", () => {
    expect(buildSheetTitle({ mode: "error", challenge: null, preview: base, clubs })).toEqual({
      title: "Challenge",
      subtitle: "Unavailable",
    });
    expect(
      buildSheetTitle({ mode: "ready", challenge: null, preview: undefined, clubs }).subtitle,
    ).toBe("Unavailable");
  });
});

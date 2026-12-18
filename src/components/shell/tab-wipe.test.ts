import { describe, expect, it } from "vitest";
import { restingClip, tabIndexForPath, wipeDirection, wipeKeyframes } from "./tab-wipe";

describe("tabIndexForPath", () => {
  it("maps tab roots and nested paths", () => {
    expect(tabIndexForPath("/clubs")).toBe(0);
    expect(tabIndexForPath("/clubs/abc")).toBe(0);
    expect(tabIndexForPath("/challenges")).toBe(1);
    expect(tabIndexForPath("/dex")).toBe(2);
    expect(tabIndexForPath("/stats")).toBe(3);
  });
  it("returns null for unknown or empty paths", () => {
    expect(tabIndexForPath("/auth")).toBeNull();
    expect(tabIndexForPath("")).toBeNull();
  });
});

describe("wipeDirection", () => {
  it("handles null and same index", () => {
    expect(wipeDirection(null, 1)).toBe("none");
    expect(wipeDirection(1, null)).toBe("none");
    expect(wipeDirection(null, null)).toBe("none");
    expect(wipeDirection(2, 2)).toBe("none");
  });
  it("goes right and left, including non-adjacent jumps", () => {
    expect(wipeDirection(0, 1)).toBe("right");
    expect(wipeDirection(0, 3)).toBe("right");
    expect(wipeDirection(1, 0)).toBe("left");
    expect(wipeDirection(3, 0)).toBe("left");
  });
});

describe("wipeKeyframes", () => {
  it("returns null for direction none", () => {
    expect(wipeKeyframes({ role: "leaving", direction: "none" })).toBeNull();
    expect(wipeKeyframes({ role: "entering", direction: "none" })).toBeNull();
  });
  it("wipes rightward", () => {
    expect(wipeKeyframes({ role: "leaving", direction: "right" })).toEqual({
      from: "inset(0 0 0 0)",
      to: "inset(0 0 0 100%)",
    });
    expect(wipeKeyframes({ role: "entering", direction: "right" })).toEqual({
      from: "inset(0 100% 0 0)",
      to: "inset(0 0 0 0)",
    });
  });
  it("mirrors leftward", () => {
    expect(wipeKeyframes({ role: "leaving", direction: "left" })).toEqual({
      from: "inset(0 0 0 0)",
      to: "inset(0 100% 0 0)",
    });
    expect(wipeKeyframes({ role: "entering", direction: "left" })).toEqual({
      from: "inset(0 0 0 100%)",
      to: "inset(0 0 0 0)",
    });
  });
});

describe("restingClip", () => {
  it("is visible when active and fully clipped otherwise", () => {
    expect(restingClip(true)).toBe("inset(0 0 0 0)");
    expect(restingClip(false)).toBe("inset(0 100% 0 0)");
  });
});

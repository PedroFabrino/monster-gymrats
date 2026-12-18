import { describe, expect, it } from "vitest";
import {
  REVEAL_EASING,
  REVEAL_MS,
  contentRevealKeyframes,
  revealOptions,
  shouldPlayReveal,
  skeletonWipeKeyframes,
} from "./reveal";

describe("shouldPlayReveal", () => {
  it("plays only when loading settles with motion allowed", () => {
    expect(shouldPlayReveal(true, false, false)).toBe(true);
  });
  it("skips under reduced motion", () => {
    expect(shouldPlayReveal(true, false, true)).toBe(false);
  });
  it("skips first-mount, unchanged and re-loading transitions", () => {
    expect(shouldPlayReveal(false, false, false)).toBe(false);
    expect(shouldPlayReveal(true, true, false)).toBe(false);
    expect(shouldPlayReveal(false, true, false)).toBe(false);
  });
});

describe("reveal keyframes", () => {
  it("grows content from the top", () => {
    expect(contentRevealKeyframes()).toEqual([
      { clipPath: "inset(0 0 100% 0)" },
      { clipPath: "inset(0)" },
    ]);
  });
  it("wipes the skeleton away from the top", () => {
    expect(skeletonWipeKeyframes()).toEqual([
      { clipPath: "inset(0)" },
      { clipPath: "inset(100% 0 0 0)" },
    ]);
  });
  it("builds options with the shared duration and easing", () => {
    expect(revealOptions("forwards")).toEqual({
      duration: REVEAL_MS,
      easing: REVEAL_EASING,
      fill: "forwards",
    });
    expect(REVEAL_MS).toBe(420);
  });
});

import { describe, expect, it } from "vitest";
import {
  clipInset,
  collapseKeyframes,
  expandKeyframes,
  fadeInKeyframes,
  flipDelta,
  isPlainLeftClick,
  overlayScrollTop,
  relativeRect,
  titleKeyframes,
  FALLBACK_INSET,
  FULL_INSET,
} from "./club-transition";

const frame = { x: 0, y: 0, width: 400, height: 800 };

describe("relativeRect", () => {
  it("offsets by the frame origin", () => {
    const rect = { left: 150, top: 220, width: 300, height: 90 };
    const f = { left: 100, top: 20, width: 430, height: 900 };
    expect(relativeRect(rect, f)).toEqual({ x: 50, y: 200, width: 300, height: 90 });
  });
  it("propagates NaN so callers can fall back", () => {
    const r = relativeRect({ left: Number.NaN, top: 0, width: 1, height: 1 }, frame2());
    expect(Number.isNaN(r.x)).toBe(true);
  });
});

function frame2() {
  return { left: 0, top: 0, width: 400, height: 800 };
}

describe("clipInset", () => {
  it("computes insets around the card", () => {
    const card = { x: 16, y: 100, width: 368, height: 120 };
    expect(clipInset(card, frame, 16)).toBe("inset(100px 16px 580px 16px round 16px)");
  });
  it("clamps partially out-of-frame edges to zero", () => {
    const card = { x: -10, y: -20, width: 100, height: 100 };
    expect(clipInset(card, frame, 16)).toBe("inset(0px 310px 720px 0px round 16px)");
  });
  it("falls back for NaN, zero-size and fully outside input", () => {
    expect(clipInset({ x: Number.NaN, y: 0, width: 10, height: 10 }, frame, 16)).toBe(
      FALLBACK_INSET,
    );
    expect(clipInset({ x: 0, y: 0, width: 0, height: 10 }, frame, 16)).toBe(FALLBACK_INSET);
    expect(clipInset({ x: 0, y: 0, width: 10, height: 10 }, { ...frame, width: 0 }, 16)).toBe(
      FALLBACK_INSET,
    );
    expect(clipInset({ x: 900, y: 0, width: 10, height: 10 }, frame, 16)).toBe(FALLBACK_INSET);
    expect(clipInset({ x: 0, y: 0, width: 10, height: 10 }, frame, Number.NaN)).toBe(
      "inset(0px 390px 790px 0px round 0px)",
    );
  });
});

describe("flipDelta", () => {
  it("returns the translation from one rect to another", () => {
    const a = { x: 50, y: 20, width: 100, height: 30 };
    const b = { x: 16, y: 120, width: 100, height: 30 };
    expect(flipDelta(a, b)).toEqual({ x: -34, y: 100 });
  });
  it("is zero for identical rects and for NaN input", () => {
    const a = { x: 5, y: 5, width: 1, height: 1 };
    expect(flipDelta(a, a)).toEqual({ x: 0, y: 0 });
    expect(flipDelta(a, { ...a, x: Number.NaN })).toEqual({ x: 0, y: 0 });
  });
});

describe("keyframes", () => {
  it("expands from the clip to the full inset", () => {
    expect(expandKeyframes("inset(1px)")).toEqual([
      { clipPath: "inset(1px)" },
      { clipPath: FULL_INSET },
    ]);
  });
  it("collapses to the clip while fading out", () => {
    const frames = collapseKeyframes("inset(1px)");
    expect(frames[0]?.clipPath).toBe(FULL_INSET);
    expect(frames[2]).toMatchObject({ clipPath: "inset(1px)", opacity: 0 });
  });
  it("builds title translation and fade-in frames", () => {
    expect(titleKeyframes({ x: 1, y: 2 })[0]).toEqual({ transform: "translate(1px, 2px)" });
    expect(fadeInKeyframes()).toHaveLength(3);
  });
});

describe("isPlainLeftClick", () => {
  const base = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  it("accepts a plain primary click", () => {
    expect(isPlainLeftClick(base)).toBe(true);
  });
  it("rejects modified and non-primary clicks", () => {
    expect(isPlainLeftClick({ ...base, ctrlKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...base, metaKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...base, shiftKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...base, button: 1 })).toBe(false);
  });
});

describe("overlayScrollTop", () => {
  it("subtracts content above the Club root", () => {
    expect(overlayScrollTop({ mainScrollTop: 300, rootOffsetTop: 60 })).toBe(240);
  });
  it("clamps to zero when scrolled less than the offset", () => {
    expect(overlayScrollTop({ mainScrollTop: 20, rootOffsetTop: 60 })).toBe(0);
  });
  it("returns zero for non-finite input", () => {
    expect(overlayScrollTop({ mainScrollTop: Number.NaN, rootOffsetTop: 0 })).toBe(0);
  });
});

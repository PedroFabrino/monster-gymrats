import { describe, expect, it } from "vitest";
import { activeIndex, slotIndicatorStyle, underlineRect } from "./sliding-indicator";

describe("activeIndex", () => {
  it("finds and misses", () => {
    expect(activeIndex(["a", "b"], "b")).toBe(1);
    expect(activeIndex(["a", "b"], "z")).toBe(-1);
  });
});

describe("slotIndicatorStyle", () => {
  it("translates by slot", () => {
    const s = slotIndicatorStyle(1, 3);
    expect(s.transform).toBe("translateX(100%)");
    expect(s.width).toBe("calc((100% - 0.5rem) / 3)");
    expect(s.opacity).toBe(1);
  });
  it("hides for out-of-range or invalid input", () => {
    expect(slotIndicatorStyle(-1, 2).opacity).toBe(0);
    expect(slotIndicatorStyle(2, 2).opacity).toBe(0);
    expect(slotIndicatorStyle(Number.NaN, 2).opacity).toBe(0);
    expect(slotIndicatorStyle(0, 0).width).toBe("calc((100% - 0.5rem) / 1)");
  });
});

describe("underlineRect", () => {
  const rects = [{ left: 16, width: 60 }, { left: 96, width: 80 }, null];
  it("returns the measured rect", () => {
    expect(underlineRect(rects, 1)).toEqual({ left: 96, width: 80 });
  });
  it("falls back to null for missing, out-of-range, or NaN", () => {
    expect(underlineRect(rects, 2)).toBeNull();
    expect(underlineRect(rects, 5)).toBeNull();
    expect(underlineRect(rects, -1)).toBeNull();
    expect(underlineRect([{ left: Number.NaN, width: 1 }], 0)).toBeNull();
    expect(underlineRect([{ left: 1, width: Number.POSITIVE_INFINITY }], 0)).toBeNull();
  });
});

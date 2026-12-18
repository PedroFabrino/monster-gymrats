import { afterEach, describe, expect, it, vi } from "vitest";
import { animateElement, prefersReducedMotion } from "./motion";

afterEach(() => vi.unstubAllGlobals());

function stubWindow(matches: boolean | null): void {
  vi.stubGlobal("window", matches === null ? {} : { matchMedia: () => ({ matches }) });
}

describe("prefersReducedMotion", () => {
  it("is false without window", () => {
    expect(prefersReducedMotion()).toBe(false);
  });
  it("is false when matchMedia is missing", () => {
    stubWindow(null);
    expect(prefersReducedMotion()).toBe(false);
  });
  it("reflects the media query", () => {
    stubWindow(true);
    expect(prefersReducedMotion()).toBe(true);
    stubWindow(false);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("animateElement", () => {
  const frames: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
  it("returns null for a null element", () => {
    expect(animateElement(null, frames, { duration: 1 })).toBeNull();
  });
  it("returns null when el.animate is unavailable", () => {
    expect(animateElement({} as Element, frames, { duration: 1 })).toBeNull();
  });
  it("returns null under reduced motion", () => {
    stubWindow(true);
    const animate = vi.fn();
    expect(animateElement({ animate } as unknown as Element, frames, { duration: 1 })).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });
  it("animates otherwise", () => {
    stubWindow(false);
    const result = {} as Animation;
    const animate = vi.fn(() => result);
    const el = { animate } as unknown as Element;
    expect(animateElement(el, frames, { duration: 1 })).toBe(result);
    expect(animate).toHaveBeenCalledWith(frames, { duration: 1 });
  });
});

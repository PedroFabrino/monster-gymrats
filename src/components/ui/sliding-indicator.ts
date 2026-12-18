export const SLIDE_EASING = "cubic-bezier(0.22,1,0.36,1)";

export interface TabRect {
  readonly left: number;
  readonly width: number;
}

/** Index of the active option, or -1 when none matches. */
export function activeIndex(values: readonly string[], active: string): number {
  return values.indexOf(active);
}

/** Inline style for an equal-slot indicator spanning 1/count of the inner width. */
export function slotIndicatorStyle(
  index: number,
  count: number,
): { transform: string; width: string; opacity: number } {
  const valid = Number.isInteger(index) && index >= 0 && count > 0 && index < count;
  return {
    transform: `translateX(${valid ? index * 100 : 0}%)`,
    width: `calc((100% - 0.5rem) / ${count > 0 ? count : 1})`,
    opacity: valid ? 1 : 0,
  };
}

/** Left/width for a measured tab, or null when it is missing or non-finite. */
export function underlineRect(
  rects: readonly (TabRect | null | undefined)[],
  index: number,
): TabRect | null {
  const r = rects[index];
  if (r === null || r === undefined) return null;
  if (!Number.isFinite(r.left) || !Number.isFinite(r.width) || r.width < 0) return null;
  return { left: r.left, width: r.width };
}

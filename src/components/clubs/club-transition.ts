/** Pure geometry helpers for the Club card expand / collapse transition. */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The subset of DOMRect the helpers need (DOMRect satisfies it structurally). */
export interface BoxRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const FALLBACK_INSET = "inset(0)";
export const FULL_INSET = "inset(0px 0px 0px 0px round 0px)";
export const CARD_RADIUS_PX = 16;
export const CARD_COLOR = "#13161C";
export const VOID_COLOR = "#0A0B0E";
export const EXPAND_MS = 380;
export const COLLAPSE_MS = 320;

function finite(...values: readonly number[]): boolean {
  return values.every((v) => Number.isFinite(v));
}

function px(value: number): string {
  return `${Math.round(Math.max(0, value) * 100) / 100}px`;
}

/** Converts a viewport rect to coordinates relative to the frame's origin. */
export function relativeRect(rect: BoxRect, frameRect: BoxRect): Rect {
  return {
    x: rect.left - frameRect.left,
    y: rect.top - frameRect.top,
    width: rect.width,
    height: rect.height,
  };
}

/** CSS `inset()` that crops a frame-sized box down to the card; `inset(0)` when input is unusable. */
export function clipInset(card: Rect, frame: Rect, radius: number): string {
  if (!finite(card.x, card.y, card.width, card.height, frame.x, frame.y)) return FALLBACK_INSET;
  if (!finite(frame.width, frame.height) || card.width <= 0 || card.height <= 0) {
    return FALLBACK_INSET;
  }
  if (frame.width <= 0 || frame.height <= 0) return FALLBACK_INSET;
  const left = card.x - frame.x;
  const top = card.y - frame.y;
  const right = frame.width - (left + card.width);
  const bottom = frame.height - (top + card.height);
  const visibleW = frame.width - Math.max(0, left) - Math.max(0, right);
  const visibleH = frame.height - Math.max(0, top) - Math.max(0, bottom);
  if (visibleW <= 0 || visibleH <= 0) return FALLBACK_INSET;
  const safeRadius = finite(radius) ? radius : 0;
  return `inset(${px(top)} ${px(right)} ${px(bottom)} ${px(left)} round ${px(safeRadius)})`;
}

/** Translation that moves an element at `from` onto `to` (sizes are assumed equal). */
export function flipDelta(from: Rect, to: Rect): { x: number; y: number } {
  const x = to.x - from.x;
  const y = to.y - from.y;
  return finite(x, y) ? { x, y } : { x: 0, y: 0 };
}

export function expandKeyframes(clip: string): Keyframe[] {
  return [{ clipPath: clip }, { clipPath: FULL_INSET }];
}

export function expandBackgroundKeyframes(): Keyframe[] {
  return [{ backgroundColor: CARD_COLOR }, { backgroundColor: VOID_COLOR }];
}

export function titleKeyframes(delta: { x: number; y: number }): Keyframe[] {
  return [{ transform: `translate(${delta.x}px, ${delta.y}px)` }, { transform: "translate(0, 0)" }];
}

export function fadeInKeyframes(): Keyframe[] {
  return [
    { opacity: 0, offset: 0 },
    { opacity: 0, offset: 0.4 },
    { opacity: 1, offset: 1 },
  ];
}

export function collapseKeyframes(clip: string): Keyframe[] {
  return [
    { clipPath: FULL_INSET, opacity: 1, offset: 0 },
    { opacity: 1, offset: 0.65 },
    { clipPath: clip, opacity: 0, offset: 1 },
  ];
}

export interface ClickLike {
  readonly button: number;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/** True for a primary-button click without modifier keys (i.e. a normal in-app navigation). */
export function isPlainLeftClick(click: ClickLike): boolean {
  return click.button === 0 && !click.metaKey && !click.ctrlKey && !click.shiftKey && !click.altKey;
}

/** Scroll offset for the collapse overlay: main's scroll minus whatever sits above the Club root. */
export function overlayScrollTop(input: {
  readonly mainScrollTop: number;
  readonly rootOffsetTop: number;
}): number {
  const value = input.mainScrollTop - input.rootOffsetTop;
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

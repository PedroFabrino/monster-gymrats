export const REVEAL_MS = 420;
export const REVEAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/** The reveal only plays when a loading state settles and motion is allowed. */
export function shouldPlayReveal(
  prevLoading: boolean,
  nextLoading: boolean,
  reducedMotion: boolean,
): boolean {
  return prevLoading && !nextLoading && !reducedMotion;
}

/** Real content grows downward from the top edge. */
export function contentRevealKeyframes(): Keyframe[] {
  return [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }];
}

/** The skeleton layer is wiped away from the top, following the content edge. */
export function skeletonWipeKeyframes(): Keyframe[] {
  return [{ clipPath: "inset(0)" }, { clipPath: "inset(100% 0 0 0)" }];
}

export function revealOptions(fill: FillMode): KeyframeAnimationOptions {
  return { duration: REVEAL_MS, easing: REVEAL_EASING, fill };
}

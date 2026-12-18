"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { animateElement } from "@/components/ui/motion";
import {
  ENTERING_DELAY_MS,
  ENTERING_MS,
  LEAVING_MS,
  WIPE_EASING,
  tabIndexForPath,
  wipeDirection,
  wipeKeyframes,
  type WipeRole,
  type WipeDirection,
} from "./tab-wipe";

function runWipe(
  el: HTMLElement | null | undefined,
  role: WipeRole,
  direction: WipeDirection,
): void {
  const frames = wipeKeyframes({ role, direction });
  if (frames === null) return;
  const entering = role === "entering";
  animateElement(el ?? null, [{ clipPath: frames.from }, { clipPath: frames.to }], {
    duration: entering ? ENTERING_MS : LEAVING_MS,
    delay: entering ? ENTERING_DELAY_MS : 0,
    easing: WIPE_EASING,
    fill: entering ? "backwards" : "none",
  });
}

/** Drives the directional green wipe between tab layers when the active tab changes. */
export function useTabWipe(pathname: string): (idx: number) => (el: HTMLElement | null) => void {
  const layers = useRef<(HTMLElement | null)[]>([]);
  const prevIdx = useRef<number | null>(tabIndexForPath(pathname));

  useLayoutEffect(() => {
    const next = tabIndexForPath(pathname);
    const prev = prevIdx.current;
    prevIdx.current = next;
    const direction = wipeDirection(prev, next);
    if (prev !== null) runWipe(layers.current[prev], "leaving", direction);
    if (next !== null) runWipe(layers.current[next], "entering", direction);
  }, [pathname]);

  return useCallback(
    (idx: number) => (el: HTMLElement | null) => {
      layers.current[idx] = el;
    },
    [],
  );
}

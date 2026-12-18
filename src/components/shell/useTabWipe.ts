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
): Animation | null {
  const frames = wipeKeyframes({ role, direction });
  if (frames === null) return null;
  const entering = role === "entering";
  return animateElement(el ?? null, [{ clipPath: frames.from }, { clipPath: frames.to }], {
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
  const running = useRef<(Animation | null)[]>([]);

  useLayoutEffect(() => {
    const active = running.current;
    return () => active.forEach((a) => a?.cancel());
  }, []);

  useLayoutEffect(() => {
    const next = tabIndexForPath(pathname);
    const prev = prevIdx.current;
    prevIdx.current = next;
    const direction = wipeDirection(prev, next);
    const start = (idx: number | null, role: WipeRole) => {
      if (idx === null) return;
      running.current[idx]?.cancel();
      running.current[idx] = runWipe(layers.current[idx], role, direction);
    };
    start(prev, "leaving");
    start(next, "entering");
  }, [pathname]);

  return useCallback(
    (idx: number) => (el: HTMLElement | null) => {
      layers.current[idx] = el;
    },
    [],
  );
}

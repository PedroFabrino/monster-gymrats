"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { animateElement, prefersReducedMotion } from "@/components/ui/motion";
import {
  CARD_RADIUS_PX,
  EXPAND_MS,
  clipInset,
  expandBackgroundKeyframes,
  expandKeyframes,
  fadeInKeyframes,
  flipDelta,
  relativeRect,
  titleKeyframes,
} from "./club-transition";
import { useClubTransition, type ClubTransitionRecord } from "./ClubTransitionProvider";

const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

function options(): KeyframeAnimationOptions {
  return { duration: EXPAND_MS, easing: EASING, fill: "backwards" };
}

function playExpand(root: HTMLElement, main: HTMLElement, record: ClubTransitionRecord): void {
  const frame = { x: 0, y: 0, width: root.offsetWidth, height: root.offsetHeight };
  const clip = clipInset(record.cardRect, frame, CARD_RADIUS_PX);
  animateElement(root, expandKeyframes(clip), options());
  animateElement(root, expandBackgroundKeyframes(), options());

  const title = root.querySelector<HTMLElement>("[data-club-title]");
  if (title !== null) {
    const finalRect = relativeRect(title.getBoundingClientRect(), main.getBoundingClientRect());
    animateElement(title, titleKeyframes(flipDelta(finalRect, record.titleRect)), options());
  }
  root.querySelectorAll<HTMLElement>("[data-club-fade]").forEach((el) => {
    animateElement(el, fadeInKeyframes(), options());
  });
}

/**
 * Expands the Club screen out of the tapped card. The pending record is consumed once, and a ref
 * guards React StrictMode's double-invoked layout effect so the animation is not cancelled.
 */
export function useClubExpand(clubId: string, rootRef: RefObject<HTMLElement | null>): void {
  const { consume } = useClubTransition();
  const playedFor = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (playedFor.current === clubId) return;
    playedFor.current = clubId;
    const root = rootRef.current;
    const record = consume(clubId);
    const main = root?.closest("main") ?? null;
    if (root === null || main === null || record === null) return;
    main.scrollTop = 0;
    if (prefersReducedMotion()) return;
    playExpand(root, main, record);
  }, [clubId, consume, rootRef]);
}

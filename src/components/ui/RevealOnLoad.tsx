"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animateElement, prefersReducedMotion } from "./motion";
import {
  contentRevealKeyframes,
  revealOptions,
  shouldPlayReveal,
  skeletonWipeKeyframes,
} from "./reveal";

interface RevealOnLoadProps {
  readonly loading: boolean;
  readonly skeleton: ReactNode;
  readonly children: ReactNode;
  /** Screen-reader description, e.g. "Club Timeline" -> "Loading Club Timeline". */
  readonly label?: string;
}

function useRevealState(loading: boolean): { revealing: boolean; done: () => void } {
  const [prevLoading, setPrevLoading] = useState(loading);
  const [revealing, setRevealing] = useState(false);
  if (prevLoading !== loading) {
    setPrevLoading(loading);
    setRevealing(shouldPlayReveal(prevLoading, loading, prefersReducedMotion()));
  }
  return { revealing, done: () => setRevealing(false) };
}

function useRevealPlayback(revealing: boolean, done: () => void) {
  const contentRef = useRef<HTMLDivElement>(null);
  const skeletonRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!revealing) return;
    const content = animateElement(
      contentRef.current,
      contentRevealKeyframes(),
      revealOptions("none"),
    );
    const wipe = animateElement(
      skeletonRef.current,
      skeletonWipeKeyframes(),
      revealOptions("forwards"),
    );
    if (wipe === null) {
      done();
      return;
    }
    wipe.onfinish = done;
    return () => {
      content?.cancel();
      wipe.cancel();
    };
    // `done` only sets state; re-running on its identity would restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealing]);

  return { contentRef, skeletonRef };
}

export function RevealOnLoad({ loading, skeleton, children, label }: RevealOnLoadProps) {
  const { revealing, done } = useRevealState(loading);
  const { contentRef, skeletonRef } = useRevealPlayback(revealing, done);

  return (
    <div className={revealing ? "relative overflow-hidden" : undefined} aria-busy={loading}>
      {loading && (
        <span role="status" className="sr-only">
          Loading{label === undefined ? "" : ` ${label}`}
        </span>
      )}
      {!loading && <div ref={contentRef}>{children}</div>}
      {(loading || revealing) && (
        <div
          ref={skeletonRef}
          className={revealing ? "pointer-events-none absolute inset-0" : undefined}
        >
          {skeleton}
        </div>
      )}
    </div>
  );
}

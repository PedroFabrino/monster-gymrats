"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SLIDE_EASING, underlineRect, type TabRect } from "@/components/ui/sliding-indicator";

export type ClubTab = "timeline" | "leaderboard" | "dex" | "challenges";

const TABS: readonly { readonly value: ClubTab; readonly label: string }[] = [
  { value: "timeline", label: "Timeline" },
  { value: "leaderboard", label: "Leaderboard" },
  { value: "dex", label: "Club Flavor Dex" },
  { value: "challenges", label: "Challenges" },
];

function measure(buttons: readonly (HTMLButtonElement | null)[]): TabRect[] {
  return buttons.map((b) =>
    b === null
      ? { left: Number.NaN, width: Number.NaN }
      : { left: b.offsetLeft, width: b.offsetWidth },
  );
}

function useUnderline(activeIdx: number) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [rect, setRect] = useState<TabRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const update = useCallback(() => {
    setRect(underlineRect(measure(buttons.current), activeIdx));
  }, [activeIdx]);

  useLayoutEffect(update, [update]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    buttons.current.forEach((b) => b !== null && observer.observe(b));
    return () => observer.disconnect();
  }, [update]);

  return { buttons, rect, animate };
}

export function ClubTabNav({
  tab,
  onTab,
}: {
  readonly tab: ClubTab;
  readonly onTab: (tab: ClubTab) => void;
}) {
  const { buttons, rect, animate } = useUnderline(TABS.findIndex((t) => t.value === tab));
  return (
    <nav className="no-scrollbar relative mt-3 flex gap-5 overflow-x-auto px-4" role="tablist">
      {TABS.map((t, i) => (
        <button
          key={t.value}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="tab"
          aria-selected={tab === t.value}
          onClick={() => onTab(t.value)}
          className={`shrink-0 border-b-2 border-transparent pb-2.5 text-sm font-semibold transition-colors motion-reduce:transition-none ${tab === t.value ? "text-ink" : "text-ink-faint hover:text-ink-muted"}`}
        >
          {t.label}
        </button>
      ))}
      <span
        aria-hidden="true"
        style={{
          transform: `translateX(${rect?.left ?? 0}px)`,
          width: rect?.width ?? 0,
          opacity: rect === null ? 0 : 1,
          transitionTimingFunction: SLIDE_EASING,
        }}
        className={`pointer-events-none absolute bottom-0 left-0 h-0.5 bg-volt ${animate ? "transition-[transform,width] duration-[260ms] motion-reduce:transition-none" : ""}`}
      />
    </nav>
  );
}

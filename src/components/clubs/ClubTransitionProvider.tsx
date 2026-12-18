"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { relativeRect, type Rect } from "./club-transition";

export interface ClubTransitionRecord {
  readonly clubId: string;
  readonly cardRect: Rect;
  readonly titleRect: Rect;
  readonly listScrollTop: number;
}

export interface ClubTransitionElements {
  readonly card: HTMLElement;
  readonly title: HTMLElement | null;
}

export interface ClubTransitionApi {
  readonly begin: (clubId: string, elements: ClubTransitionElements) => void;
  /** Returns the pending expand record once, then clears it. */
  readonly consume: (clubId: string) => ClubTransitionRecord | null;
  /** Returns the record of the card the user tapped, without clearing it. */
  readonly peek: (clubId: string) => ClubTransitionRecord | null;
  readonly requestRestore: (listScrollTop: number) => void;
  readonly consumeRestore: () => number | null;
}

interface Slots {
  pending: ClubTransitionRecord | null;
  origin: ClubTransitionRecord | null;
  restore: number | null;
}

const NOOP_API: ClubTransitionApi = {
  begin: () => undefined,
  consume: () => null,
  peek: () => null,
  requestRestore: () => undefined,
  consumeRestore: () => null,
};

const ClubTransitionContext = createContext<ClubTransitionApi>(NOOP_API);

export function useClubTransition(): ClubTransitionApi {
  return useContext(ClubTransitionContext);
}

function measure(elements: ClubTransitionElements, clubId: string): ClubTransitionRecord | null {
  const main = elements.card.closest("main");
  if (main === null) return null;
  const frame = main.getBoundingClientRect();
  return {
    clubId,
    cardRect: relativeRect(elements.card.getBoundingClientRect(), frame),
    titleRect: relativeRect((elements.title ?? elements.card).getBoundingClientRect(), frame),
    listScrollTop: main.scrollTop,
  };
}

/** True while the path is still part of the Clubs list or the origin Club's screen. */
function staysInClubFlow(pathname: string, clubId: string): boolean {
  return pathname === "/clubs" || pathname === `/clubs/${clubId}`;
}

export function ClubTransitionProvider({ children }: { readonly children: ReactNode }) {
  const slots = useRef<Slots>({ pending: null, origin: null, restore: null });
  const pathname = usePathname();

  useEffect(() => {
    const origin = slots.current.origin;
    if (origin !== null && !staysInClubFlow(pathname, origin.clubId)) {
      slots.current = { pending: null, origin: null, restore: null };
    }
  }, [pathname]);

  const api = useMemo<ClubTransitionApi>(
    () => ({
      begin: (clubId, elements) => {
        const record = measure(elements, clubId);
        slots.current.pending = record;
        slots.current.origin = record;
      },
      consume: (clubId) => {
        const record = slots.current.pending;
        if (record === null || record.clubId !== clubId) return null;
        slots.current.pending = null;
        return record;
      },
      peek: (clubId) => {
        const record = slots.current.origin;
        return record !== null && record.clubId === clubId ? record : null;
      },
      requestRestore: (listScrollTop) => {
        slots.current.restore = listScrollTop;
      },
      consumeRestore: () => {
        const top = slots.current.restore;
        slots.current.restore = null;
        return top;
      },
    }),
    [],
  );

  return <ClubTransitionContext.Provider value={api}>{children}</ClubTransitionContext.Provider>;
}

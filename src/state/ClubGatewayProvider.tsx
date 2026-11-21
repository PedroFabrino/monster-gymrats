"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { BrowserClubGateway, BrowserClubTimelineGateway } from "@/application/ports";
import { createBrowserClubGateway } from "@/infrastructure/club-client-gateway";
import { createBrowserClubTimelineGateway } from "@/infrastructure/club-timeline-client-gateway";

interface ClubGatewayContextValue {
  readonly gateway: BrowserClubGateway;
  readonly timelineGateway: BrowserClubTimelineGateway;
  readonly revision: number;
  readonly timelineRevision: number;
  readonly invalidateClubs: () => void;
  readonly invalidateTimeline: () => void;
}

const ClubGatewayContext = createContext<ClubGatewayContextValue | null>(null);

/** Provides browser Club and Club Timeline API/Realtime operations inside client trees. */
export function ClubGatewayProvider({
  children,
  gateway,
  timelineGateway,
}: {
  readonly children: ReactNode;
  readonly gateway?: BrowserClubGateway;
  readonly timelineGateway?: BrowserClubTimelineGateway;
}) {
  const activeGateway = useMemo(() => gateway ?? createBrowserClubGateway(), [gateway]);
  const activeTimelineGateway = useMemo(
    () => timelineGateway ?? createBrowserClubTimelineGateway(),
    [timelineGateway],
  );
  const [revision, setRevision] = useState(0);
  const [timelineRevision, setTimelineRevision] = useState(0);
  const invalidateClubs = useCallback(() => setRevision((r) => r + 1), []);
  const invalidateTimeline = useCallback(() => setTimelineRevision((r) => r + 1), []);
  const value = useMemo(
    () => ({
      gateway: activeGateway,
      timelineGateway: activeTimelineGateway,
      revision,
      timelineRevision,
      invalidateClubs,
      invalidateTimeline,
    }),
    [
      activeGateway,
      activeTimelineGateway,
      revision,
      timelineRevision,
      invalidateClubs,
      invalidateTimeline,
    ],
  );
  return <ClubGatewayContext.Provider value={value}>{children}</ClubGatewayContext.Provider>;
}

function useClubGatewayContext(): ClubGatewayContextValue {
  const ctx = useContext(ClubGatewayContext);
  if (ctx === null) throw new Error("Must be used inside ClubGatewayProvider");
  return ctx;
}

/** Reads the BrowserClubGateway inside ClubGatewayProvider. */
export function useClubGateway(): BrowserClubGateway {
  return useClubGatewayContext().gateway;
}

/** Reads Club invalidation revision and trigger inside ClubGatewayProvider. */
export function useClubInvalidation(): {
  readonly revision: number;
  readonly invalidateClubs: () => void;
} {
  const ctx = useClubGatewayContext();
  return { revision: ctx.revision, invalidateClubs: ctx.invalidateClubs };
}

/** Reads the BrowserClubTimelineGateway inside ClubGatewayProvider. */
export function useClubTimelineGateway(): BrowserClubTimelineGateway {
  return useClubGatewayContext().timelineGateway;
}

/** Reads Club Timeline invalidation revision and trigger inside ClubGatewayProvider. */
export function useClubTimelineInvalidation(): {
  readonly timelineRevision: number;
  readonly invalidateTimeline: () => void;
} {
  const ctx = useClubGatewayContext();
  return {
    timelineRevision: ctx.timelineRevision,
    invalidateTimeline: ctx.invalidateTimeline,
  };
}

"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { BrowserClubGateway } from "@/application/ports";
import { createBrowserClubGateway } from "@/infrastructure/club-client-gateway";

interface ClubGatewayContextValue {
  readonly gateway: BrowserClubGateway;
  readonly revision: number;
  readonly invalidateClubs: () => void;
}

const ClubGatewayContext = createContext<ClubGatewayContextValue | null>(null);

/** Provides browser Club API operations and invalidation state inside client trees. */
export function ClubGatewayProvider({
  children,
  gateway,
}: {
  readonly children: ReactNode;
  readonly gateway?: BrowserClubGateway;
}) {
  const activeGateway = useMemo(() => gateway ?? createBrowserClubGateway(), [gateway]);
  const [revision, setRevision] = useState(0);
  const invalidateClubs = useCallback(() => setRevision((r) => r + 1), []);
  const value = useMemo(
    () => ({ gateway: activeGateway, revision, invalidateClubs }),
    [activeGateway, revision, invalidateClubs],
  );
  return <ClubGatewayContext.Provider value={value}>{children}</ClubGatewayContext.Provider>;
}

/** Reads the BrowserClubGateway inside ClubGatewayProvider. */
export function useClubGateway(): BrowserClubGateway {
  const ctx = useContext(ClubGatewayContext);
  if (ctx === null) throw new Error("useClubGateway must be used inside ClubGatewayProvider");
  return ctx.gateway;
}

/** Reads Club invalidation revision and trigger inside ClubGatewayProvider. */
export function useClubInvalidation(): {
  readonly revision: number;
  readonly invalidateClubs: () => void;
} {
  const ctx = useContext(ClubGatewayContext);
  if (ctx === null) {
    throw new Error("useClubInvalidation must be used inside ClubGatewayProvider");
  }
  return { revision: ctx.revision, invalidateClubs: ctx.invalidateClubs };
}

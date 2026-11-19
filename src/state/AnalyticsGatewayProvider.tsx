"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { BrowserAnalyticsGateway } from "@/application/ports";
import { createBrowserAnalyticsGateway } from "@/infrastructure/analytics-client-gateway";

const AnalyticsGatewayContext = createContext<BrowserAnalyticsGateway | null>(null);

/** Provides browser Analytics API operations inside React client trees. */
export function AnalyticsGatewayProvider({
  children,
  gateway,
}: {
  readonly children: ReactNode;
  readonly gateway?: BrowserAnalyticsGateway;
}) {
  const activeGateway = useMemo(() => gateway ?? createBrowserAnalyticsGateway(), [gateway]);
  return (
    <AnalyticsGatewayContext.Provider value={activeGateway}>
      {children}
    </AnalyticsGatewayContext.Provider>
  );
}

/** Reads the BrowserAnalyticsGateway inside AnalyticsGatewayProvider. */
export function useAnalyticsGateway(): BrowserAnalyticsGateway {
  const gateway = useContext(AnalyticsGatewayContext);
  if (gateway === null) {
    throw new Error("useAnalyticsGateway must be used inside AnalyticsGatewayProvider");
  }
  return gateway;
}

"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { BrowserCheckInGateway } from "@/application/ports";
import { createBrowserCheckInGateway } from "@/infrastructure/checkin-client-gateway";

const CheckInGatewayContext = createContext<BrowserCheckInGateway | null>(null);

/** Provides browser Check-In API operations (Vision, barcode, Check-In submission). */
export function CheckInGatewayProvider({
  children,
  gateway,
}: {
  readonly children: ReactNode;
  readonly gateway?: BrowserCheckInGateway;
}) {
  const activeGateway = useMemo(() => gateway ?? createBrowserCheckInGateway(), [gateway]);
  return (
    <CheckInGatewayContext.Provider value={activeGateway}>
      {children}
    </CheckInGatewayContext.Provider>
  );
}

/** Reads the BrowserCheckInGateway inside CheckInGatewayProvider. */
export function useCheckInGateway(): BrowserCheckInGateway {
  const gateway = useContext(CheckInGatewayContext);
  if (gateway === null) {
    throw new Error("useCheckInGateway must be used inside CheckInGatewayProvider");
  }
  return gateway;
}

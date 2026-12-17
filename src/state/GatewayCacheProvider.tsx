"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "./AuthProvider";
import { createGatewayCache, type GatewayCache } from "./gateway-cache";

const GatewayCacheContext = createContext<GatewayCache | null>(null);

/** Keeps last-settled gateway results across page navigations; cleared when the Member changes. */
export function GatewayCacheProvider({ children }: { readonly children: ReactNode }) {
  const [cache] = useState(createGatewayCache);
  const userId = useAuth().user?.id ?? null;
  useEffect(() => {
    cache.clear();
  }, [cache, userId]);
  return <GatewayCacheContext.Provider value={cache}>{children}</GatewayCacheContext.Provider>;
}

/** Returns the shared cache, or null when no provider is mounted (tests). */
export function useGatewayCache(): GatewayCache | null {
  return useContext(GatewayCacheContext);
}

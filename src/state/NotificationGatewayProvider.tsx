"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { BrowserNotificationGateway, BrowserRecapGateway } from "@/application/ports";
import { createBrowserNotificationGateway } from "@/infrastructure/notification-client-gateway";
import { createBrowserRecapGateway } from "@/infrastructure/recap-client-gateway";

interface NotificationGatewayContextValue {
  readonly notificationGateway: BrowserNotificationGateway;
  readonly recapGateway: BrowserRecapGateway;
  readonly notificationRevision: number;
  readonly invalidateNotifications: () => void;
}

const NotificationGatewayContext = createContext<NotificationGatewayContextValue | null>(null);

/** Provides browser Notifications and Recaps API gateways and invalidation signals. */
export function NotificationGatewayProvider(props: {
  readonly children: ReactNode;
  readonly notificationGateway?: BrowserNotificationGateway;
  readonly recapGateway?: BrowserRecapGateway;
}) {
  const [notificationRevision, setNotificationRevision] = useState(0);
  const invalidateNotifications = useCallback(() => setNotificationRevision((r) => r + 1), []);
  const notificationGateway = useMemo(
    () => props.notificationGateway ?? createBrowserNotificationGateway(),
    [props.notificationGateway],
  );
  const recapGateway = useMemo(
    () => props.recapGateway ?? createBrowserRecapGateway(),
    [props.recapGateway],
  );
  const value = useMemo(
    () => ({ notificationGateway, recapGateway, notificationRevision, invalidateNotifications }),
    [notificationGateway, recapGateway, notificationRevision, invalidateNotifications],
  );
  return (
    <NotificationGatewayContext.Provider value={value}>
      {props.children}
    </NotificationGatewayContext.Provider>
  );
}

function useNotificationGatewayContext(): NotificationGatewayContextValue {
  const ctx = useContext(NotificationGatewayContext);
  if (ctx === null) throw new Error("Must be used inside NotificationGatewayProvider");
  return ctx;
}

/** Reads the BrowserNotificationGateway inside NotificationGatewayProvider. */
export function useNotificationGateway(): BrowserNotificationGateway {
  return useNotificationGatewayContext().notificationGateway;
}

/** Reads notification invalidation revision and trigger inside NotificationGatewayProvider. */
export function useNotificationInvalidation(): {
  readonly notificationRevision: number;
  readonly invalidateNotifications: () => void;
} {
  const ctx = useNotificationGatewayContext();
  return {
    notificationRevision: ctx.notificationRevision,
    invalidateNotifications: ctx.invalidateNotifications,
  };
}

/** Reads the BrowserRecapGateway inside NotificationGatewayProvider. */
export function useRecapGateway(): BrowserRecapGateway {
  return useNotificationGatewayContext().recapGateway;
}

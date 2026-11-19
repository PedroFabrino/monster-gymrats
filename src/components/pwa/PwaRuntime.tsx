"use client";

import { useEffect } from "react";
import { registerAppServiceWorker } from "@/domain/sw-registration";

/** Mounts once in the app shell to register the PWA service worker on the client. */
export function PwaRuntime() {
  useEffect(() => {
    void registerAppServiceWorker({
      isSecureContext: window.isSecureContext,
      serviceWorker: "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
    });
  }, []);

  return null;
}

import { detectInstallPlatform, type InstallPlatform } from "@/domain/platform";

function readLegacyIosStandalone(nav: unknown): boolean {
  return typeof nav === "object" && nav !== null && "standalone" in nav && nav.standalone === true;
}

/** Detects current client install platform from browser globals. */
export function detectBrowserInstallPlatform(): InstallPlatform {
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  return detectInstallPlatform({
    userAgent: navigator.userAgent,
    isStandalone,
    iosStandalone: readLegacyIosStandalone(navigator),
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

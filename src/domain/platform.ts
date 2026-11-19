export type InstallPlatform = "ios" | "android" | "standalone";

export interface InstallDetectionInput {
  readonly userAgent: string;
  readonly isStandalone: boolean;
  readonly iosStandalone?: boolean;
  readonly maxTouchPoints?: number;
}

/** Detects iOS Safari, iPadOS desktop-class Safari, Android Chrome, or standalone PWA mode. */
export function detectInstallPlatform(input: InstallDetectionInput): InstallPlatform {
  if (input.isStandalone || input.iosStandalone === true) return "standalone";
  if (/iphone|ipad|ipod/i.test(input.userAgent)) return "ios";
  if (/macintosh/i.test(input.userAgent) && (input.maxTouchPoints ?? 0) > 1) return "ios";
  if (/android/i.test(input.userAgent)) return "android";
  return "ios";
}

/** Determines whether the guided PWA install banner should be displayed. */
export function shouldShowInstallBanner(input: {
  readonly platform: InstallPlatform;
  readonly dismissed: boolean;
}): boolean {
  return input.platform !== "standalone" && !input.dismissed;
}

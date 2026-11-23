import { urlBase64ToUint8Array } from "@/domain/notifications";

export interface PushSupportStatus {
  readonly supported: boolean;
  readonly requiresIosHomeScreen: boolean;
  readonly permission: NotificationPermission | "unsupported";
}

export type BrowserPushSubscribeOutcome =
  | {
      readonly ok: true;
      readonly endpoint: string;
      readonly keys: { readonly p256dh: string; readonly auth: string };
    }
  | { readonly ok: false; readonly message: string };

export type BrowserPushUnsubscribeOutcome =
  | { readonly ok: true; readonly endpoint: string | null }
  | { readonly ok: false; readonly message: string };

function isIosUserAgent(userAgent: string): boolean {
  return /iphone|ipad|ipod/i.test(userAgent);
}

function hasStandaloneProp(nav: Navigator): nav is Navigator & { readonly standalone?: boolean } {
  return "standalone" in nav;
}

function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = hasStandaloneProp(window.navigator) && window.navigator.standalone === true;
  return window.matchMedia("(display-mode: standalone)").matches || iosStandalone;
}

/** Detects whether browser Web Push notifications are supported in the current PWA context. */
export function detectPushSupport(): PushSupportStatus {
  if (typeof window === "undefined") {
    return { supported: false, requiresIosHomeScreen: false, permission: "unsupported" };
  }
  const requiresIosHomeScreen =
    isIosUserAgent(window.navigator.userAgent) && !isStandaloneDisplay();
  const hasApis =
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  return {
    supported: hasApis,
    requiresIosHomeScreen,
    permission: hasApis ? Notification.permission : "unsupported",
  };
}

function bufferToBase64Url(buf: ArrayBuffer | null): string | null {
  if (buf === null) return null;
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function extractSubscriptionKeys(sub: PushSubscription): {
  readonly p256dh: string | null;
  readonly auth: string | null;
} {
  const json = sub.toJSON();
  const p256dh = json.keys?.["p256dh"] ?? bufferToBase64Url(sub.getKey("p256dh"));
  const auth = json.keys?.["auth"] ?? bufferToBase64Url(sub.getKey("auth"));
  return { p256dh, auth };
}

function formatBrowserPushError(err: unknown, fallback: string): string {
  return err instanceof Error && err.message.trim().length > 0 ? err.message : fallback;
}

async function registerAndSubscribe(vapidPublicKey: string): Promise<BrowserPushSubscribeOutcome> {
  const registration =
    (await navigator.serviceWorker.getRegistration("/")) ??
    (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));
  const { p256dh, auth } = extractSubscriptionKeys(subscription);
  if (p256dh === null || auth === null) {
    return { ok: false, message: "Browser returned incomplete Web Push encryption keys." };
  }
  return { ok: true, endpoint: subscription.endpoint, keys: { p256dh, auth } };
}

/** Checks whether this browser currently holds an active Web Push subscription. */
export async function getBrowserPushSubscriptionStatus(): Promise<boolean> {
  const support = detectPushSupport();
  if (!support.supported) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (registration === undefined) return false;
    return (await registration.pushManager.getSubscription()) !== null;
  } catch {
    // Recovery fallback when service worker storage is restricted or unavailable.
    return false;
  }
}

/** Requests notification permission and registers a PushSubscription against the root service worker. */
export async function subscribeBrowserPush(
  vapidPublicKey: string,
): Promise<BrowserPushSubscribeOutcome> {
  const support = detectPushSupport();
  if (!support.supported) {
    return {
      ok: false,
      message: support.requiresIosHomeScreen
        ? "Install Monster Rats to your iOS Home Screen first to enable Web Push."
        : "Web Push notifications require an HTTPS-enabled browser with service worker support.",
    };
  }
  try {
    const permission =
      Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") {
      return { ok: false, message: "Browser notification permission was denied." };
    }
    return await registerAndSubscribe(vapidPublicKey);
  } catch (err) {
    return {
      ok: false,
      message: formatBrowserPushError(err, "Failed to subscribe to Web Push notifications."),
    };
  }
}

/** Unsubscribes the active browser PushSubscription if present. */
export async function unsubscribeBrowserPush(): Promise<BrowserPushUnsubscribeOutcome> {
  const support = detectPushSupport();
  if (!support.supported) return { ok: true, endpoint: null };
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (registration === undefined) return { ok: true, endpoint: null };
    const existing = await registration.pushManager.getSubscription();
    if (existing === null) return { ok: true, endpoint: null };
    const endpoint = existing.endpoint;
    await existing.unsubscribe();
    return { ok: true, endpoint };
  } catch (err) {
    return {
      ok: false,
      message: formatBrowserPushError(err, "Failed to unsubscribe from Web Push notifications."),
    };
  }
}

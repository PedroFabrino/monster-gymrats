"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { shouldShowInstallBanner, type InstallPlatform } from "@/domain/platform";
import { useUi } from "@/state/UiProvider";
import { detectBrowserInstallPlatform } from "./browser-install-platform";

const DISMISS_KEY = "monster-rats:install-banner-dismissed";
let memoryDismissed = false;

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

function readDismissedFlag(): boolean {
  if (memoryDismissed) return true;
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return memoryDismissed;
  }
}

function persistDismissedFlag(): void {
  memoryDismissed = true;
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // In-memory dismissal flag remains set when storage is restricted.
  }
}

function isBeforeInstallPromptEvent(event: Event): event is BeforeInstallPromptEvent {
  return "prompt" in event && typeof event.prompt === "function";
}

function bannerCopy(
  platform: InstallPlatform,
  hasNativePrompt: boolean,
): { readonly title: string; readonly detail: string } {
  if (hasNativePrompt) {
    return {
      title: "Install Monster Rats",
      detail: "Add to your home screen for one-tap camera Check-Ins.",
    };
  }
  if (platform === "android") {
    return {
      title: "Install Monster Rats",
      detail: "Add to your Android home screen for instant camera Check-Ins.",
    };
  }
  return {
    title: "Add to Home Screen",
    detail: "Install on iOS Safari via Share for full-screen mode & alerts.",
  };
}

function useInstallBannerState() {
  const [platform, setPlatform] = useState<InstallPlatform | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setPlatform(detectBrowserInstallPlatform());
    setDismissed(readDismissedFlag());
    const onBeforeInstall = (event: Event) => {
      if (!isBeforeInstallPromptEvent(event)) return;
      event.preventDefault();
      setDeferredPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const dismiss = () => {
    setDismissed(true);
    persistDismissedFlag();
  };

  return {
    platform,
    dismissed,
    deferredPrompt,
    clearDeferred: () => setDeferredPrompt(null),
    dismiss,
  };
}

function BannerActions({
  hasNativePrompt,
  onAction,
  onDismiss,
}: {
  readonly hasNativePrompt: boolean;
  readonly onAction: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="press shrink-0 rounded-full bg-volt px-3 py-1.5 text-xs font-bold text-void"
        onClick={onAction}
      >
        {hasNativePrompt ? "Install" : "Guide"}
      </button>
      <button
        type="button"
        aria-label="Dismiss install banner"
        onClick={onDismiss}
        className="press rounded-full p-1 text-ink-muted hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </>
  );
}

function InstallBannerRow({
  platform,
  hasNativePrompt,
  onAction,
  onDismiss,
}: {
  readonly platform: InstallPlatform;
  readonly hasNativePrompt: boolean;
  readonly onAction: () => void;
  readonly onDismiss: () => void;
}) {
  const copy = bannerCopy(platform, hasNativePrompt);
  return (
    <div className="border-b border-volt/25 bg-carbon/90 px-4 py-2.5 backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-volt/15 text-volt">
          <Download className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-ink">{copy.title}</p>
          <p className="truncate text-[11px] text-ink-muted">{copy.detail}</p>
        </div>
        <BannerActions
          hasNativePrompt={hasNativePrompt}
          onAction={onAction}
          onDismiss={onDismiss}
        />
      </div>
    </div>
  );
}

/** OS-aware install banner prompting mobile browser users toward standalone PWA installation. */
export function InstallPromptBanner() {
  const { openSheet } = useUi();
  const { platform, dismissed, deferredPrompt, clearDeferred, dismiss } = useInstallBannerState();

  if (platform === null || !shouldShowInstallBanner({ platform, dismissed })) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt === null) {
      openSheet({ kind: "install" });
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") dismiss();
    } catch {
      openSheet({ kind: "install" });
    } finally {
      clearDeferred();
    }
  };

  return (
    <InstallBannerRow
      platform={platform}
      hasNativePrompt={deferredPrompt !== null}
      onAction={() => void handleInstallClick()}
      onDismiss={dismiss}
    />
  );
}

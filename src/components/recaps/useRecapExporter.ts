"use client";

import { useState } from "react";
import { useUi } from "@/state/UiProvider";
import { downloadRecapPng, shareRecapCard } from "./share-recap";

export interface RecapExportConfig {
  readonly renderBlob: () => Promise<Blob | null>;
  readonly filename: string;
  readonly title: string;
  readonly text: string;
  readonly shareToast?: string;
  readonly copyToast?: string;
  readonly downloadToast?: string;
}

async function runShareExport(
  config: RecapExportConfig,
  showToast: (message: string) => void,
): Promise<void> {
  const blob = await config.renderBlob();
  const outcome = await shareRecapCard({
    blob,
    filename: config.filename,
    title: config.title,
    text: config.text,
  });
  if (outcome === "shared_image" || outcome === "shared_text") {
    showToast(config.shareToast ?? "Shared recap card!");
  } else if (outcome === "copied") {
    showToast(config.copyToast ?? "Recap summary copied to clipboard");
  } else if (outcome === "failed") {
    showToast("Could not share recap on this device.");
  }
}

/** Provides loading-guarded PNG share and download actions for Challenge and Wrapped recap cards. */
export function useRecapExporter(config: RecapExportConfig | null) {
  const { showToast } = useUi();
  const [busy, setBusy] = useState(false);

  const share = async () => {
    if (config === null || busy) return;
    setBusy(true);
    try {
      await runShareExport(config, showToast);
    } catch {
      showToast("Failed to share recap card");
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (config === null || busy) return;
    setBusy(true);
    try {
      const blob = await config.renderBlob();
      if (downloadRecapPng(blob, config.filename)) {
        showToast(config.downloadToast ?? "Recap PNG downloaded");
      } else {
        showToast("Unable to generate recap PNG");
      }
    } catch {
      showToast("Failed to download recap PNG");
    } finally {
      setBusy(false);
    }
  };

  return { busy, share, download };
}

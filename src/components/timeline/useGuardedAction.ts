"use client";

import { useEffect, useRef, useState } from "react";
import { useUi } from "@/state/UiProvider";

/** Guards async timeline actions against double-submit, unhandled throws, and post-unmount state updates. */
export function useGuardedAction() {
  const { showToast } = useUi();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = async (
    task: () => Promise<string | null>,
    okMessage: string,
    onDone?: () => void,
  ): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const err = await task();
      if (!mountedRef.current) return;
      if (err === null) {
        showToast(okMessage);
        onDone?.();
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  return { busy, run };
}

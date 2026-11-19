export const DEFAULT_TIMEOUT_MS = 10_000;

function linkAbortSignal(
  controller: AbortController,
  externalSignal: AbortSignal | null | undefined,
): () => void {
  if (externalSignal === undefined || externalSignal === null) {
    return () => {};
  }
  const onAbort = () => controller.abort(externalSignal.reason);
  if (externalSignal.aborted) {
    onAbort();
    return () => {};
  }
  externalSignal.addEventListener("abort", onAbort, { once: true });
  return () => externalSignal.removeEventListener("abort", onAbort);
}

/** Executes fetch with a mandatory timeout AbortController while respecting caller cancellation. */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const cleanupSignal = linkAbortSignal(controller, init.signal);
  const timerId = setTimeout(
    () => controller.abort(new Error("External request timed out")),
    timeoutMs,
  );
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timerId);
    cleanupSignal();
  }
}

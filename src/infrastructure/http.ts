import { z } from "zod";

export const DEFAULT_TIMEOUT_MS = 10_000;

const ApiErrorMessageSchema = z.object({
  error: z.object({
    message: z.string(),
  }),
});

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

/** Extracts an API error envelope message or returns the caller fallback message. */
export async function readApiErrorMessage(
  response: Response,
  fallbackMessage: string,
): Promise<string> {
  try {
    const raw: unknown = await response.json();
    const parsed = ApiErrorMessageSchema.safeParse(raw);
    return parsed.success ? parsed.data.error.message : fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}

/** Performs a timeout-protected JSON request, rethrowing AbortError and normalizing failures. */
export async function fetchJsonRequest(
  url: string,
  options: {
    readonly method: "GET" | "POST" | "PATCH" | "DELETE";
    readonly fallbackMessage: string;
    readonly body?: unknown;
    readonly signal?: AbortSignal | undefined;
  },
): Promise<
  { readonly ok: true; readonly raw: unknown } | { readonly ok: false; readonly message: string }
> {
  try {
    const baseInit: RequestInit = {
      method: options.method,
      ...(options.body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(options.body),
          }),
    };
    const init = options.signal === undefined ? baseInit : { ...baseInit, signal: options.signal };
    const response = await fetchWithTimeout(url, init);
    if (!response.ok) {
      return { ok: false, message: await readApiErrorMessage(response, options.fallbackMessage) };
    }
    return { ok: true, raw: await response.json() };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (error instanceof SyntaxError) {
      return { ok: false, message: "Unexpected server response format" };
    }
    return { ok: false, message: options.fallbackMessage };
  }
}

/** Performs a timeout-protected JSON GET request, rethrowing AbortError and normalizing failures. */
export async function fetchJsonGet(
  url: string,
  fallbackMessage: string,
  signal?: AbortSignal,
): Promise<
  { readonly ok: true; readonly raw: unknown } | { readonly ok: false; readonly message: string }
> {
  return fetchJsonRequest(url, { method: "GET", fallbackMessage, signal });
}

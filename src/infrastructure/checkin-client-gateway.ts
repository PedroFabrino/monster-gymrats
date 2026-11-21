import type {
  BarcodeIdentifyResponse,
  BrowserCheckInGateway,
  CatalogListResponse,
  CreateCheckInClientOutcome,
  VisionIdentifyResponse,
} from "@/application/ports";
import type { CreateCheckInInput } from "@/domain/check-in";
import { fetchWithTimeout } from "@/infrastructure/http";
import {
  BarcodeIdentifySuccessSchema,
  CatalogListSuccessSchema,
  CheckInApiErrorSchema,
  CreateCheckInSuccessSchema,
  VisionIdentifySuccessSchema,
} from "./checkin-api-schemas";

const VISION_HTTP_TIMEOUT_MS = 20_000;

async function readErrorEnvelope(
  response: Response,
  fallbackMessage: string,
): Promise<{ readonly code: string; readonly message: string }> {
  try {
    const raw: unknown = await response.json();
    const parsed = CheckInApiErrorSchema.safeParse(raw);
    return parsed.success
      ? { code: parsed.data.error.code, message: parsed.data.error.message }
      : { code: "HTTP_ERROR", message: fallbackMessage };
  } catch {
    return { code: "HTTP_ERROR", message: fallbackMessage };
  }
}

async function postIdentifyJson(
  payload: unknown,
  signal?: AbortSignal,
): Promise<
  { readonly ok: true; readonly raw: unknown } | { readonly ok: false; readonly message: string }
> {
  try {
    const init: RequestInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    };
    const response = await fetchWithTimeout(
      "/api/check-ins/identify",
      signal === undefined ? init : { ...init, signal },
      VISION_HTTP_TIMEOUT_MS,
    );
    if (!response.ok) {
      const err = await readErrorEnvelope(response, "Identification request failed");
      return { ok: false, message: err.message };
    }
    return { ok: true, raw: await response.json() };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, message: "Network error contacting can identification service" };
  }
}

async function identifyByVision(
  photoDataUrl: string,
  signal?: AbortSignal,
): Promise<VisionIdentifyResponse> {
  const res = await postIdentifyJson({ mode: "vision", photoDataUrl }, signal);
  if (!res.ok) return res;
  const parsed = VisionIdentifySuccessSchema.safeParse(res.raw);
  if (!parsed.success) {
    return { ok: false, message: "Unexpected response from can recognition service" };
  }
  return { ok: true, mode: "vision", detection: parsed.data.detection, result: parsed.data.result };
}

async function identifyByBarcode(
  barcode: string,
  signal?: AbortSignal,
): Promise<BarcodeIdentifyResponse> {
  const res = await postIdentifyJson({ mode: "barcode", barcode }, signal);
  if (!res.ok) return res;
  const parsed = BarcodeIdentifySuccessSchema.safeParse(res.raw);
  if (!parsed.success) {
    return { ok: false, message: "Unexpected response from barcode lookup" };
  }
  return { ok: true, mode: "barcode", flavor: parsed.data.flavor };
}

async function createCheckIn(
  input: CreateCheckInInput,
  signal?: AbortSignal,
): Promise<CreateCheckInClientOutcome> {
  try {
    const init: RequestInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    };
    const response = await fetchWithTimeout(
      "/api/check-ins",
      signal === undefined ? init : { ...init, signal },
    );
    if (!response.ok) {
      const err = await readErrorEnvelope(response, "Failed to post Check-In");
      return { ok: false, code: err.code, message: err.message };
    }
    const raw: unknown = await response.json();
    const parsed = CreateCheckInSuccessSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, code: "INVALID_RESPONSE", message: "Unexpected server response" };
    }
    return {
      ok: true,
      checkIn: parsed.data.checkIn,
      flavorRequest: parsed.data.flavorRequest,
      ...(parsed.data.shares === undefined ? {} : { shares: parsed.data.shares }),
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, code: "NETWORK_ERROR", message: "Network error while posting Check-In" };
  }
}

async function listCatalog(signal?: AbortSignal): Promise<CatalogListResponse> {
  try {
    const init: RequestInit = signal === undefined ? { method: "GET" } : { method: "GET", signal };
    const response = await fetchWithTimeout("/api/catalog", init);
    if (!response.ok) {
      const err = await readErrorEnvelope(response, "Failed to load Flavor catalog");
      return { ok: false, message: err.message };
    }
    const raw: unknown = await response.json();
    const parsed = CatalogListSuccessSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, message: "Unexpected catalog response" };
    }
    return { ok: true, brands: parsed.data.brands, flavors: parsed.data.flavors };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, message: "Network error loading Flavor catalog" };
  }
}

/** Creates the production browser Check-In client backed by Next.js API routes. */
export function createBrowserCheckInGateway(): BrowserCheckInGateway {
  return { listCatalog, identifyByVision, identifyByBarcode, createCheckIn };
}

import type {
  BrowserAnalyticsGateway,
  GlobalFlavorCountsOutcome,
  PersonalAnalyticsOutcome,
} from "@/application/ports";
import { fetchJsonGet } from "@/infrastructure/http";
import type { TimeWindow } from "@/types/domain";
import {
  GlobalFlavorCountsSuccessSchema,
  PersonalAnalyticsSuccessSchema,
} from "./analytics-api-schemas";

async function getPersonalAnalytics(
  query: { readonly window: TimeWindow; readonly offBrand: boolean; readonly month?: string },
  signal?: AbortSignal,
): Promise<PersonalAnalyticsOutcome> {
  const params = new URLSearchParams({
    window: query.window,
    offBrand: String(query.offBrand),
  });
  if (query.month !== undefined) params.set("month", query.month);
  const res = await fetchJsonGet(
    `/api/analytics/personal?${params.toString()}`,
    "Failed to load personal analytics",
    signal,
  );
  if (!res.ok) return res;
  const parsed = PersonalAnalyticsSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, message: "Unexpected personal analytics response" };
}

async function getGlobalFlavorCounts(
  query: { readonly window: TimeWindow; readonly offBrand: boolean },
  signal?: AbortSignal,
): Promise<GlobalFlavorCountsOutcome> {
  const params = new URLSearchParams({
    window: query.window,
    offBrand: String(query.offBrand),
  });
  const res = await fetchJsonGet(
    `/api/analytics/global?${params.toString()}`,
    "Failed to load global Flavor counts",
    signal,
  );
  if (!res.ok) return res;
  const parsed = GlobalFlavorCountsSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, message: "Unexpected global Flavor counts response" };
}

/** Creates the production browser Analytics API client backed by Next.js route handlers. */
export function createBrowserAnalyticsGateway(): BrowserAnalyticsGateway {
  return { getPersonalAnalytics, getGlobalFlavorCounts };
}

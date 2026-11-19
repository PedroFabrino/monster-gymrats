import type { AnalyticsService } from "@/application/analytics-service";
import { jsonError, mapDomainError, pickQueryParams } from "@/app/api/http-helpers";

/** Handles GET /api/analytics/personal returning timezone-aware Streak, Dex, and Counts. */
export async function handleGetPersonalAnalytics(
  request: Request,
  service: AnalyticsService | null,
): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Analytics service is not configured",
    });
  }
  try {
    const query = pickQueryParams(request.url, ["window", "offBrand", "month"]);
    const data = await service.getPersonalAnalytics(query);
    return Response.json(data, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load personal analytics");
  }
}

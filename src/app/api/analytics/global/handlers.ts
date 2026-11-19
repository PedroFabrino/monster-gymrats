import type { AnalyticsService } from "@/application/analytics-service";
import { mapDomainError, pickQueryParams } from "@/app/api/http-helpers";

/** Handles GET /api/analytics/global returning privacy-safe canonical Flavor rankings. */
export async function handleGetGlobalFlavorCounts(
  request: Request,
  service: AnalyticsService,
): Promise<Response> {
  try {
    const query = pickQueryParams(request.url, ["window", "offBrand"]);
    const data = await service.getGlobalFlavorCounts(query);
    return Response.json(data, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load global Flavor counts");
  }
}

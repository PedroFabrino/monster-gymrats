import type { RecapService } from "@/application/recap-service";
import { mapDomainError, pickQueryParams, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/recaps/wrapped returning Personal or Club Monthly/Yearly/All-Time Wrapped stats. */
export async function handleGetWrappedRecap(
  request: Request,
  service: RecapService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Recap service is not configured");
  try {
    const query = pickQueryParams(request.url, ["scope", "period", "clubId"]);
    const recap = await service.getWrappedRecap(query);
    return Response.json({ recap }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Wrapped recap");
  }
}

import type { CheckInService } from "@/application/check-in-service";
import { jsonError, mapDomainError, parseRequestJson } from "@/app/api/http-helpers";

/** Handles GET /api/check-ins returning the authenticated Member's Check-Ins. */
export async function handleGetCheckIns(service: CheckInService | null): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Check-In service is not configured",
    });
  }
  try {
    const checkIns = await service.listMyCheckIns();
    return Response.json({ checkIns }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to load Check-Ins");
  }
}

/** Handles POST /api/check-ins validating duplicates, EXIF/retroactive limits, and creation. */
export async function handlePostCheckIn(
  request: Request,
  service: CheckInService | null,
): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Check-In service is not configured",
    });
  }
  const parsed = await parseRequestJson(request);
  if (!parsed.ok) {
    return jsonError({
      status: 400,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON",
    });
  }
  try {
    const outcome = await service.createCheckIn(parsed.data);
    return Response.json(outcome, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to create Check-In");
  }
}

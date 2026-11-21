import type { ClubService } from "@/application/club-service";
import {
  jsonError,
  mapDomainError,
  parseRequestJson,
  pickQueryParams,
} from "@/app/api/http-helpers";

/** Handles GET /api/clubs/[id] returning Club leaderboard, flavor counts, crowns, and Dex. */
export async function handleGetClubDetail(
  request: Request,
  clubId: string,
  service: ClubService | null,
): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Club service is not configured",
    });
  }
  try {
    const query = pickQueryParams(request.url, ["window"]);
    const detail = await service.getClubDetail(clubId, query);
    return Response.json(detail, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Club details");
  }
}

/** Handles PATCH /api/clubs/[id] updating Club name, tagline, photo rule, or invite code. */
export async function handleUpdateClubSettings(
  request: Request,
  clubId: string,
  service: ClubService | null,
): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Club service is not configured",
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
    const club = await service.updateClubSettings(clubId, parsed.data);
    return Response.json({ club }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to update Club settings");
  }
}

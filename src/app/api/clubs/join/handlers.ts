import type { ClubService } from "@/application/club-service";
import { jsonError, mapDomainError, parseRequestJson } from "@/app/api/http-helpers";

/** Handles POST /api/clubs/join adding the authenticated Member via Club invite code. */
export async function handleJoinClub(
  request: Request,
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
    const club = await service.joinClubByCode(parsed.data);
    return Response.json({ club }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to join Club");
  }
}

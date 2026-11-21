import type { ClubService } from "@/application/club-service";
import { jsonError, mapDomainError, parseRequestJson } from "@/app/api/http-helpers";

/** Handles GET /api/clubs returning the authenticated Member's joined permanent Clubs. */
export async function handleGetMyClubs(service: ClubService | null): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Club service is not configured",
    });
  }
  try {
    const clubs = await service.listMyClubs();
    return Response.json({ clubs }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Clubs");
  }
}

/** Handles POST /api/clubs creating a permanent Club with invite code and settings. */
export async function handleCreateClub(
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
    const club = await service.createClub(parsed.data);
    return Response.json({ club }, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to create Club");
  }
}

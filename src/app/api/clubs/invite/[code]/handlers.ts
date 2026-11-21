import type { ClubService } from "@/application/club-service";
import { mapDomainError } from "@/app/api/http-helpers";

/** Handles GET /api/clubs/invite/[code] returning a public privacy-safe Club invite preview. */
export async function handleGetClubInvitePreview(
  code: string,
  service: ClubService,
): Promise<Response> {
  try {
    const preview = await service.getInvitePreview(code);
    return Response.json(preview, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Club invite preview");
  }
}

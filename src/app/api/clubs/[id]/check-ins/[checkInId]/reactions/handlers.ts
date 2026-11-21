import type { ClubTimelineService } from "@/application/club-timeline-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles POST /api/clubs/[id]/check-ins/[checkInId]/reactions toggling emoji reactions. */
export async function handleToggleReaction(
  request: Request,
  params: { readonly clubId: string; readonly checkInId: string },
  service: ClubTimelineService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Club Timeline service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const result = await ready.service.toggleReaction(params.clubId, params.checkInId, ready.data);
    return Response.json(result, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to update reaction");
  }
}

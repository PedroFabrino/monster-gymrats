import type { ClubTimelineService } from "@/application/club-timeline-service";
import { mapDomainError, parseServiceJson, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/clubs/[id]/timeline returning unified Club Timeline feed. */
export async function handleGetClubTimeline(
  clubId: string,
  service: ClubTimelineService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Club Timeline service is not configured");
  try {
    const timeline = await service.getClubTimeline(clubId);
    return Response.json(timeline, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Club Timeline");
  }
}

/** Handles POST /api/clubs/[id]/timeline sending a Club Timeline chat message. */
export async function handleSendClubChat(
  request: Request,
  clubId: string,
  service: ClubTimelineService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Club Timeline service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const message = await ready.service.sendChatMessage(clubId, ready.data);
    return Response.json({ message }, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to send chat message");
  }
}

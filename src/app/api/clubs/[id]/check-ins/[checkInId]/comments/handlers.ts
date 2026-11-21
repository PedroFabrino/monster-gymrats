import type { ClubTimelineService } from "@/application/club-timeline-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles POST /api/clubs/[id]/check-ins/[checkInId]/comments adding a thread reply. */
export async function handleAddComment(
  request: Request,
  params: { readonly clubId: string; readonly checkInId: string },
  service: ClubTimelineService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Club Timeline service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const comment = await ready.service.addComment(params.clubId, params.checkInId, ready.data);
    return Response.json({ comment }, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to post comment");
  }
}

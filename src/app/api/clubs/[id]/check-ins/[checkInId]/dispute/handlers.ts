import type { ClubTimelineService } from "@/application/club-timeline-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles POST /api/clubs/[id]/check-ins/[checkInId]/dispute opening a Call BS Dispute. */
export async function handleOpenDispute(
  request: Request,
  params: { readonly clubId: string; readonly checkInId: string },
  service: ClubTimelineService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Club Timeline service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const result = await ready.service.openDispute(params.clubId, params.checkInId, ready.data);
    return Response.json(result, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to open Dispute");
  }
}

/** Handles PATCH /api/clubs/[id]/check-ins/[checkInId]/dispute voting or admin resolution. */
export async function handlePatchDispute(
  request: Request,
  params: { readonly clubId: string; readonly checkInId: string },
  service: ClubTimelineService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Club Timeline service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const result = await ready.service.patchDispute(params.clubId, params.checkInId, ready.data);
    return Response.json(result, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to update Dispute");
  }
}

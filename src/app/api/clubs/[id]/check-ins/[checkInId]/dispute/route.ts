import { createClubTimelineServiceFromRequest } from "@/infrastructure/supabase/club-timeline-composition";
import { handleOpenDispute, handlePatchDispute } from "./handlers";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string; readonly checkInId: string }> },
) {
  const { id, checkInId } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handleOpenDispute(request, { clubId: id, checkInId }, service);
}

export async function PATCH(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string; readonly checkInId: string }> },
) {
  const { id, checkInId } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handlePatchDispute(request, { clubId: id, checkInId }, service);
}

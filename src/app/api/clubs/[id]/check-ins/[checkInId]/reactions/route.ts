import { createClubTimelineServiceFromRequest } from "@/infrastructure/supabase/club-timeline-composition";
import { handleToggleReaction } from "./handlers";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string; readonly checkInId: string }> },
) {
  const { id, checkInId } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handleToggleReaction(request, { clubId: id, checkInId }, service);
}

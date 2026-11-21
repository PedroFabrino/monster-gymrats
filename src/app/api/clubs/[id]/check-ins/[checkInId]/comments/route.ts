import { createClubTimelineServiceFromRequest } from "@/infrastructure/supabase/club-timeline-composition";
import { handleAddComment } from "./handlers";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string; readonly checkInId: string }> },
) {
  const { id, checkInId } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handleAddComment(request, { clubId: id, checkInId }, service);
}

import { createClubTimelineServiceFromRequest } from "@/infrastructure/supabase/club-timeline-composition";
import { handleGetClubTimeline, handleSendClubChat } from "./handlers";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handleGetClubTimeline(id, service);
}

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createClubTimelineServiceFromRequest();
  return handleSendClubChat(request, id, service);
}

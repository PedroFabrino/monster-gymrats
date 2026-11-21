import { createClubServiceFromRequest } from "@/infrastructure/supabase/club-composition";
import { handleJoinClub } from "./handlers";

export async function POST(request: Request) {
  const service = await createClubServiceFromRequest();
  return handleJoinClub(request, service);
}

import { createClubServiceFromRequest } from "@/infrastructure/supabase/club-composition";
import { handleCreateClub, handleGetMyClubs } from "./handlers";

export async function GET() {
  const service = await createClubServiceFromRequest();
  return handleGetMyClubs(service);
}

export async function POST(request: Request) {
  const service = await createClubServiceFromRequest();
  return handleCreateClub(request, service);
}

import { createChallengeServiceFromRequest } from "@/infrastructure/supabase/challenge-composition";
import { handleCreateChallenge, handleListChallenges } from "./handlers";

export async function GET() {
  const service = await createChallengeServiceFromRequest();
  return handleListChallenges(service);
}

export async function POST(request: Request) {
  const service = await createChallengeServiceFromRequest();
  return handleCreateChallenge(request, service);
}

import { createChallengeServiceFromRequest } from "@/infrastructure/supabase/challenge-composition";
import { handleEnrollChallenge } from "./handlers";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createChallengeServiceFromRequest();
  return handleEnrollChallenge(request, id, service);
}

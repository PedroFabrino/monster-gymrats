import { createChallengeServiceFromRequest } from "@/infrastructure/supabase/challenge-composition";
import { handleGetChallengeDetail } from "./handlers";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createChallengeServiceFromRequest();
  return handleGetChallengeDetail(id, service);
}

import { createRecapServiceFromRequest } from "@/infrastructure/supabase/recap-composition";
import { handleDispatchChallengeRecap, handleGetChallengeRecap } from "./handlers";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createRecapServiceFromRequest();
  return handleGetChallengeRecap(id, service);
}

export async function POST(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createRecapServiceFromRequest();
  return handleDispatchChallengeRecap(id, service);
}

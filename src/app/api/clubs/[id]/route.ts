import { createClubServiceFromRequest } from "@/infrastructure/supabase/club-composition";
import { handleGetClubDetail, handleUpdateClubSettings } from "./handlers";

export async function GET(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createClubServiceFromRequest();
  return handleGetClubDetail(request, id, service);
}

export async function PATCH(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const service = await createClubServiceFromRequest();
  return handleUpdateClubSettings(request, id, service);
}

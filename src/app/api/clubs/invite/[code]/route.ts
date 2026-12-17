import { guardConfiguration } from "@/app/api/http-helpers";
import { createPublicClubService } from "@/infrastructure/supabase/club-composition";
import { handleGetClubInvitePreview } from "./handlers";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly code: string }> },
) {
  const { code } = await context.params;
  return guardConfiguration(async () => {
    const service = await createPublicClubService();
    return handleGetClubInvitePreview(code, service);
  });
}

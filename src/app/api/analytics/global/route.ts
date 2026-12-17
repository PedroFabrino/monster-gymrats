import { guardConfiguration } from "@/app/api/http-helpers";
import { createPublicAnalyticsService } from "@/infrastructure/supabase/analytics-composition";
import { handleGetGlobalFlavorCounts } from "./handlers";

export async function GET(request: Request) {
  return guardConfiguration(async () => {
    const service = await createPublicAnalyticsService();
    return handleGetGlobalFlavorCounts(request, service);
  });
}

import { createPublicAnalyticsService } from "@/infrastructure/supabase/analytics-composition";
import { handleGetGlobalFlavorCounts } from "./handlers";

export async function GET(request: Request) {
  const service = await createPublicAnalyticsService();
  return handleGetGlobalFlavorCounts(request, service);
}

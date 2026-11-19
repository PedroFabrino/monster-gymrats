import { createPersonalAnalyticsServiceFromRequest } from "@/infrastructure/supabase/analytics-composition";
import { handleGetPersonalAnalytics } from "./handlers";

export async function GET(request: Request) {
  const service = await createPersonalAnalyticsServiceFromRequest();
  return handleGetPersonalAnalytics(request, service);
}

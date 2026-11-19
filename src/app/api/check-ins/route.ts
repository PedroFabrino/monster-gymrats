import { createCheckInServiceFromRequest } from "@/infrastructure/supabase/catalog-composition";
import { handleGetCheckIns, handlePostCheckIn } from "./handlers";

export async function GET() {
  const service = await createCheckInServiceFromRequest();
  return handleGetCheckIns(service);
}

export async function POST(request: Request) {
  const service = await createCheckInServiceFromRequest();
  return handlePostCheckIn(request, service);
}

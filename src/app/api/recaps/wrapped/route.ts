import { createRecapServiceFromRequest } from "@/infrastructure/supabase/recap-composition";
import { handleGetWrappedRecap } from "./handlers";

export async function GET(request: Request) {
  const service = await createRecapServiceFromRequest();
  return handleGetWrappedRecap(request, service);
}

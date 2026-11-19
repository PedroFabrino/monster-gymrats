import { createProfileServiceFromRequest } from "@/infrastructure/supabase/composition";
import { handleGetSession } from "./handlers";

export async function GET() {
  const service = await createProfileServiceFromRequest();
  return handleGetSession(service);
}

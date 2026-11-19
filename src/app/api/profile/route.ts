import { createProfileServiceFromRequest } from "@/infrastructure/supabase/composition";
import { handleGetProfile, handlePutProfile } from "./handlers";

export async function GET() {
  const service = await createProfileServiceFromRequest();
  return handleGetProfile(service);
}

export async function PUT(request: Request) {
  const service = await createProfileServiceFromRequest();
  return handlePutProfile(request, service);
}

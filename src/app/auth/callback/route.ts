import { createAuthCodeExchangeFromRequest } from "@/infrastructure/supabase/composition";
import { handleAuthCallback } from "./handlers";

export async function GET(request: Request) {
  const gateway = await createAuthCodeExchangeFromRequest();
  return handleAuthCallback(request, gateway);
}

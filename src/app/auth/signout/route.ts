import { createSignOutGatewayFromRequest } from "@/infrastructure/supabase/composition";
import { handleSignOut } from "./handlers";

export async function POST() {
  const gateway = await createSignOutGatewayFromRequest();
  return handleSignOut(gateway);
}

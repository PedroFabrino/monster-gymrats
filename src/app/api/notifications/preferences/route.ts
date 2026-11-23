import { createNotificationServiceFromRequest } from "@/infrastructure/supabase/notification-composition";
import { handleUpdateNotificationPrefs } from "./handlers";

export async function PATCH(request: Request) {
  const service = await createNotificationServiceFromRequest();
  return handleUpdateNotificationPrefs(request, service);
}

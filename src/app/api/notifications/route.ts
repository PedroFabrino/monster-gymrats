import { createNotificationServiceFromRequest } from "@/infrastructure/supabase/notification-composition";
import { handleGetNotifications, handleMarkNotificationsRead } from "./handlers";

export async function GET() {
  const service = await createNotificationServiceFromRequest();
  return handleGetNotifications(service);
}

export async function PATCH(request: Request) {
  const service = await createNotificationServiceFromRequest();
  return handleMarkNotificationsRead(request, service);
}

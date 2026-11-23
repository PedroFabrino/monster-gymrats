import { createNotificationServiceFromRequest } from "@/infrastructure/supabase/notification-composition";
import { handleSubscribePush, handleUnsubscribePush } from "./handlers";

export async function POST(request: Request) {
  const service = await createNotificationServiceFromRequest();
  return handleSubscribePush(request, service);
}

export async function DELETE(request: Request) {
  const service = await createNotificationServiceFromRequest();
  return handleUnsubscribePush(request, service);
}

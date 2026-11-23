import type { NotificationService } from "@/application/notification-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles POST /api/notifications/push-subscriptions saving a PWA Web Push subscription. */
export async function handleSubscribePush(
  request: Request,
  service: NotificationService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Notification service is not configured");
  if (!ready.ok) return ready.response;
  try {
    await ready.service.subscribePush(ready.data);
    return Response.json({ subscribed: true }, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to save Web Push subscription");
  }
}

/** Handles DELETE /api/notifications/push-subscriptions removing a Web Push subscription. */
export async function handleUnsubscribePush(
  request: Request,
  service: NotificationService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Notification service is not configured");
  if (!ready.ok) return ready.response;
  try {
    await ready.service.unsubscribePush(ready.data);
    return Response.json({ subscribed: false }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to remove Web Push subscription");
  }
}

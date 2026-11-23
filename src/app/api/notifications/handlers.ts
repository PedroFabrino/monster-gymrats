import type { NotificationService } from "@/application/notification-service";
import { mapDomainError, parseServiceJson, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/notifications returning member inbox, preferences, and VAPID key. */
export async function handleGetNotifications(
  service: NotificationService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Notification service is not configured");
  try {
    const inbox = await service.getInbox();
    return Response.json(inbox, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load notifications");
  }
}

/** Handles PATCH /api/notifications marking notifications as read for the signed-in Member. */
export async function handleMarkNotificationsRead(
  request: Request,
  service: NotificationService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Notification service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const result = await ready.service.markRead(ready.data);
    return Response.json(result, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to mark notifications read");
  }
}

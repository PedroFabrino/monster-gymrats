import type { NotificationService } from "@/application/notification-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles PATCH /api/notifications/preferences updating the signed-in Member's toggles. */
export async function handleUpdateNotificationPrefs(
  request: Request,
  service: NotificationService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Notification service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const prefs = await ready.service.updatePreferences(ready.data);
    return Response.json({ prefs }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to update notification preferences");
  }
}

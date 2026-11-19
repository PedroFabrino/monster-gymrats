import { UnauthorizedError } from "@/application/errors";
import type { MemberProfileService } from "@/application/member-profile-service";

/** Handles GET /api/auth/session without failing when unauthenticated or unconfigured. */
export async function handleGetSession(service: MemberProfileService | null): Promise<Response> {
  if (service === null) {
    return Response.json(
      { configured: false, authenticated: false, user: null, profile: null },
      { status: 200 },
    );
  }
  try {
    const view = await service.getMyProfile();
    return Response.json(
      {
        configured: true,
        authenticated: true,
        user: view.user,
        profile: view.profile,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json(
        { configured: true, authenticated: false, user: null, profile: null },
        { status: 200 },
      );
    }
    return Response.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to inspect session" } },
      { status: 500 },
    );
  }
}

import type { AuthSignOutGateway } from "@/application/ports";

/** Handles POST /auth/signout through the injected AuthSignOutGateway. */
export async function handleSignOut(gateway: AuthSignOutGateway | null): Promise<Response> {
  if (gateway === null) {
    return Response.json({ ok: true, configured: false }, { status: 200 });
  }
  try {
    await gateway.signOut();
    return Response.json({ ok: true, configured: true }, { status: 200 });
  } catch {
    return Response.json(
      { error: { code: "SIGNOUT_FAILED", message: "Failed to sign out" } },
      { status: 500 },
    );
  }
}

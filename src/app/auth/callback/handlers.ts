import type { AuthCodeExchangeGateway } from "@/application/ports";
import { sanitizeNextPath } from "@/domain/auth";

function redirectAuthError(origin: string, code: string): Response {
  return Response.redirect(new URL(`/auth?error=${encodeURIComponent(code)}`, origin), 302);
}

/** Handles OAuth / magic-link PKCE code exchange and safe relative redirection. */
export async function handleAuthCallback(
  request: Request,
  gateway: AuthCodeExchangeGateway | null,
): Promise<Response> {
  const url = new URL(request.url);
  if (gateway === null) {
    return redirectAuthError(url.origin, "auth_unavailable");
  }
  const code = url.searchParams.get("code");
  if (code === null || code.trim().length === 0) {
    return redirectAuthError(url.origin, "missing_code");
  }
  try {
    const ok = await gateway.exchangeCodeForSession(code);
    if (!ok) {
      return redirectAuthError(url.origin, "auth_callback_failed");
    }
  } catch {
    return redirectAuthError(url.origin, "auth_callback_failed");
  }
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));
  return Response.redirect(new URL(nextPath, url.origin), 302);
}

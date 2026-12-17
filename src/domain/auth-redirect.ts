import { sanitizeNextPath } from "./auth";

/** Client session lifecycle states; structurally matches the AuthProvider status union. */
export type SessionStatus =
  "loading" | "authenticated" | "unauthenticated" | "unconfigured" | "error";

const PUBLIC_PREFIXES: readonly string[] = ["/auth", "/join", "/api"];

/** True for routes reachable while signed out: auth screens, invite landing, and API routes. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Returns the `/auth` redirect target for a signed-out visitor on a protected route, else null. */
export function resolveAuthRedirect(input: {
  readonly pathname: string;
  readonly search: string;
  readonly signedIn: boolean;
}): string | null {
  if (input.signedIn || isPublicPath(input.pathname)) return null;
  const next = sanitizeNextPath(`${input.pathname}${input.search}`);
  return `/auth?next=${encodeURIComponent(next)}`;
}

/** True while the shell must show a splash instead of app content (and mock data) on protected routes. */
export function shouldShowAuthSplash(input: {
  readonly status: SessionStatus;
  readonly hasProfile: boolean;
  readonly pathname: string;
}): boolean {
  if (isPublicPath(input.pathname)) return false;
  if (input.status === "loading" || input.status === "unauthenticated") return true;
  if (input.status === "error") return true;
  return input.status === "authenticated" && !input.hasProfile;
}

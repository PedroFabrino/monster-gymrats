import { z } from "zod";

export interface AuthUser {
  readonly id: string;
  readonly email: string | null;
  readonly suggestedName: string;
  readonly avatarUrl: string | null;
}

export const OAuthProviderSchema = z.enum(["google", "discord"]);
export type OAuthProvider = z.infer<typeof OAuthProviderSchema>;

export const EmailMagicLinkSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const EmailPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const DEFAULT_POST_AUTH_PATH = "/clubs";

function hasControlChars(raw: string): boolean {
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function hasSafePrefix(raw: string): boolean {
  return raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\");
}

function isSameOriginRelativeUrl(resolved: URL): boolean {
  return (
    resolved.origin === "https://app.invalid" &&
    resolved.pathname.startsWith("/") &&
    !resolved.pathname.startsWith("//")
  );
}

/** Sanitizes post-auth redirect targets to safe same-origin relative paths. */
export function sanitizeNextPath(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw.length === 0) return DEFAULT_POST_AUTH_PATH;
  if (hasControlChars(raw) || !hasSafePrefix(raw)) return DEFAULT_POST_AUTH_PATH;
  try {
    const resolved = new URL(raw, "https://app.invalid");
    return isSameOriginRelativeUrl(resolved)
      ? `${resolved.pathname}${resolved.search}`
      : DEFAULT_POST_AUTH_PATH;
  } catch {
    return DEFAULT_POST_AUTH_PATH;
  }
}

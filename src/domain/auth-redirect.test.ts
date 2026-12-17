import { describe, expect, it } from "vitest";
import { isPublicPath, resolveAuthRedirect, shouldShowAuthSplash } from "./auth-redirect";

describe("isPublicPath", () => {
  it("allows auth, join, and api routes but not app routes", () => {
    for (const path of ["/auth", "/auth/callback", "/join/night-shift", "/api/catalog"]) {
      expect(isPublicPath(path)).toBe(true);
    }
    for (const path of ["/", "/clubs", "/clubs/night-shift", "/stats", "/authors", "/joint"]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });
});

describe("resolveAuthRedirect", () => {
  it("redirects signed-out visitors on protected routes to /auth with a safe next path", () => {
    expect(resolveAuthRedirect({ pathname: "/clubs", search: "?tab=chat", signedIn: false })).toBe(
      `/auth?next=${encodeURIComponent("/clubs?tab=chat")}`,
    );
  });

  it("does not redirect signed-in members or public routes", () => {
    expect(resolveAuthRedirect({ pathname: "/clubs", search: "", signedIn: true })).toBeNull();
    expect(resolveAuthRedirect({ pathname: "/join/abc", search: "", signedIn: false })).toBeNull();
    expect(resolveAuthRedirect({ pathname: "/auth", search: "", signedIn: false })).toBeNull();
  });

  it("falls back to the default next path for unsafe targets", () => {
    const target = resolveAuthRedirect({ pathname: "//evil.example", search: "", signedIn: false });
    expect(target).not.toBeNull();
    expect(decodeURIComponent(target?.split("next=")[1] ?? "")).not.toContain("evil.example");
  });
});

describe("shouldShowAuthSplash", () => {
  const base = { hasProfile: true, pathname: "/clubs" } as const;

  it("shows the splash while loading or signed out on protected routes", () => {
    expect(shouldShowAuthSplash({ ...base, status: "loading" })).toBe(true);
    expect(shouldShowAuthSplash({ ...base, status: "unauthenticated" })).toBe(true);
  });

  it("shows the splash on session errors for protected routes only", () => {
    expect(shouldShowAuthSplash({ ...base, status: "error" })).toBe(true);
    expect(shouldShowAuthSplash({ ...base, status: "error", pathname: "/auth" })).toBe(false);
  });

  it("shows the splash for signed-in members without a profile", () => {
    expect(shouldShowAuthSplash({ ...base, status: "authenticated", hasProfile: false })).toBe(
      true,
    );
  });

  it("never shows the splash on public routes, for ready members, or in preview mode", () => {
    expect(shouldShowAuthSplash({ ...base, status: "loading", pathname: "/auth" })).toBe(false);
    expect(shouldShowAuthSplash({ ...base, status: "authenticated" })).toBe(false);
    expect(shouldShowAuthSplash({ ...base, status: "unconfigured" })).toBe(false);
  });
});

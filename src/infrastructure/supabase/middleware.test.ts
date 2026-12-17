import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface CookieToSet {
  readonly name: string;
  readonly value: string;
  readonly options: { readonly path: string };
}
interface CookieAdapter {
  readonly setAll: (cookies: readonly CookieToSet[]) => void;
}
interface GetUserResult {
  readonly data: { readonly user: { readonly id: string } | null };
  readonly error: unknown;
}

const mocks = vi.hoisted(() => ({
  configured: true,
  getUser: vi.fn<() => Promise<GetUserResult>>(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { readonly cookies: CookieAdapter }) => ({
    auth: {
      getUser: () => {
        opts.cookies.setAll([{ name: "sb-token", value: "v", options: { path: "/" } }]);
        return mocks.getUser();
      },
    },
  }),
}));

vi.mock("@/infrastructure/env", () => ({
  getPublicEnv: () => ({ supabaseUrl: "https://sb.test", supabaseAnonKey: "anon" }),
  isSupabaseConfigured: () => mocks.configured,
}));

import { refreshSupabaseSession } from "./middleware";

const signedOut: GetUserResult = { data: { user: null }, error: null };

describe("refreshSupabaseSession", () => {
  beforeEach(() => {
    mocks.configured = true;
    mocks.getUser.mockReset();
  });

  it("redirects signed-out visitors to /auth with next and keeps refreshed cookies", async () => {
    mocks.getUser.mockResolvedValue(signedOut);
    const res = await refreshSupabaseSession(new NextRequest("https://x.test/clubs?tab=a"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toMatch(/\/auth\?next=%2Fclubs%3Ftab%3Da$/);
    expect(res.cookies.get("sb-token")?.value).toBe("v");
  });

  it("does not redirect signed-in users", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    const res = await refreshSupabaseSession(new NextRequest("https://x.test/clubs"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("does not redirect public routes", async () => {
    mocks.getUser.mockResolvedValue(signedOut);
    const res = await refreshSupabaseSession(new NextRequest("https://x.test/join/abc"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("does not redirect when Supabase is unconfigured", async () => {
    mocks.configured = false;
    const res = await refreshSupabaseSession(new NextRequest("https://x.test/clubs"));
    expect(res.headers.get("location")).toBeNull();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("does not redirect during a retryable Supabase outage", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthRetryableFetchError("down", 503),
    });
    const res = await refreshSupabaseSession(new NextRequest("https://x.test/clubs"));
    expect(res.headers.get("location")).toBeNull();
  });
});

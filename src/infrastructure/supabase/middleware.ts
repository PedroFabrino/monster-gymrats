import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { resolveAuthRedirect } from "@/domain/auth-redirect";
import { getPublicEnv, isSupabaseConfigured } from "@/infrastructure/env";
import { fetchWithTimeout } from "@/infrastructure/http";

/** A Supabase outage (retryable fetch error) must not be treated as a signed-out visitor. */
function shouldSkipRedirect(error: unknown): boolean {
  return error !== null && isAuthRetryableFetchError(error);
}

/** Refreshes Supabase SSR auth cookies on incoming requests when Supabase is configured. */
export async function refreshSupabaseSession(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next({ request });
  const env = getPublicEnv();
  if (!isSupabaseConfigured(env)) {
    return response;
  }

  let mutableResponse = response;
  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { fetch: fetchWithTimeout },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        mutableResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          mutableResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (shouldSkipRedirect(error)) return mutableResponse;
  const target = resolveAuthRedirect({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    signedIn: data.user !== null,
  });
  if (target === null) return mutableResponse;
  const redirect = NextResponse.redirect(new URL(target, request.url));
  for (const cookie of mutableResponse.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

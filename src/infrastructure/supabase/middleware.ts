import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv, isSupabaseConfigured } from "@/infrastructure/env";
import { fetchWithTimeout } from "@/infrastructure/http";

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

  await supabase.auth.getUser();
  return mutableResponse;
}

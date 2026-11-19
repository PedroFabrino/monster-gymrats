import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getPublicEnv, isSupabaseConfigured } from "@/infrastructure/env";
import { fetchWithTimeout } from "@/infrastructure/http";

function isReadOnlyCookiesError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Cookies can only be modified");
}

/** Creates a server-side Supabase client bound to Next.js request cookies, or null if unconfigured. */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const env = getPublicEnv();
  if (!isSupabaseConfigured(env)) return null;
  const cookieStore = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { fetch: fetchWithTimeout },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          try {
            cookieStore.set(name, value, options);
          } catch (error) {
            if (isReadOnlyCookiesError(error)) return;
            throw error;
          }
        }
      },
    },
  });
}

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv, isSupabaseConfigured } from "@/infrastructure/env";
import { fetchWithTimeout } from "@/infrastructure/http";

/** Creates a browser Supabase client configured with request timeouts, or null if unconfigured. */
export function createSupabaseBrowserClient(): SupabaseClient | null {
  const env = getPublicEnv();
  if (!isSupabaseConfigured(env)) return null;
  return createBrowserClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { fetch: fetchWithTimeout },
  });
}

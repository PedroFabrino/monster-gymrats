import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv, isSupabaseConfigured } from "@/infrastructure/env";
import { fetchWithTimeout } from "@/infrastructure/http";
import { getServerEnv } from "@/infrastructure/server-env";

/** Creates a server-only Supabase service-role client, or null when env keys are absent. */
export function createSupabaseServiceRoleClient(): SupabaseClient | null {
  const pub = getPublicEnv();
  const srv = getServerEnv();
  if (!isSupabaseConfigured(pub) || srv.supabaseServiceRoleKey === null) {
    return null;
  }
  return createClient(pub.supabaseUrl, srv.supabaseServiceRoleKey, {
    global: { fetch: fetchWithTimeout },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

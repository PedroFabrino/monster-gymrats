import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { CatalogService } from "@/application/catalog-service";
import { getPublicEnv } from "@/infrastructure/env";
import { getServerEnv } from "@/infrastructure/server-env";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { EmptyCheckInRepository } from "./in-memory-catalog";

/** Idempotently seeds all canonical Brands and Monster/off-brand Flavors into Supabase. */
export async function seedCatalogInSupabase(client: SupabaseClient): Promise<{
  readonly brandsCount: number;
  readonly flavorsCount: number;
}> {
  const service = new CatalogService({
    auth: { getCurrentUser: async () => null },
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    checkIns: new EmptyCheckInRepository(),
    vision: {
      analyzeCanPhoto: async () => {
        throw new Error("Vision is unused during catalog seeding");
      },
    },
    clock: { nowIso: () => new Date().toISOString() },
    ids: { nextId: () => globalThis.crypto.randomUUID() },
  });
  return service.seedCanonicalCatalog();
}

/** Seeds the canonical catalog using validated environment URL + service-role credentials. */
export async function seedCatalogFromEnv(): Promise<{
  readonly brandsCount: number;
  readonly flavorsCount: number;
}> {
  const { supabaseUrl } = getPublicEnv();
  const { supabaseServiceRoleKey } = getServerEnv();
  if (supabaseUrl === null || supabaseServiceRoleKey === null) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  }
  const client = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return seedCatalogInSupabase(client);
}

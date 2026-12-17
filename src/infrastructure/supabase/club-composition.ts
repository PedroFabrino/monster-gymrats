import { ClubService } from "@/application/club-service";
import type { Clock, IdGenerator } from "@/application/ports";
import { assertPreviewFallbackAllowed } from "@/infrastructure/preview-fallback";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { createSupabaseClubTableStore } from "./club-store";
import { SupabaseClubRepository } from "./club-repository";
import { SeededCatalogRepository } from "./in-memory-catalog";
import { SeededClubRepository } from "./seeded-club-repository";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

const CRYPTO_IDS: IdGenerator = {
  nextId: () => globalThis.crypto.randomUUID(),
};

/** Builds an authenticated-capable ClubService, or null when Supabase env is absent. */
export async function createClubServiceFromRequest(): Promise<ClubService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new ClubService({
    auth: new SupabaseAuthSessionGateway(client),
    clubs: new SupabaseClubRepository(createSupabaseClubTableStore(client)),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

/** Builds a public ClubService for invite previews, falling back when Supabase env is absent. */
export async function createPublicClubService(): Promise<ClubService> {
  const authed = await createClubServiceFromRequest();
  if (authed !== null) return authed;
  assertPreviewFallbackAllowed(process.env.NODE_ENV, "Club invites");
  return new ClubService({
    auth: { getCurrentUser: async () => null },
    clubs: new SeededClubRepository(),
    catalog: new SeededCatalogRepository(),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

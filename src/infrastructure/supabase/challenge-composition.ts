import { ChallengeService } from "@/application/challenge-service";
import type { Clock, IdGenerator } from "@/application/ports";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { SupabaseChallengeRepository } from "./challenge-repository";
import { createSupabaseChallengeTableStore } from "./challenge-store";
import { SupabaseClubRepository } from "./club-repository";
import { createSupabaseClubTableStore } from "./club-store";
import { createNotificationDispatcherForClient } from "./notification-composition";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

const CRYPTO_IDS: IdGenerator = {
  nextId: () => globalThis.crypto.randomUUID(),
};

/** Builds an authenticated-capable ChallengeService, or null when Supabase env is absent. */
export async function createChallengeServiceFromRequest(): Promise<ChallengeService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new ChallengeService({
    auth: new SupabaseAuthSessionGateway(client),
    challenges: new SupabaseChallengeRepository(createSupabaseChallengeTableStore(client)),
    clubs: new SupabaseClubRepository(createSupabaseClubTableStore(client)),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    notifications: createNotificationDispatcherForClient(client),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

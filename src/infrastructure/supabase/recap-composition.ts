import type { Clock } from "@/application/ports";
import { RecapService } from "@/application/recap-service";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { SupabaseChallengeRepository } from "./challenge-repository";
import { createSupabaseChallengeTableStore } from "./challenge-store";
import { createSupabaseCheckInTableStore, SupabaseCheckInRepository } from "./check-in-repository";
import { SupabaseClubRepository } from "./club-repository";
import { createSupabaseClubTableStore } from "./club-store";
import {
  createSupabaseMemberTableStore,
  SupabaseMemberProfileRepository,
} from "./member-profile-repository";
import { createNotificationDispatcherForClient } from "./notification-composition";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

/** Builds a request-scoped RecapService, or null when Supabase env is absent. */
export async function createRecapServiceFromRequest(): Promise<RecapService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new RecapService({
    auth: new SupabaseAuthSessionGateway(client),
    profiles: new SupabaseMemberProfileRepository(createSupabaseMemberTableStore(client)),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    checkIns: new SupabaseCheckInRepository(createSupabaseCheckInTableStore(client)),
    clubs: new SupabaseClubRepository(createSupabaseClubTableStore(client)),
    challenges: new SupabaseChallengeRepository(createSupabaseChallengeTableStore(client)),
    notifications: createNotificationDispatcherForClient(client),
    clock: SYSTEM_CLOCK,
  });
}

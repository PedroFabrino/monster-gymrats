import { ClubTimelineService } from "@/application/club-timeline-service";
import type { Clock, IdGenerator } from "@/application/ports";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { createSupabaseClubTableStore } from "./club-store";
import { SupabaseClubRepository } from "./club-repository";
import { createSupabaseClubTimelineTableStore } from "./club-timeline-store";
import { SupabaseClubTimelineRepository } from "./club-timeline-repository";
import { createNotificationDispatcherForClient } from "./notification-composition";
import { SupabasePhotoStorageGateway } from "./photo-storage";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

const CRYPTO_IDS: IdGenerator = {
  nextId: () => globalThis.crypto.randomUUID(),
};

/** Builds an authenticated-capable ClubTimelineService, or null when Supabase env is absent. */
export async function createClubTimelineServiceFromRequest(): Promise<ClubTimelineService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new ClubTimelineService({
    auth: new SupabaseAuthSessionGateway(client),
    clubs: new SupabaseClubRepository(createSupabaseClubTableStore(client)),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    timeline: new SupabaseClubTimelineRepository(createSupabaseClubTimelineTableStore(client)),
    notifications: createNotificationDispatcherForClient(client),
    photoStorage: new SupabasePhotoStorageGateway(client),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

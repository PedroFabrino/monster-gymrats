import { CatalogService } from "@/application/catalog-service";
import { CheckInService } from "@/application/check-in-service";
import type { Clock, IdGenerator, VisionGateway } from "@/application/ports";
import { assertPreviewFallbackAllowed } from "@/infrastructure/preview-fallback";
import { getServerEnv } from "@/infrastructure/server-env";
import { OpenAiVisionGateway } from "@/infrastructure/vision/openai-vision-gateway";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { createSupabaseCheckInTableStore, SupabaseCheckInRepository } from "./check-in-repository";
import { SupabaseChallengeRepository } from "./challenge-repository";
import { createSupabaseChallengeTableStore } from "./challenge-store";
import { SupabaseClubRepository } from "./club-repository";
import { createSupabaseClubTableStore } from "./club-store";
import { EmptyCheckInRepository, SeededCatalogRepository } from "./in-memory-catalog";
import {
  createSupabaseMemberTableStore,
  SupabaseMemberProfileRepository,
} from "./member-profile-repository";
import { createNotificationDispatcherForClient } from "./notification-composition";
import { SupabasePhotoStorageGateway } from "./photo-storage";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

const CRYPTO_IDS: IdGenerator = {
  nextId: () => globalThis.crypto.randomUUID(),
};

function createVisionGateway(): VisionGateway {
  const env = getServerEnv();
  return new OpenAiVisionGateway({
    baseUrl: env.aiBaseUrl,
    apiKey: env.aiApiKey,
    model: env.aiVisionModel,
    timeoutMs: env.aiVisionTimeoutMs,
  });
}

type SupabaseClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

function buildSupabaseCatalogService(client: SupabaseClient): CatalogService {
  return new CatalogService({
    auth: new SupabaseAuthSessionGateway(client),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    checkIns: new SupabaseCheckInRepository(createSupabaseCheckInTableStore(client)),
    vision: createVisionGateway(),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

/** Builds a CatalogService for public reads / identification, falling back to seeded catalog. */
export async function createPublicCatalogService(): Promise<{
  readonly service: CatalogService;
  readonly configured: boolean;
}> {
  const client = await createSupabaseServerClient();
  if (client === null) {
    assertPreviewFallbackAllowed(process.env.NODE_ENV, "Catalog");
    return {
      configured: false,
      service: new CatalogService({
        auth: { getCurrentUser: async () => null },
        catalog: new SeededCatalogRepository(),
        checkIns: new EmptyCheckInRepository(),
        vision: createVisionGateway(),
        clock: SYSTEM_CLOCK,
        ids: CRYPTO_IDS,
      }),
    };
  }
  return { configured: true, service: buildSupabaseCatalogService(client) };
}

/** Builds an authenticated-capable CatalogService, or null when Supabase env is unconfigured. */
export async function createCatalogServiceFromRequest(): Promise<CatalogService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return buildSupabaseCatalogService(client);
}

/** Builds a request-scoped CheckInService, or null when Supabase env is unconfigured. */
export async function createCheckInServiceFromRequest(): Promise<CheckInService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new CheckInService({
    auth: new SupabaseAuthSessionGateway(client),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    checkIns: new SupabaseCheckInRepository(createSupabaseCheckInTableStore(client)),
    clubs: new SupabaseClubRepository(createSupabaseClubTableStore(client)),
    challenges: new SupabaseChallengeRepository(createSupabaseChallengeTableStore(client)),
    profiles: new SupabaseMemberProfileRepository(createSupabaseMemberTableStore(client)),
    notifications: createNotificationDispatcherForClient(client),
    photoStorage: new SupabasePhotoStorageGateway(client),
    clock: SYSTEM_CLOCK,
    ids: CRYPTO_IDS,
  });
}

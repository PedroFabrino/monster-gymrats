import { AnalyticsService } from "@/application/analytics-service";
import type { Clock } from "@/application/ports";
import { assertPreviewFallbackAllowed } from "@/infrastructure/preview-fallback";
import { SupabaseAuthSessionGateway } from "./auth-session-gateway";
import { createSupabaseCatalogTableStore, SupabaseCatalogRepository } from "./catalog-repository";
import { createSupabaseCheckInTableStore, SupabaseCheckInRepository } from "./check-in-repository";
import { EmptyCheckInRepository, SeededCatalogRepository } from "./in-memory-catalog";
import {
  createSupabaseMemberTableStore,
  SupabaseMemberProfileRepository,
} from "./member-profile-repository";
import { createSupabaseServerClient } from "./server-client";

const SYSTEM_CLOCK: Clock = {
  nowIso: () => new Date().toISOString(),
};

/** Builds an authenticated-capable AnalyticsService, or null when Supabase env is absent. */
export async function createPersonalAnalyticsServiceFromRequest(): Promise<AnalyticsService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new AnalyticsService({
    auth: new SupabaseAuthSessionGateway(client),
    profiles: new SupabaseMemberProfileRepository(createSupabaseMemberTableStore(client)),
    catalog: new SupabaseCatalogRepository(createSupabaseCatalogTableStore(client)),
    checkIns: new SupabaseCheckInRepository(createSupabaseCheckInTableStore(client)),
    clock: SYSTEM_CLOCK,
  });
}

/** Builds a public AnalyticsService, falling back to seeded/empty repos in preview mode. */
export async function createPublicAnalyticsService(): Promise<AnalyticsService> {
  const service = await createPersonalAnalyticsServiceFromRequest();
  if (service !== null) return service;
  assertPreviewFallbackAllowed(process.env.NODE_ENV, "Global analytics");
  return new AnalyticsService({
    auth: { getCurrentUser: async () => null },
    profiles: { findById: async () => null, upsert: async (m) => m },
    catalog: new SeededCatalogRepository(),
    checkIns: new EmptyCheckInRepository(),
    clock: SYSTEM_CLOCK,
  });
}

import type { AuthCodeExchangeGateway, AuthSignOutGateway } from "@/application/ports";
import { MemberProfileService } from "@/application/member-profile-service";
import {
  SupabaseAuthCodeExchangeGateway,
  SupabaseAuthSessionGateway,
  SupabaseAuthSignOutGateway,
} from "./auth-session-gateway";
import {
  createSupabaseMemberTableStore,
  SupabaseMemberProfileRepository,
} from "./member-profile-repository";
import { createSupabaseServerClient } from "./server-client";

/** Builds a request-scoped MemberProfileService, or null when Supabase env is unconfigured. */
export async function createProfileServiceFromRequest(): Promise<MemberProfileService | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new MemberProfileService({
    auth: new SupabaseAuthSessionGateway(client),
    profiles: new SupabaseMemberProfileRepository(createSupabaseMemberTableStore(client)),
  });
}

/** Builds a request-scoped auth code exchange gateway, or null when unconfigured. */
export async function createAuthCodeExchangeFromRequest(): Promise<AuthCodeExchangeGateway | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new SupabaseAuthCodeExchangeGateway(client);
}

/** Builds a request-scoped sign-out gateway, or null when Supabase env is unconfigured. */
export async function createSignOutGatewayFromRequest(): Promise<AuthSignOutGateway | null> {
  const client = await createSupabaseServerClient();
  if (client === null) return null;
  return new SupabaseAuthSignOutGateway(client);
}

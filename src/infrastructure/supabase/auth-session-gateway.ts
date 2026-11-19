import { z } from "zod";
import type {
  AuthCodeExchangeGateway,
  AuthSessionGateway,
  AuthSignOutGateway,
} from "@/application/ports";
import type { AuthUser } from "@/domain/auth";
import { pickSafeHttpUrl } from "@/domain/url";

export interface AuthUserRecord {
  readonly id: string;
  readonly email?: string | undefined;
  readonly user_metadata?: Record<string, unknown>;
}

export interface AuthErrorRecord {
  readonly name: string;
  readonly status?: number | undefined;
  readonly message: string;
}

export interface AuthClientLike {
  readonly auth: {
    getUser(): Promise<{
      readonly data: { readonly user: AuthUserRecord | null };
      readonly error: AuthErrorRecord | null;
    }>;
    exchangeCodeForSession(code: string): Promise<{ readonly error: AuthErrorRecord | null }>;
    signOut(): Promise<{ readonly error: AuthErrorRecord | null }>;
  };
}

const UserMetadataSchema = z.object({
  full_name: z.string().nullish(),
  name: z.string().nullish(),
  user_name: z.string().nullish(),
  avatar_url: z.string().nullish(),
  picture: z.string().nullish(),
});

function deriveSuggestedName(
  metadata: z.infer<typeof UserMetadataSchema>,
  email: string | null,
): string {
  const candidates = [metadata.full_name, metadata.name, metadata.user_name, email?.split("@")[0]];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed !== undefined && trimmed.length > 0) {
      return trimmed.slice(0, 30);
    }
  }
  return "Monster Rat";
}

function mapSupabaseUser(user: AuthUserRecord): AuthUser {
  const parsed = UserMetadataSchema.safeParse(user.user_metadata ?? {});
  const metadata = parsed.success ? parsed.data : {};
  const email = user.email ?? null;
  return {
    id: user.id,
    email,
    suggestedName: deriveSuggestedName(metadata, email),
    avatarUrl: pickSafeHttpUrl(metadata.avatar_url) ?? pickSafeHttpUrl(metadata.picture),
  };
}

function isUnauthenticatedSessionError(error: AuthErrorRecord): boolean {
  return (
    error.name === "AuthSessionMissingError" ||
    error.status === 400 ||
    error.status === 401 ||
    error.status === 403
  );
}

/** Reads the authenticated Supabase user from request cookies. */
export class SupabaseAuthSessionGateway implements AuthSessionGateway {
  public constructor(private readonly client: AuthClientLike) {}

  public async getCurrentUser(): Promise<AuthUser | null> {
    const { data, error } = await this.client.auth.getUser();
    if (data.user !== null) {
      return mapSupabaseUser(data.user);
    }
    if (error === null || isUnauthenticatedSessionError(error)) {
      return null;
    }
    throw new Error(`Failed to verify auth session: ${error.message}`);
  }
}

/** Exchanges an OAuth or PKCE authorization code for a Supabase session cookie. */
export class SupabaseAuthCodeExchangeGateway implements AuthCodeExchangeGateway {
  public constructor(private readonly client: AuthClientLike) {}

  public async exchangeCodeForSession(code: string): Promise<boolean> {
    const { error } = await this.client.auth.exchangeCodeForSession(code);
    return error === null;
  }
}

/** Signs the current Supabase session out on the server. */
export class SupabaseAuthSignOutGateway implements AuthSignOutGateway {
  public constructor(private readonly client: AuthClientLike) {}

  public async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error !== null) {
      throw new Error(`Failed to sign out: ${error.message}`);
    }
  }
}

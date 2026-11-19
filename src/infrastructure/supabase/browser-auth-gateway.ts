import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthFlowOutcome,
  BrowserAuthGateway,
  SaveProfileOutcome,
  SessionLoadResult,
} from "@/application/ports";
import { EmailMagicLinkSchema, EmailPasswordSchema, type OAuthProvider } from "@/domain/auth";
import { fetchWithTimeout } from "@/infrastructure/http";
import type { ProfileUpdate } from "@/types/domain";
import {
  ApiErrorPayloadSchema,
  PutProfileSuccessSchema,
  SessionPayloadSchema,
} from "./auth-api-schemas";
import { createSupabaseBrowserClient } from "./browser-client";

function buildAuthCallbackUrl(nextPath: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}

async function parseErrorJson(response: Response, fallback: string): Promise<string> {
  try {
    const raw: unknown = await response.json();
    const parsed = ApiErrorPayloadSchema.safeParse(raw);
    return parsed.success ? parsed.data.error.message : fallback;
  } catch {
    return fallback;
  }
}

async function loadSessionFromApi(signal?: AbortSignal): Promise<SessionLoadResult> {
  try {
    const init: RequestInit = signal === undefined ? {} : { signal };
    const response = await fetchWithTimeout("/api/auth/session", init);
    if (!response.ok) {
      return { kind: "error", message: `Session request failed (${response.status})` };
    }
    const raw: unknown = await response.json();
    const parsed = SessionPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return { kind: "error", message: "Unexpected session payload" };
    }
    if (!parsed.data.configured) return { kind: "unconfigured" };
    return {
      kind: "ok",
      user: parsed.data.authenticated ? parsed.data.user : null,
      profile: parsed.data.authenticated ? parsed.data.profile : null,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { kind: "error", message: "Unable to verify session" };
  }
}

async function putProfileToApi(input: ProfileUpdate): Promise<SaveProfileOutcome> {
  try {
    const response = await fetchWithTimeout("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      return { ok: false, message: await parseErrorJson(response, "Failed to save profile") };
    }
    const raw: unknown = await response.json();
    const okBody = PutProfileSuccessSchema.safeParse(raw);
    if (!okBody.success) {
      return { ok: false, message: "Unexpected profile response from server" };
    }
    return { ok: true, profile: okBody.data.profile };
  } catch {
    return { ok: false, message: "Network error while saving profile" };
  }
}

async function performSignOut(getClient: () => SupabaseClient | null): Promise<SaveProfileOutcome> {
  try {
    const response = await fetchWithTimeout("/auth/signout", { method: "POST" });
    if (!response.ok) {
      return { ok: false, message: await parseErrorJson(response, "Failed to sign out") };
    }
    const client = getClient();
    if (client !== null) {
      await client.auth.signOut();
    }
    return { ok: true, profile: null };
  } catch {
    return { ok: false, message: "Network error while signing out" };
  }
}

async function performOAuth(
  client: SupabaseClient | null,
  provider: OAuthProvider,
  nextPath: string,
): Promise<AuthFlowOutcome> {
  if (client === null) {
    return { ok: false, message: "Supabase auth is not configured in this environment." };
  }
  try {
    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo: buildAuthCallbackUrl(nextPath) },
    });
    return error === null
      ? { ok: true, completedSession: false, message: "Redirecting..." }
      : { ok: false, message: error.message };
  } catch {
    return { ok: false, message: "Unable to start OAuth sign-in" };
  }
}

async function performMagicLink(
  client: SupabaseClient | null,
  email: string,
  nextPath: string,
): Promise<AuthFlowOutcome> {
  if (client === null) {
    return { ok: false, message: "Supabase auth is not configured in this environment." };
  }
  const parsed = EmailMagicLinkSchema.safeParse({ email });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid email" };
  }
  try {
    const { error } = await client.auth.signInWithOtp({
      email: parsed.data.email,
      options: { emailRedirectTo: buildAuthCallbackUrl(nextPath) },
    });
    return error === null
      ? { ok: true, completedSession: false, message: "Magic link sent. Check your inbox." }
      : { ok: false, message: error.message };
  } catch {
    return { ok: false, message: "Network error sending magic link" };
  }
}

async function performPasswordAuth(input: {
  readonly client: SupabaseClient | null;
  readonly email: string;
  readonly password: string;
  readonly nextPath: string | null;
}): Promise<AuthFlowOutcome> {
  if (input.client === null) {
    return { ok: false, message: "Supabase auth is not configured in this environment." };
  }
  const parsed = EmailPasswordSchema.safeParse({ email: input.email, password: input.password });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check email and password" };
  }
  try {
    if (input.nextPath === null) {
      const { error } = await input.client.auth.signInWithPassword(parsed.data);
      return error === null
        ? { ok: true, completedSession: true, message: "Signed in" }
        : { ok: false, message: error.message };
    }
    const { data, error } = await input.client.auth.signUp({
      ...parsed.data,
      options: { emailRedirectTo: buildAuthCallbackUrl(input.nextPath) },
    });
    if (error !== null) return { ok: false, message: error.message };
    return data.session !== null
      ? { ok: true, completedSession: true, message: "Account created" }
      : { ok: true, completedSession: false, message: "Confirm your email via the link we sent." };
  } catch {
    return { ok: false, message: "Network error during email authentication" };
  }
}

/** Creates the production browser auth gateway backed by API routes and Supabase browser SDK. */
export function createBrowserAuthGateway(): BrowserAuthGateway {
  return {
    loadSession: (signal) => loadSessionFromApi(signal),
    saveProfile: (input) => putProfileToApi(input),
    signOut: () => performSignOut(createSupabaseBrowserClient),
    startOAuth: (provider, nextPath) =>
      performOAuth(createSupabaseBrowserClient(), provider, nextPath),
    sendMagicLink: (email, nextPath) =>
      performMagicLink(createSupabaseBrowserClient(), email, nextPath),
    signInWithPassword: (email, password) =>
      performPasswordAuth({
        client: createSupabaseBrowserClient(),
        email,
        password,
        nextPath: null,
      }),
    signUpWithPassword: (email, password, nextPath) =>
      performPasswordAuth({ client: createSupabaseBrowserClient(), email, password, nextPath }),
  };
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  AuthFlowOutcome,
  BrowserAuthGateway,
  SaveProfileOutcome,
  SessionLoadResult,
} from "@/application/ports";
import type { AuthUser, OAuthProvider } from "@/domain/auth";
import { isPreviewFallbackAllowed } from "@/domain/preview-fallback";
import { ProfileInputSchema } from "@/domain/profile";
import { ServiceUnavailable } from "@/components/ServiceUnavailable";
import { createBrowserAuthGateway } from "@/infrastructure/supabase/browser-auth-gateway";
import type { Member } from "@/types/domain";
import { useAppState } from "./AppStateProvider";
import type { AppAction, ProfileUpdate } from "./app-state";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "unconfigured" | "error";

interface AuthStore {
  readonly status: AuthStatus;
  readonly configured: boolean;
  readonly error: string | null;
  readonly user: AuthUser | null;
  readonly profile: Member | null;
  readonly refreshSession: () => Promise<void>;
  readonly saveProfile: (input: ProfileUpdate) => Promise<SaveProfileOutcome>;
  readonly signOut: () => Promise<SaveProfileOutcome>;
  readonly startOAuth: (provider: OAuthProvider, nextPath: string) => Promise<AuthFlowOutcome>;
  readonly sendMagicLink: (email: string, nextPath: string) => Promise<AuthFlowOutcome>;
  readonly signInWithPassword: (email: string, password: string) => Promise<AuthFlowOutcome>;
  readonly signUpWithPassword: (
    email: string,
    password: string,
    nextPath: string,
  ) => Promise<AuthFlowOutcome>;
}

interface SessionSnapshot {
  readonly status: AuthStatus;
  readonly configured: boolean;
  readonly error: string | null;
  readonly user: AuthUser | null;
  readonly profile: Member | null;
}

const INITIAL_SESSION: SessionSnapshot = {
  status: "loading",
  configured: false,
  error: null,
  user: null,
  profile: null,
};

const AuthContext = createContext<AuthStore | null>(null);

/** True when an unconfigured client must fail closed instead of showing preview data. */
export function shouldBlockUnconfigured(status: AuthStatus, nodeEnv: string | undefined): boolean {
  return status === "unconfigured" && !isPreviewFallbackAllowed(nodeEnv);
}

function mapLoadResult(result: SessionLoadResult): SessionSnapshot {
  if (result.kind === "unconfigured") {
    return { status: "unconfigured", configured: false, error: null, user: null, profile: null };
  }
  if (result.kind === "error") {
    return { status: "error", configured: true, error: result.message, user: null, profile: null };
  }
  return {
    status: result.user !== null ? "authenticated" : "unauthenticated",
    configured: true,
    error: null,
    user: result.user,
    profile: result.profile,
  };
}

function hydrateAction(profile: Member): AppAction {
  return {
    type: "hydrate_profile",
    profile: {
      displayName: profile.displayName,
      handle: profile.handle,
      avatarColor: profile.avatarColor,
      avatarUrl: profile.avatarUrl,
      timezone: profile.timezone,
      signatureFlavorId: profile.signatureFlavorId,
    },
  };
}

/** Reducer actions that sync app state with a loaded session: clear seed data once configured, then hydrate the profile. */
export function sessionSyncActions(result: SessionLoadResult): readonly AppAction[] {
  const next = mapLoadResult(result);
  const clear: readonly AppAction[] = next.configured ? [{ type: "clear_seed_world" }] : [];
  return next.profile === null ? clear : [...clear, hydrateAction(next.profile)];
}

function validateProfileDraft(input: ProfileUpdate): SaveProfileOutcome {
  const parsed = ProfileInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid profile input" };
  }
  return { ok: true, profile: null };
}

function useSessionLifecycle(gateway: BrowserAuthGateway) {
  const { dispatch } = useAppState();
  const [session, setSession] = useState<SessionSnapshot>(INITIAL_SESSION);

  const applyResult = useCallback(
    (result: SessionLoadResult) => {
      const next = mapLoadResult(result);
      setSession(next);
      for (const action of sessionSyncActions(result)) dispatch(action);
    },
    [dispatch],
  );

  const refreshSession = useCallback(async () => {
    try {
      applyResult(await gateway.loadSession());
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      applyResult({ kind: "error", message: "Unable to verify session" });
    }
  }, [applyResult, gateway]);

  useEffect(() => {
    const controller = new AbortController();
    void gateway
      .loadSession(controller.signal)
      .then(applyResult)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        applyResult({ kind: "error", message: "Unable to verify session" });
      });
    return () => controller.abort();
  }, [applyResult, gateway]);

  return { session, setSession, refreshSession, dispatch };
}

function unavailableProfileMessage(status: AuthStatus): string {
  return status === "loading" || status === "error"
    ? "Session is unavailable right now. Please retry."
    : "Sign in required before saving your profile";
}

function useSaveProfileAction(
  gateway: BrowserAuthGateway,
  lifecycle: ReturnType<typeof useSessionLifecycle>,
) {
  const { session, setSession, dispatch } = lifecycle;
  return useCallback(
    async (input: ProfileUpdate): Promise<SaveProfileOutcome> => {
      const check = validateProfileDraft(input);
      if (!check.ok) return check;
      const sanitized: ProfileUpdate = { ...input, displayName: input.displayName.trim() };
      if (session.status === "unconfigured") {
        dispatch({ type: "update_profile", profile: sanitized });
        return { ok: true, profile: null };
      }
      if (session.status !== "authenticated") {
        return { ok: false, message: unavailableProfileMessage(session.status) };
      }
      const result = await gateway.saveProfile(sanitized);
      if (result.ok && result.profile !== null) {
        dispatch(hydrateAction(result.profile));
        setSession((prev) => ({ ...prev, profile: result.profile }));
      }
      return result;
    },
    [dispatch, gateway, session.status, setSession],
  );
}

/** Provides request-backed Supabase auth session state and profile persistence actions. */
export function AuthProvider({
  children,
  gateway,
}: {
  readonly children: ReactNode;
  readonly gateway?: BrowserAuthGateway;
}) {
  const activeGateway = useMemo(() => gateway ?? createBrowserAuthGateway(), [gateway]);
  const lifecycle = useSessionLifecycle(activeGateway);
  const saveProfile = useSaveProfileAction(activeGateway, lifecycle);

  const signOut = useCallback(async (): Promise<SaveProfileOutcome> => {
    const outcome = await activeGateway.signOut();
    if (!outcome.ok) return outcome;
    lifecycle.dispatch({ type: "reset_profile" });
    await lifecycle.refreshSession();
    return outcome;
  }, [activeGateway, lifecycle]);

  const value = useMemo<AuthStore>(
    () => ({
      ...lifecycle.session,
      refreshSession: lifecycle.refreshSession,
      saveProfile,
      signOut,
      startOAuth: activeGateway.startOAuth,
      sendMagicLink: activeGateway.sendMagicLink,
      signInWithPassword: activeGateway.signInWithPassword,
      signUpWithPassword: activeGateway.signUpWithPassword,
    }),
    [activeGateway, lifecycle.refreshSession, lifecycle.session, saveProfile, signOut],
  );

  const blocked = shouldBlockUnconfigured(lifecycle.session.status, process.env.NODE_ENV);
  return (
    <AuthContext.Provider value={value}>
      {blocked ? <ServiceUnavailable /> : children}
    </AuthContext.Provider>
  );
}

/** Reads the current AuthStore inside AuthProvider. */
export function useAuth(): AuthStore {
  const store = useContext(AuthContext);
  if (store === null) throw new Error("useAuth must be used inside AuthProvider");
  return store;
}

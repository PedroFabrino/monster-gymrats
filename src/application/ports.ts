import type { AuthUser, OAuthProvider } from "@/domain/auth";
import type { Member, ProfileUpdate } from "@/types/domain";

export interface AuthSessionGateway {
  getCurrentUser(): Promise<AuthUser | null>;
}

export interface MemberProfileRepository {
  findById(id: string): Promise<Member | null>;
  upsert(member: Member): Promise<Member>;
}

export interface AuthCodeExchangeGateway {
  exchangeCodeForSession(code: string): Promise<boolean>;
}

export interface AuthSignOutGateway {
  signOut(): Promise<void>;
}

export type SessionLoadResult =
  | { readonly kind: "unconfigured" }
  | { readonly kind: "ok"; readonly user: AuthUser | null; readonly profile: Member | null }
  | { readonly kind: "error"; readonly message: string };

export type SaveProfileOutcome =
  | { readonly ok: true; readonly profile: Member | null }
  | { readonly ok: false; readonly message: string };

export type AuthFlowOutcome =
  | { readonly ok: true; readonly completedSession: boolean; readonly message: string }
  | { readonly ok: false; readonly message: string };

export interface BrowserAuthGateway {
  loadSession(signal?: AbortSignal): Promise<SessionLoadResult>;
  saveProfile(input: ProfileUpdate): Promise<SaveProfileOutcome>;
  signOut(): Promise<SaveProfileOutcome>;
  startOAuth(provider: OAuthProvider, nextPath: string): Promise<AuthFlowOutcome>;
  sendMagicLink(email: string, nextPath: string): Promise<AuthFlowOutcome>;
  signInWithPassword(email: string, password: string): Promise<AuthFlowOutcome>;
  signUpWithPassword(email: string, password: string, nextPath: string): Promise<AuthFlowOutcome>;
}

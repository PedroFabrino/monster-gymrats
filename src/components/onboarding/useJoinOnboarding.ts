"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUser } from "@/domain/auth";
import type { ClubInvitePreview } from "@/domain/club";
import { detectBrowserTimezone } from "@/domain/profile";
import type { ProfileUpdate } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useClubGateway, useClubInvalidation } from "@/state/ClubGatewayProvider";
import { useUi } from "@/state/UiProvider";
import type { Member } from "@/types/domain";
import { useProfileSave } from "./useProfileSave";

function mergeAuthenticatedProfile(
  prev: ProfileUpdate,
  saved: Member | null,
  user: AuthUser | null,
): ProfileUpdate {
  if (saved !== null) {
    return {
      displayName: saved.displayName,
      avatarColor: saved.avatarColor,
      avatarUrl: saved.avatarUrl,
      timezone: saved.timezone,
      signatureFlavorId: saved.signatureFlavorId,
    };
  }
  if (user === null) return prev;
  return { ...prev, displayName: user.suggestedName, avatarUrl: user.avatarUrl ?? prev.avatarUrl };
}

function resolveJoinStep(
  requestedStep: "invite" | "flair",
  authStatus: ReturnType<typeof useAuth>["status"],
): "invite" | "flair" {
  if (authStatus === "authenticated") return "flair";
  if (authStatus === "unconfigured") return requestedStep;
  return "invite";
}

async function completeClubMembership(input: {
  readonly preview: ClubInvitePreview;
  readonly configured: boolean;
  readonly authenticated: boolean;
  readonly clubGateway: ReturnType<typeof useClubGateway>;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateClubs: () => void;
}): Promise<
  | { readonly ok: true; readonly clubId: string; readonly name: string }
  | { readonly ok: false; readonly message: string }
> {
  if (input.configured && !input.authenticated) {
    return { ok: false, message: "Sign in required to join this Club." };
  }
  if (!input.configured) {
    input.dispatch({ type: "join_club", clubId: input.preview.id });
    return { ok: true, clubId: input.preview.id, name: input.preview.name };
  }
  try {
    const joined = await input.clubGateway.joinClubByCode(input.preview.inviteCode);
    if (!joined.ok) return joined;
    input.dispatch({ type: "upsert_club", club: joined.club });
    input.invalidateClubs();
    return { ok: true, clubId: joined.club.id, name: joined.club.name };
  } catch {
    return { ok: false, message: "Network error while joining Club." };
  }
}

function useOnboardingProfile(me: Member, setStep: (s: "invite" | "flair") => void) {
  const auth = useAuth();
  const [profile, setProfile] = useState<ProfileUpdate>(() => ({
    displayName: me.displayName,
    avatarColor: me.avatarColor,
    avatarUrl: me.avatarUrl,
    timezone: me.timezone,
    signatureFlavorId: me.signatureFlavorId,
  }));

  useEffect(() => {
    setProfile((prev) => ({ ...prev, timezone: detectBrowserTimezone() }));
  }, []);

  useEffect(() => {
    if (auth.status !== "authenticated") return;
    setStep("flair");
    setProfile((prev) => mergeAuthenticatedProfile(prev, auth.profile, auth.user));
  }, [auth.status, auth.profile, auth.user, setStep]);

  return { auth, profile, setProfile };
}

function useAutoJoinEffect(input: {
  readonly enabled: boolean;
  readonly userId: string | null;
  readonly inviteCode: string;
  readonly onJoin: () => Promise<void>;
}) {
  const autoJoinedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!input.enabled || input.userId === null) return;
    const key = `${input.userId}:${input.inviteCode}`;
    if (autoJoinedKeyRef.current === key) return;
    autoJoinedKeyRef.current = key;
    void input.onJoin();
  }, [input]);
}

function navigateAfterJoin(
  router: ReturnType<typeof useRouter>,
  clubId: string,
  replaceRoute: boolean,
) {
  if (replaceRoute) router.replace(`/clubs/${clubId}`);
  else router.push(`/clubs/${clubId}`);
}

function useMembershipAction(input: {
  readonly preview: ClubInvitePreview;
  readonly configured: boolean;
  readonly authenticated: boolean;
}) {
  const { dispatch } = useAppState();
  const clubGateway = useClubGateway();
  const { invalidateClubs } = useClubInvalidation();
  const { showToast } = useUi();
  const router = useRouter();
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const joinNow = useCallback(
    async (replaceRoute: boolean) => {
      setJoining(true);
      setJoinError(null);
      try {
        const res = await completeClubMembership({
          ...input,
          clubGateway,
          dispatch,
          invalidateClubs,
        });
        if (!res.ok) return setJoinError(res.message);
        showToast(`Welcome to ${res.name}`);
        navigateAfterJoin(router, res.clubId, replaceRoute);
      } finally {
        setJoining(false);
      }
    },
    [input, clubGateway, dispatch, invalidateClubs, showToast, router],
  );

  return { joinNow, joinError, setJoinError, joining };
}

function canAutoJoin(auth: ReturnType<typeof useAuth>): boolean {
  return (
    auth.configured &&
    auth.status === "authenticated" &&
    auth.profile !== null &&
    auth.user !== null
  );
}

/** Coordinates invite-link auth/onboarding state and automatic post-login Club membership. */
export function useJoinOnboarding(
  preview: ClubInvitePreview,
  me: Member,
  initialStep: "invite" | "flair",
) {
  const { saving, error, runSave } = useProfileSave();
  const [step, setStep] = useState<"invite" | "flair">(initialStep);
  const { auth, profile, setProfile } = useOnboardingProfile(me, setStep);
  const action = useMembershipAction({
    preview,
    configured: auth.configured,
    authenticated: auth.status === "authenticated",
  });
  const autoJoining = canAutoJoin(auth);
  useAutoJoinEffect({
    enabled: autoJoining,
    userId: auth.user?.id ?? null,
    inviteCode: preview.inviteCode,
    onJoin: () => action.joinNow(true),
  });
  const enterClub = async () => {
    action.setJoinError(null);
    if (await runSave(profile)) await action.joinNow(false);
  };
  return {
    auth,
    autoJoining,
    activeStep: resolveJoinStep(step, auth.status),
    setStep,
    profile,
    setProfile,
    saving: saving || action.joining,
    error: action.joinError ?? error,
    enterClub,
    retryAutoJoin: () => action.joinNow(true),
  };
}

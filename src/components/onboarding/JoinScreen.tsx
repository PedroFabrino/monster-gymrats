"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Club, Member } from "@/types/domain";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { Wordmark } from "@/components/shell/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { MONSTER_FLAVORS } from "@/data/flavors";
import type { AuthUser } from "@/domain/auth";
import { detectBrowserTimezone } from "@/domain/profile";
import type { ProfileUpdate } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { clubDexCells } from "@/state/dex-selectors";
import { useMe } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";
import { FlairFields } from "./FlairFields";
import { useProfileSave } from "./useProfileSave";

function InvalidInviteView() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <Wordmark />
      <p className="text-sm text-ink-muted">This invite link is invalid or has expired.</p>
      <Link href="/clubs" className="btn-ghost">
        Go to Clubs
      </Link>
    </div>
  );
}

function InviteCard({
  club,
  owner,
  unlocked,
}: {
  readonly club: Club;
  readonly owner: Member | undefined;
  readonly unlocked: number;
}) {
  return (
    <div className="card relative overflow-hidden border-volt/40 p-5">
      <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-volt/15 blur-3xl" />
      {owner !== undefined && <Avatar member={owner} size="lg" />}
      <p className="mt-4 text-sm text-ink-muted">
        {owner?.displayName ?? "A friend"} invited you to join
      </p>
      <h1 className="font-display text-4xl font-extrabold uppercase leading-tight">{club.name}</h1>
      <p className="metric mt-2 text-sm text-ink-muted">
        {club.memberIds.length} members •{" "}
        <span className="text-volt">
          {unlocked}/{MONSTER_FLAVORS.length}
        </span>{" "}
        Flavors Unlocked
      </p>
    </div>
  );
}

function FlairStep({
  clubName,
  profile,
  saving,
  error,
  onChange,
  onEnter,
}: {
  readonly clubName: string;
  readonly profile: ProfileUpdate;
  readonly saving: boolean;
  readonly error: string | null;
  readonly onChange: (next: ProfileUpdate) => void;
  readonly onEnter: () => void;
}) {
  return (
    <div className="animate-fade-in mt-8 flex flex-1 flex-col gap-4">
      <div>
        <p className="eyebrow">Step 2 of 2</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold uppercase">Set your flair</h1>
      </div>
      <FlairFields value={profile} onChange={onChange} />
      {error !== null && <p className="text-xs text-status-dispute">{error}</p>}
      <button
        type="button"
        className="btn-primary mt-auto w-full"
        disabled={saving || profile.displayName.trim() === ""}
        onClick={onEnter}
      >
        {saving ? "Saving..." : `Enter ${clubName}`} <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function InviteStep({
  club,
  onAuthenticated,
  onDemoContinue,
  onInstall,
}: {
  readonly club: Club;
  readonly onAuthenticated: () => void;
  readonly onDemoContinue: () => void;
  readonly onInstall: () => void;
}) {
  const { state } = useAppState();
  const owner = state.members.find((m) => m.id === club.adminIds[0]);
  const unlocked = [...clubDexCells(state, club.id).values()].filter((c) => c.count > 0).length;
  const nextPath = `/join/${club.inviteCode.toLowerCase()}?step=flair`;
  return (
    <div className="animate-fade-in mt-8 flex flex-1 flex-col">
      <InviteCard club={club} owner={owner} unlocked={unlocked} />
      <AuthPanel
        nextPath={nextPath}
        onAuthenticated={onAuthenticated}
        onInstall={onInstall}
        onDemoContinue={onDemoContinue}
      />
    </div>
  );
}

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

function useJoinOnboarding(me: Member, initialStep: "invite" | "flair") {
  const auth = useAuth();
  const { dispatch } = useAppState();
  const { showToast } = useUi();
  const router = useRouter();
  const { saving, error, runSave } = useProfileSave();
  const [step, setStep] = useState<"invite" | "flair">(initialStep);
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
  }, [auth.status, auth.profile, auth.user]);

  const enterClub = async (club: Club) => {
    if (!(await runSave(profile))) return;
    if (!club.memberIds.includes(me.id)) dispatch({ type: "join_club", clubId: club.id });
    showToast(`Welcome to ${club.name}`);
    router.push(`/clubs/${club.id}`);
  };

  const activeStep = resolveJoinStep(step, auth.status);
  return { auth, activeStep, setStep, profile, setProfile, saving, error, enterClub };
}

function JoinContent({
  club,
  onboarding,
}: {
  readonly club: Club;
  readonly onboarding: ReturnType<typeof useJoinOnboarding>;
}) {
  const { openSheet } = useUi();
  if (onboarding.activeStep === "invite") {
    return (
      <InviteStep
        club={club}
        onAuthenticated={() => {
          void onboarding.auth.refreshSession();
          onboarding.setStep("flair");
        }}
        onDemoContinue={() => onboarding.setStep("flair")}
        onInstall={() => openSheet({ kind: "install" })}
      />
    );
  }
  return (
    <FlairStep
      clubName={club.name}
      profile={onboarding.profile}
      saving={onboarding.saving}
      error={onboarding.error}
      onChange={onboarding.setProfile}
      onEnter={() => void onboarding.enterClub(club)}
    />
  );
}

export function JoinScreen({
  code,
  initialStep = "invite",
}: {
  readonly code: string;
  readonly initialStep?: "invite" | "flair";
}) {
  const { state } = useAppState();
  const onboarding = useJoinOnboarding(useMe(), initialStep);
  const needle = code.toLowerCase();
  const club = state.clubs.find((c) => c.id === needle || c.inviteCode.toLowerCase() === needle);
  if (club === undefined) return <InvalidInviteView />;

  return (
    <div className="claw-bg flex min-h-full flex-col px-5 pb-8 pt-10">
      <Wordmark />
      <JoinContent club={club} onboarding={onboarding} />
    </div>
  );
}

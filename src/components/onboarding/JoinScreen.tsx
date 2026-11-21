"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { Member } from "@/types/domain";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { Wordmark } from "@/components/shell/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { buildClubInvitePath, type ClubInvitePreview } from "@/domain/club";
import type { ProfileUpdate } from "@/state/app-state";
import { useMe } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";
import { useClubInvitePreview } from "@/state/useClubs";
import { FlairFields } from "./FlairFields";
import { useJoinOnboarding } from "./useJoinOnboarding";

function InvalidInviteView({ message }: { readonly message: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <Wordmark />
      <p className="text-sm text-ink-muted">{message}</p>
      <Link href="/clubs" className="btn-ghost">
        Go to Clubs
      </Link>
    </div>
  );
}

function InviteCard({ preview }: { readonly preview: ClubInvitePreview }) {
  const ownerMember: Member | undefined =
    preview.owner === null
      ? undefined
      : { ...preview.owner, timezone: "UTC", signatureFlavorId: "ultra-zero" };
  return (
    <div className="card relative overflow-hidden border-volt/40 p-5">
      <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-volt/15 blur-3xl" />
      {ownerMember !== undefined && <Avatar member={ownerMember} size="lg" />}
      <p className="mt-4 text-sm text-ink-muted">
        {preview.owner?.displayName ?? "A friend"} invited you to join
      </p>
      <h1 className="font-display text-4xl font-extrabold uppercase leading-tight">
        {preview.name}
      </h1>
      <p className="metric mt-2 text-sm text-ink-muted">
        {preview.memberCount} members •{" "}
        <span className="text-volt">
          {preview.unlockedFlavorsCount}/{preview.totalMonsterFlavors}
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
      {error !== null && (
        <p role="alert" className="text-xs text-status-dispute">
          {error}
        </p>
      )}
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

function AutoJoinStatus({
  preview,
  saving,
  error,
  onRetry,
}: {
  readonly preview: ClubInvitePreview;
  readonly saving: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
}) {
  return (
    <div className="mt-8 flex flex-1 flex-col gap-4">
      <InviteCard preview={preview} />
      <p className="text-center text-sm text-ink-muted">{error ?? `Joining ${preview.name}...`}</p>
      {error !== null && (
        <button
          type="button"
          className="btn-primary mt-auto w-full"
          disabled={saving}
          onClick={onRetry}
        >
          Retry Join
        </button>
      )}
    </div>
  );
}

function InviteAuthStep({
  preview,
  onboarding,
}: {
  readonly preview: ClubInvitePreview;
  readonly onboarding: ReturnType<typeof useJoinOnboarding>;
}) {
  const { openSheet } = useUi();
  return (
    <div className="animate-fade-in mt-8 flex flex-1 flex-col">
      <InviteCard preview={preview} />
      <AuthPanel
        nextPath={`${buildClubInvitePath(preview.inviteCode)}?step=flair`}
        onAuthenticated={() => {
          void onboarding.auth.refreshSession();
          onboarding.setStep("flair");
        }}
        onInstall={() => openSheet({ kind: "install" })}
        onDemoContinue={() => onboarding.setStep("flair")}
      />
    </div>
  );
}

function JoinContent({
  preview,
  onboarding,
}: {
  readonly preview: ClubInvitePreview;
  readonly onboarding: ReturnType<typeof useJoinOnboarding>;
}) {
  if (onboarding.autoJoining) {
    return (
      <AutoJoinStatus
        preview={preview}
        saving={onboarding.saving}
        error={onboarding.error}
        onRetry={() => void onboarding.retryAutoJoin()}
      />
    );
  }
  if (onboarding.activeStep === "invite") {
    return <InviteAuthStep preview={preview} onboarding={onboarding} />;
  }
  return (
    <FlairStep
      clubName={preview.name}
      profile={onboarding.profile}
      saving={onboarding.saving}
      error={onboarding.error}
      onChange={onboarding.setProfile}
      onEnter={() => void onboarding.enterClub()}
    />
  );
}

function ReadyJoinScreen({
  preview,
  initialStep,
}: {
  readonly preview: ClubInvitePreview;
  readonly initialStep: "invite" | "flair";
}) {
  const onboarding = useJoinOnboarding(preview, useMe(), initialStep);
  return (
    <div className="claw-bg flex min-h-full flex-col px-5 pb-8 pt-10">
      <Wordmark />
      <JoinContent preview={preview} onboarding={onboarding} />
    </div>
  );
}

export function JoinScreen({
  code,
  initialStep = "invite",
}: {
  readonly code: string;
  readonly initialStep?: "invite" | "flair";
}) {
  const previewState = useClubInvitePreview(code);
  if (previewState.mode === "loading") {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-muted">
        Loading invite...
      </div>
    );
  }
  if (previewState.mode !== "ready") {
    const msg =
      previewState.mode === "error"
        ? previewState.message
        : "This invite link is invalid or has expired.";
    return <InvalidInviteView message={msg} />;
  }
  return <ReadyJoinScreen preview={previewState.data} initialStep={initialStep} />;
}

"use client";

import { ArrowRight, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FlairFields } from "@/components/onboarding/FlairFields";
import { useProfileSave } from "@/components/onboarding/useProfileSave";
import { Wordmark } from "@/components/shell/TopBar";
import type { AuthUser } from "@/domain/auth";
import { detectBrowserTimezone } from "@/domain/profile";
import type { ProfileUpdate } from "@/state/app-state";
import { useAuth } from "@/state/AuthProvider";
import { useMe } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";
import type { Member } from "@/types/domain";
import { AuthPanel } from "./AuthPanel";

function SignedInCard({
  email,
  nextPath,
  onSignOut,
}: {
  readonly email: string | null;
  readonly nextPath: string;
  readonly onSignOut: () => void;
}) {
  return (
    <div className="card mt-8 flex flex-col gap-4 p-5">
      <div>
        <p className="eyebrow">Signed in</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold uppercase">Ready to log cans</h1>
        {email !== null && <p className="mt-1 text-sm text-ink-muted">{email}</p>}
      </div>
      <Link href={nextPath} className="btn-primary w-full">
        Enter App <ArrowRight className="h-4 w-4" />
      </Link>
      <button type="button" className="btn-ghost w-full" onClick={onSignOut}>
        <LogOut className="h-4 w-4" /> Sign out
      </button>
    </div>
  );
}

function ProfileOnboardingStep({
  initial,
  nextPath,
}: {
  readonly initial: ProfileUpdate;
  readonly nextPath: string;
}) {
  const { showToast } = useUi();
  const router = useRouter();
  const { saving, error, runSave } = useProfileSave();
  const [draft, setDraft] = useState<ProfileUpdate>(initial);

  useEffect(() => {
    setDraft((prev) => ({ ...prev, timezone: detectBrowserTimezone() }));
  }, []);

  const submit = async () => {
    if (!(await runSave(draft))) return;
    showToast("Profile saved");
    router.push(nextPath);
  };

  return (
    <div className="mt-8 flex flex-1 flex-col gap-4">
      <header>
        <p className="eyebrow">Welcome</p>
        <h1 className="font-display text-3xl font-extrabold uppercase">Set your Member profile</h1>
      </header>
      <FlairFields value={draft} onChange={setDraft} />
      {error !== null && <p className="text-xs text-status-dispute">{error}</p>}
      <button
        type="button"
        className="btn-primary mt-auto w-full"
        disabled={saving || draft.displayName.trim() === ""}
        onClick={() => void submit()}
      >
        {saving ? "Saving..." : "Save Profile & Enter"} <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function SignInPromptView({
  nextPath,
  initialError,
  onAuthenticated,
}: {
  readonly nextPath: string;
  readonly initialError: string | null;
  readonly onAuthenticated: () => void;
}) {
  const { openSheet } = useUi();
  const router = useRouter();
  return (
    <div className="mt-8 flex flex-1 flex-col">
      <p className="eyebrow">Member Access</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold uppercase">Sign in or join</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Track Monster Streaks, unlock Flavor Dex slots, and compete in Clubs.
      </p>
      {initialError !== null && (
        <p className="mt-4 rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute">
          {initialError}
        </p>
      )}
      <AuthPanel
        nextPath={nextPath}
        onAuthenticated={onAuthenticated}
        onInstall={() => openSheet({ kind: "install" })}
        onDemoContinue={() => router.push(nextPath)}
      />
    </div>
  );
}

function buildInitialDraft(user: AuthUser | null, me: Member): ProfileUpdate {
  return {
    displayName: user?.suggestedName ?? me.displayName,
    avatarColor: me.avatarColor,
    avatarUrl: user?.avatarUrl ?? null,
    timezone: me.timezone,
    signatureFlavorId: me.signatureFlavorId,
  };
}

function AuthScreenBody({
  nextPath,
  initialError,
}: {
  readonly nextPath: string;
  readonly initialError: string | null;
}) {
  const auth = useAuth();
  const me = useMe();
  const { showToast } = useUi();
  const router = useRouter();

  const handleSignOut = async () => {
    const res = await auth.signOut();
    showToast(res.ok ? "Signed out" : res.message);
  };

  if (auth.status === "authenticated" && auth.profile === null) {
    return <ProfileOnboardingStep nextPath={nextPath} initial={buildInitialDraft(auth.user, me)} />;
  }
  if (auth.status === "authenticated") {
    return (
      <SignedInCard
        email={auth.user?.email ?? null}
        nextPath={nextPath}
        onSignOut={() => void handleSignOut()}
      />
    );
  }
  return (
    <SignInPromptView
      nextPath={nextPath}
      initialError={initialError}
      onAuthenticated={() => {
        void auth.refreshSession();
        router.refresh();
      }}
    />
  );
}

/** Standalone authentication and first-time profile completion screen. */
export function AuthScreen({
  nextPath,
  initialError,
}: {
  readonly nextPath: string;
  readonly initialError: string | null;
}) {
  return (
    <div className="claw-bg flex min-h-full flex-col px-5 pb-8 pt-10">
      <Wordmark />
      <AuthScreenBody nextPath={nextPath} initialError={initialError} />
    </div>
  );
}

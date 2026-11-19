"use client";

import { Download, LogIn, LogOut, RefreshCw, Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { NotificationKind, NotificationPrefs } from "@/types/domain";
import { FlairFields } from "@/components/onboarding/FlairFields";
import { useProfileSave } from "@/components/onboarding/useProfileSave";
import { Toggle } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Sheet";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useMe } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";

const PUSH_LABELS: readonly { readonly kind: NotificationKind; readonly label: string }[] = [
  { kind: "check_in", label: "New Club Check-In" },
  { kind: "dispute", label: "Call BS Dispute" },
  { kind: "reaction", label: "Reactions & Comments" },
  { kind: "mention", label: "Club Chat @mentions" },
  { kind: "recap", label: "Challenge Recaps" },
];

function PushPrefsList({
  prefs,
  onToggle,
}: {
  readonly prefs: NotificationPrefs;
  readonly onToggle: (kind: NotificationKind) => void;
}) {
  return (
    <section>
      <h3 className="eyebrow mb-2">Push notifications</h3>
      <ul className="flex flex-col gap-1.5">
        {PUSH_LABELS.map((p) => (
          <li
            key={p.kind}
            className="flex items-center justify-between rounded-xl bg-carbon px-3 py-3 text-sm"
          >
            {p.label}
            <Toggle checked={prefs[p.kind]} onChange={() => onToggle(p.kind)} label={p.label} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProfileQuickLinks({
  onInstall,
  onWrapped,
}: {
  readonly onInstall: () => void;
  readonly onWrapped: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="btn-ghost" onClick={onInstall}>
        <Download className="h-4 w-4 text-series-ultra" /> Install Guide
      </button>
      <button type="button" className="btn-ghost" onClick={onWrapped}>
        <Share2 className="h-4 w-4 text-volt" /> Wrapped Card
      </button>
    </div>
  );
}

function SessionErrorRow({
  error,
  onRetry,
}: {
  readonly error: string | null;
  readonly onRetry: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute">
      <span>{error ?? "Session error"}</span>
      <button type="button" className="btn-ghost h-7 px-2 text-xs" onClick={onRetry}>
        <RefreshCw className="h-3 w-3" /> Retry
      </button>
    </div>
  );
}

function SignedInAccountRow({
  email,
  onSignOut,
}: {
  readonly email: string | null;
  readonly onSignOut: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-carbon px-3 py-2.5">
      <div className="min-w-0">
        <p className="eyebrow">Signed in</p>
        <p className="truncate text-xs text-ink">{email ?? "Member session"}</p>
      </div>
      <button type="button" className="btn-ghost h-9 px-3 text-xs" onClick={onSignOut}>
        <LogOut className="h-3.5 w-3.5" /> Sign out
      </button>
    </div>
  );
}

function StatusNoteBox({ message }: { readonly message: string }) {
  return (
    <div className="rounded-xl border border-hairline bg-carbon px-3 py-2.5 text-xs text-ink-muted">
      {message}
    </div>
  );
}

function AccountStatusCard({
  onClose,
  onMessage,
}: {
  readonly onClose: () => void;
  readonly onMessage: (message: string) => void;
}) {
  const auth = useAuth();
  if (auth.status === "loading") return <StatusNoteBox message="Checking account session..." />;
  if (auth.status === "error") {
    return <SessionErrorRow error={auth.error} onRetry={() => void auth.refreshSession()} />;
  }
  if (auth.status === "unconfigured") {
    return (
      <StatusNoteBox message="Local preview mode — configure Supabase env variables to sync your account." />
    );
  }
  if (auth.status === "authenticated") {
    return (
      <SignedInAccountRow
        email={auth.user?.email ?? null}
        onSignOut={() =>
          void auth
            .signOut()
            .then((res) => onMessage(res.ok ? "Signed out" : res.message))
            .catch(() => onMessage("Failed to sign out"))
        }
      />
    );
  }
  return (
    <Link href="/auth" onClick={onClose} className="btn-ghost justify-between px-3 text-sm">
      <span>Sign in or create account</span>
      <LogIn className="h-4 w-4 text-volt" />
    </Link>
  );
}

function SaveProfileButton({
  disabled,
  saving,
  onSave,
}: {
  readonly disabled: boolean;
  readonly saving: boolean;
  readonly onSave: () => void;
}) {
  return (
    <button type="button" className="btn-primary w-full" disabled={disabled} onClick={onSave}>
      {saving ? "Saving..." : "Save Profile"}
    </button>
  );
}

function useProfileDraft(onClose: () => void) {
  const { showToast } = useUi();
  const member = useMe();
  const { saving, error, runSave } = useProfileSave();
  const [profile, setProfile] = useState({
    displayName: member.displayName,
    avatarColor: member.avatarColor,
    avatarUrl: member.avatarUrl,
    timezone: member.timezone,
    signatureFlavorId: member.signatureFlavorId,
  });

  const save = async () => {
    if (!(await runSave(profile))) return;
    showToast("Profile saved");
    onClose();
  };

  return { member, profile, setProfile, saving, error, save, showToast };
}

export function ProfileSheet({ onClose }: { readonly onClose: () => void }) {
  const { state, dispatch } = useAppState();
  const { openSheet } = useUi();
  const { member, profile, setProfile, saving, error, save, showToast } = useProfileDraft(onClose);

  return (
    <Sheet
      title="Profile"
      subtitle={`@${member.handle}`}
      onClose={onClose}
      footer={
        <SaveProfileButton
          disabled={saving || profile.displayName.trim() === ""}
          saving={saving}
          onSave={() => void save()}
        />
      }
      tall
    >
      <div className="flex flex-col gap-6">
        <AccountStatusCard onClose={onClose} onMessage={showToast} />
        <FlairFields value={profile} onChange={setProfile} />
        {error !== null && <p className="text-xs text-status-dispute">{error}</p>}
        <PushPrefsList
          prefs={state.notificationPrefs}
          onToggle={(kind) => dispatch({ type: "toggle_notification_pref", kind })}
        />
        <ProfileQuickLinks
          onInstall={() => openSheet({ kind: "install" })}
          onWrapped={() => openSheet({ kind: "wrapped" })}
        />
      </div>
    </Sheet>
  );
}

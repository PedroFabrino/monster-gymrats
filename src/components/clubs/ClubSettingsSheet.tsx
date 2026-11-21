"use client";

import { useState, type FormEvent } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { isPhotoMandatory } from "@/domain/club";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { useClubGateway, useClubInvalidation } from "@/state/ClubGatewayProvider";
import { activeMemberId } from "@/state/clubs-state";
import { useClubDetail } from "@/state/useClubs";
import { useUi } from "@/state/UiProvider";
import type { Club } from "@/types/domain";
import { ClubSettingsForm } from "./ClubSettingsForm";

interface PersistSettingsCtx {
  readonly clubId: string;
  readonly patch: {
    readonly name: string;
    readonly tagline: string;
    readonly photoMandatory: boolean;
    readonly regenerateInviteCode: boolean;
  };
  readonly configured: boolean;
  readonly authenticated: boolean;
  readonly gateway: ReturnType<typeof useClubGateway>;
  readonly dispatch: ReturnType<typeof useAppState>["dispatch"];
  readonly invalidateClubs: () => void;
}

async function persistSettingsUpdate(ctx: PersistSettingsCtx): Promise<string | null> {
  if (ctx.configured && !ctx.authenticated) return "Sign in required to update Club settings.";
  if (!ctx.configured) {
    ctx.dispatch({ type: "update_club_settings", clubId: ctx.clubId, ...ctx.patch });
    return null;
  }
  const res = await ctx.gateway.updateClubSettings(ctx.clubId, ctx.patch);
  if (!res.ok) return res.message;
  ctx.dispatch({ type: "upsert_club", club: res.club });
  ctx.invalidateClubs();
  return null;
}

function useSettingsDraftState(club: Club) {
  const [name, setName] = useState(club.name);
  const [tagline, setTagline] = useState(club.tagline);
  const [photoMandatory, setPhotoMandatory] = useState(isPhotoMandatory(club));
  const [regenerate, setRegenerate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    name,
    tagline,
    photoMandatory,
    regenerate,
    busy,
    error,
    setName,
    setTagline,
    setBusy,
    setError,
    togglePhoto: () => setPhotoMandatory((v) => !v),
    toggleRegenerate: () => setRegenerate((v) => !v),
  };
}

function useClubSettingsController(club: Club, onClose: () => void) {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const gateway = useClubGateway();
  const { invalidateClubs } = useClubInvalidation();
  const { showToast } = useUi();
  const draft = useSettingsDraftState(club);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (draft.name.trim().length < 3) return;
    draft.setError(null);
    draft.setBusy(true);
    let err: string | null = null;
    try {
      err = await persistSettingsUpdate({
        clubId: club.id,
        patch: {
          name: draft.name,
          tagline: draft.tagline,
          photoMandatory: draft.photoMandatory,
          regenerateInviteCode: draft.regenerate,
        },
        configured: auth.configured,
        authenticated: auth.status === "authenticated",
        gateway,
        dispatch,
        invalidateClubs,
      });
    } catch {
      err = "Network error while updating Club settings.";
    } finally {
      draft.setBusy(false);
    }
    if (err !== null) return draft.setError(err);
    showToast("Club settings updated");
    onClose();
  };

  return { ...draft, submit };
}

function LoadedClubSettings({
  club,
  onClose,
}: {
  readonly club: Club;
  readonly onClose: () => void;
}) {
  const auth = useAuth();
  const meId = activeMemberId({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const isAdmin = club.adminIds.includes(meId);
  const ctrl = useClubSettingsController(club, onClose);
  return (
    <ClubSettingsForm
      club={club}
      isAdmin={isAdmin}
      name={ctrl.name}
      tagline={ctrl.tagline}
      photoMandatory={ctrl.photoMandatory}
      regenerate={ctrl.regenerate}
      busy={ctrl.busy}
      error={ctrl.error}
      onName={ctrl.setName}
      onTagline={ctrl.setTagline}
      onPhoto={ctrl.togglePhoto}
      onRegenerate={ctrl.toggleRegenerate}
      onSubmit={(e) => void ctrl.submit(e)}
    />
  );
}

export function ClubSettingsSheet({
  clubId,
  onClose,
}: {
  readonly clubId: string;
  readonly onClose: () => void;
}) {
  const detailState = useClubDetail(clubId, "month");
  const club = detailState.mode === "ready" ? detailState.data.club : undefined;
  return (
    <Sheet title="Club Settings" subtitle="Manage rules & invite link" onClose={onClose}>
      {club === undefined ? (
        <p className="py-6 text-center text-sm text-ink-muted">
          {detailState.mode === "error" ? detailState.message : "Loading Club settings..."}
        </p>
      ) : (
        <LoadedClubSettings club={club} onClose={onClose} />
      )}
    </Sheet>
  );
}

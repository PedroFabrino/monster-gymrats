"use client";

import { Gavel, Trash2 } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { DISPUTE_REASONS, DISPUTE_WINDOW_HOURS, disputeQuorum } from "@/domain/disputes";
import type { CheckIn, Club, Member } from "@/types/domain";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { checkInClubMemberCount, memberById } from "@/state/selectors";
import {
  useClubTimeline,
  useClubTimelineActions,
  type ClubTimelineState,
} from "@/state/useClubTimeline";
import { useClubsList } from "@/state/useClubs";
import { useGuardedAction } from "./useGuardedAction";

function ReasonPicker({
  reason,
  onSelect,
}: {
  readonly reason: string;
  readonly onSelect: (reason: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="eyebrow mb-2">Reason</legend>
      {DISPUTE_REASONS.map((r) => (
        <label
          key={r}
          className={`press flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm transition-colors ${reason === r ? "border-status-dispute bg-status-dispute/10 text-ink" : "border-hairline bg-carbon text-ink-muted"}`}
        >
          <input
            type="radio"
            name="reason"
            value={r}
            checked={reason === r}
            onChange={() => onSelect(r)}
            className="accent-status-dispute"
          />
          {r}
        </label>
      ))}
    </fieldset>
  );
}

function DisputeFooterActions({
  busy,
  isAdmin,
  onSubmit,
  onAdminVoid,
}: {
  readonly busy: boolean;
  readonly isAdmin: boolean;
  readonly onSubmit: () => void;
  readonly onAdminVoid: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onSubmit}
        className="press flex w-full items-center justify-center gap-2 rounded-xl bg-status-dispute py-3 font-display text-lg font-bold uppercase tracking-wide text-white disabled:opacity-40"
      >
        <Gavel className="h-5 w-5" /> Open Dispute
      </button>
      {isAdmin && (
        <button
          type="button"
          disabled={busy}
          onClick={onAdminVoid}
          className="press flex w-full items-center justify-center gap-2 rounded-xl border border-status-dispute/60 py-2.5 text-xs font-bold uppercase tracking-wide text-status-dispute disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" /> Admin: Instant Void
        </button>
      )}
    </div>
  );
}

export interface DisputeSheetModel {
  readonly loading: boolean;
  readonly error: string | null;
  readonly checkIn: CheckIn | undefined;
  readonly author: Member | undefined;
  readonly votesNeeded: number;
  readonly isAdmin: boolean;
}

function findMatchingClub(clubs: readonly Club[], clubId: string | null): Club | undefined {
  return clubId === null ? undefined : clubs.find((c) => c.id === clubId);
}

/** Projects live Club Timeline & Clubs data into DisputeSheet state including explicit error surfacing. */
export function buildLiveDisputeModel(input: {
  readonly checkInId: string;
  readonly clubId: string;
  readonly activeId: string;
  readonly timeline: ClubTimelineState;
  readonly clubs: readonly Club[];
}): DisputeSheetModel {
  if (input.timeline.mode === "error") {
    return {
      loading: false,
      error: input.timeline.error ?? "Unable to load Check-In.",
      checkIn: undefined,
      author: undefined,
      votesNeeded: disputeQuorum(0),
      isAdmin: false,
    };
  }
  const liveItem = input.timeline.items.find(
    (item): item is Extract<typeof item, { readonly kind: "check_in" }> =>
      item.kind === "check_in" && item.id === input.checkInId,
  );
  const club = findMatchingClub(input.clubs, input.clubId);
  const memberCount = club?.memberIds.length ?? Math.max(2, input.timeline.members.length);
  return {
    loading: input.timeline.mode === "loading",
    error: null,
    checkIn: liveItem?.checkIn,
    author: input.timeline.members.find((m) => m.id === liveItem?.checkIn.memberId),
    votesNeeded: disputeQuorum(memberCount),
    isAdmin: input.activeId !== "" && (club?.adminIds.includes(input.activeId) ?? false),
  };
}

/** Projects local preview AppState into DisputeSheet state. */
export function buildPreviewDisputeModel(input: {
  readonly state: AppState;
  readonly checkInId: string;
  readonly clubId: string | null;
  readonly activeId: string;
}): DisputeSheetModel {
  const checkIn = input.state.checkIns.find((c) => c.id === input.checkInId);
  const club = findMatchingClub(input.state.clubs, input.clubId);
  const memberCount =
    club?.memberIds.length ?? checkInClubMemberCount(input.state, input.checkInId);
  const isAdmin =
    club === undefined
      ? input.state.clubs.some((c) => c.adminIds.includes(input.activeId))
      : club.adminIds.includes(input.activeId);
  return {
    loading: false,
    error: null,
    checkIn,
    author: checkIn === undefined ? undefined : memberById(input.state, checkIn.memberId),
    votesNeeded: disputeQuorum(memberCount),
    isAdmin,
  };
}

function useDisputeSheetModel(checkInId: string, clubId: string | null): DisputeSheetModel {
  const { state } = useAppState();
  const auth = useAuth();
  const timeline = useClubTimeline(auth.configured ? clubId : null);
  const clubsState = useClubsList();
  const activeId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  if (auth.configured && clubId !== null) {
    return buildLiveDisputeModel({
      checkInId,
      clubId,
      activeId,
      timeline,
      clubs: clubsState.mode === "ready" ? clubsState.data : [],
    });
  }
  return buildPreviewDisputeModel({ state, checkInId, clubId, activeId });
}

function DisputeSheetBody({
  model,
  reason,
  onSelect,
}: {
  readonly model: DisputeSheetModel;
  readonly reason: string;
  readonly onSelect: (reason: string) => void;
}) {
  if (model.loading)
    return <p className="py-8 text-center text-sm text-ink-muted">Loading Check-In...</p>;
  if (model.error !== null || model.checkIn === undefined) {
    return (
      <p role="alert" className="py-8 text-center text-sm text-status-dispute">
        {model.error ?? "Check-In is no longer available."}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Your call counts as the first vote. If {model.votesNeeded} members agree within{" "}
        {DISPUTE_WINDOW_HOURS}h, the Check-In is voided everywhere it was shared. Admins can clear
        or void at any time.
      </p>
      <ReasonPicker reason={reason} onSelect={onSelect} />
    </div>
  );
}

function disputeSheetSubtitle(model: DisputeSheetModel): string {
  if (model.loading) return "Loading...";
  if (model.error !== null || model.checkIn === undefined) return "Unavailable";
  const name = model.author?.displayName ?? "this";
  return `Dispute ${name}'s Check-In`;
}

function useDisputeSheetHandlers(input: {
  readonly checkInId: string;
  readonly clubId: string | null;
  readonly reason: string;
  readonly onClose: () => void;
}) {
  const actions = useClubTimelineActions(input.clubId);
  const { busy, run } = useGuardedAction();
  return {
    busy,
    onSubmit: () =>
      void run(
        () => actions.openDispute(input.checkInId, input.reason),
        "BS called. The Club has 48h to vote.",
        input.onClose,
      ),
    onAdminVoid: () =>
      void run(
        () => actions.resolveDispute(input.checkInId, "voided", input.reason),
        "Check-In voided across Club, Challenge, and Global standings.",
        input.onClose,
      ),
  };
}

export function DisputeSheet({
  checkInId,
  clubId = null,
  onClose,
}: {
  readonly checkInId: string;
  readonly clubId?: string | null;
  readonly onClose: () => void;
}) {
  const [reason, setReason] = useState<string>(DISPUTE_REASONS[0]);
  const model = useDisputeSheetModel(checkInId, clubId);
  const handlers = useDisputeSheetHandlers({ checkInId, clubId, reason, onClose });
  const ready = !model.loading && model.error === null && model.checkIn !== undefined;
  const footer = ready ? (
    <DisputeFooterActions
      busy={handlers.busy}
      isAdmin={model.isAdmin}
      onSubmit={handlers.onSubmit}
      onAdminVoid={handlers.onAdminVoid}
    />
  ) : undefined;
  return (
    <Sheet title="Call BS" subtitle={disputeSheetSubtitle(model)} onClose={onClose} footer={footer}>
      <DisputeSheetBody model={model} reason={reason} onSelect={setReason} />
    </Sheet>
  );
}

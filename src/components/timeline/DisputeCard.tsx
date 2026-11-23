"use client";

import { Gavel, MessageCircle, ShieldCheck, Trash2 } from "lucide-react";
import type { CheckIn, Club, Dispute, Member } from "@/types/domain";
import { ProgressBar } from "@/components/ui/Progress";
import { isDisputeExpired } from "@/domain/disputes";
import { hoursBetween } from "@/domain/time";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useNowIso } from "@/state/hooks";
import { memberById } from "@/state/selectors";
import { useClubTimelineActions } from "@/state/useClubTimeline";
import { useUi } from "@/state/UiProvider";
import { useGuardedAction } from "./useGuardedAction";

function SettledBanner({ status }: { readonly status: Exclude<Dispute["status"], "open"> }) {
  const voided = status === "voided";
  return (
    <div
      className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${voided ? "border-status-dispute/40 bg-status-dispute/10 text-status-dispute" : "border-status-verified/40 bg-status-verified/10 text-status-verified"}`}
    >
      {voided ? <Trash2 className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
      {voided
        ? "Dispute upheld. Check-In voided from Club, Challenge, and Global standings."
        : "Dispute cleared by an admin. Check-In stands."}
    </div>
  );
}

function AdminResolutionButtons({
  busy,
  onClear,
  onVoid,
}: {
  readonly busy: boolean;
  readonly onClear: () => void;
  readonly onVoid: () => void;
}) {
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={onClear}
        className="press rounded-lg border border-status-verified/50 px-3 py-1.5 text-xs font-semibold text-status-verified disabled:opacity-40"
      >
        Admin: Clear
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onVoid}
        className="press rounded-lg border border-status-dispute/50 px-3 py-1.5 text-xs font-semibold text-status-dispute disabled:opacity-40"
      >
        Admin: Void
      </button>
    </>
  );
}

function ReplyWithProofButton({
  checkInId,
  clubId,
}: {
  readonly checkInId: string;
  readonly clubId: string | null;
}) {
  const { openSheet } = useUi();
  return (
    <button
      type="button"
      onClick={() => openSheet({ kind: "comments", checkInId, clubId })}
      className="press flex items-center gap-1 rounded-lg border border-hairline px-3 py-1.5 text-xs font-semibold text-ink hover:border-volt/50"
    >
      <MessageCircle className="h-3.5 w-3.5 text-volt" /> Reply with proof
    </button>
  );
}

function VoteOrReplyButton(props: {
  readonly checkInId: string;
  readonly clubId: string | null;
  readonly voted: boolean;
  readonly expired: boolean;
  readonly isOwn: boolean;
  readonly busy: boolean;
  readonly onVote: () => void;
}) {
  if (props.isOwn) {
    return <ReplyWithProofButton checkInId={props.checkInId} clubId={props.clubId} />;
  }
  const label = props.expired ? "Window expired" : props.voted ? "You voted BS" : "Vote BS";
  return (
    <button
      type="button"
      disabled={props.voted || props.expired || props.busy}
      onClick={props.onVote}
      className="press rounded-lg bg-status-dispute px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
    >
      {label}
    </button>
  );
}

function DisputeHeader({
  dispute,
  raiserName,
  hoursLeft,
  expired,
}: {
  readonly dispute: Dispute;
  readonly raiserName: string;
  readonly hoursLeft: number;
  readonly expired: boolean;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wide text-status-dispute">
          <Gavel className="h-4 w-4" /> BS Called
        </span>
        <span className="metric text-[11px] text-ink-muted">
          {dispute.voterIds.length} / {dispute.votesNeeded} votes •{" "}
          {expired ? "Expired" : `${hoursLeft}h left`}
        </span>
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        <span className="font-semibold text-ink">{raiserName}:</span> {dispute.reason}
      </p>
      <ProgressBar
        pct={(dispute.voterIds.length / dispute.votesNeeded) * 100}
        color="#EF4444"
        className="mt-2 h-1.5"
      />
    </>
  );
}

/** Computes display state and expiry/permission flags for an open Dispute card. */
export function resolveDisputeCardMeta(input: {
  readonly checkIn: Pick<CheckIn, "memberId">;
  readonly dispute: Dispute;
  readonly club: Club | null;
  readonly activeId: string;
  readonly raiserName: string;
  readonly nowIso: string;
}) {
  const expired = isDisputeExpired(input.dispute, input.nowIso);
  const hoursLeft = Math.max(0, Math.round(hoursBetween(input.nowIso, input.dispute.expiresAt)));
  return {
    raiserName: input.raiserName,
    hoursLeft,
    expired,
    voted: input.activeId !== "" && input.dispute.voterIds.includes(input.activeId),
    isOwn: input.checkIn.memberId === input.activeId,
    isAdmin: input.activeId !== "" && (input.club?.adminIds.includes(input.activeId) ?? false),
  };
}

function useDisputeCardMeta(input: {
  readonly checkIn: CheckIn;
  readonly dispute: Dispute;
  readonly club: Club | null;
  readonly membersById?: ReadonlyMap<string, Member> | undefined;
  readonly nowIsoOverride?: string | undefined;
}) {
  const { state } = useAppState();
  const auth = useAuth();
  const nowIso = useNowIso();
  const activeId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const raiserName =
    input.membersById?.get(input.dispute.raisedBy)?.displayName ??
    memberById(state, input.dispute.raisedBy)?.displayName ??
    "A member";
  return resolveDisputeCardMeta({
    checkIn: input.checkIn,
    dispute: input.dispute,
    club: input.club,
    activeId,
    raiserName,
    nowIso: input.nowIsoOverride ?? nowIso,
  });
}

function useOpenDisputeHandlers(checkInId: string, clubId: string | null) {
  const actions = useClubTimelineActions(clubId);
  const { busy, run } = useGuardedAction();
  return {
    busy,
    onVote: () => void run(() => actions.voteDispute(checkInId), "Vote cast"),
    onClear: () => void run(() => actions.resolveDispute(checkInId, "cleared"), "Dispute cleared"),
    onVoid: () => void run(() => actions.resolveDispute(checkInId, "voided"), "Check-In voided"),
  };
}

function OpenDisputeBox(input: {
  readonly checkIn: CheckIn;
  readonly dispute: Dispute;
  readonly club: Club | null;
  readonly membersById?: ReadonlyMap<string, Member> | undefined;
  readonly nowIsoOverride?: string | undefined;
}) {
  const meta = useDisputeCardMeta(input);
  const clubId = input.club === null ? null : input.club.id;
  const handlers = useOpenDisputeHandlers(input.checkIn.id, clubId);
  return (
    <div className="rounded-xl border border-status-dispute/40 bg-status-dispute/[0.07] p-3">
      <DisputeHeader
        dispute={input.dispute}
        raiserName={meta.raiserName}
        hoursLeft={meta.hoursLeft}
        expired={meta.expired}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <VoteOrReplyButton
          checkInId={input.checkIn.id}
          clubId={clubId}
          voted={meta.voted}
          expired={meta.expired}
          isOwn={meta.isOwn}
          busy={handlers.busy}
          onVote={handlers.onVote}
        />
        {meta.isAdmin && (
          <AdminResolutionButtons
            busy={handlers.busy}
            onClear={handlers.onClear}
            onVoid={handlers.onVoid}
          />
        )}
      </div>
    </div>
  );
}

export function DisputeCard({
  checkIn,
  club,
  membersById,
  nowIsoOverride,
}: {
  readonly checkIn: CheckIn;
  readonly club: Club | null;
  readonly membersById?: ReadonlyMap<string, Member> | undefined;
  readonly nowIsoOverride?: string | undefined;
}) {
  const dispute = checkIn.dispute;
  if (dispute === null) return null;
  if (dispute.status !== "open") return <SettledBanner status={dispute.status} />;
  return (
    <OpenDisputeBox
      checkIn={checkIn}
      dispute={dispute}
      club={club}
      membersById={membersById}
      nowIsoOverride={nowIsoOverride}
    />
  );
}

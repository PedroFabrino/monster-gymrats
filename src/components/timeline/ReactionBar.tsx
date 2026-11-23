"use client";

import { Heart, MessageCircle, Siren, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { isDisputeActive } from "@/domain/disputes";
import type { CheckIn, ReactionKind } from "@/types/domain";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
import { useNowIso } from "@/state/hooks";
import { useUi } from "@/state/UiProvider";

interface ReactionDef {
  readonly kind: ReactionKind;
  readonly label: string;
  readonly color: string;
  readonly icon: (on: boolean) => ReactNode;
}

const REACTIONS: readonly ReactionDef[] = [
  {
    kind: "bolt",
    label: "Energy",
    color: "#95D600",
    icon: (on) => <Zap className={`h-4 w-4 ${on ? "fill-current" : ""}`} />,
  },
  {
    kind: "heart",
    label: "Love",
    color: "#E2E8F0",
    icon: (on) => <Heart className={`h-4 w-4 ${on ? "fill-current" : ""}`} />,
  },
  {
    kind: "siren",
    label: "Sus",
    color: "#EF4444",
    icon: (on) => <Siren className={`h-4 w-4 ${on ? "fill-current" : ""}`} />,
  },
];

function ReactionChip({
  def,
  count,
  on,
  onToggle,
}: {
  readonly def: ReactionDef;
  readonly count: number;
  readonly on: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${def.label} reaction, ${count}`}
      onClick={onToggle}
      className="press flex items-center gap-1 rounded-full border px-2.5 py-1.5 transition-colors"
      style={{
        color: on ? def.color : "#A3ABBB",
        borderColor: on ? `${def.color}66` : "#262B36",
        background: on ? `${def.color}14` : "transparent",
      }}
    >
      {def.icon(on)}
      <span className="metric text-xs">{count}</span>
    </button>
  );
}

function CommentCountButton({
  count,
  onClick,
}: {
  readonly count: number;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex items-center gap-1 rounded-full border border-hairline px-2.5 py-1.5 text-ink-muted hover:text-ink"
      aria-label={`Comments, ${count}`}
    >
      <MessageCircle className="h-4 w-4" />
      <span className="metric text-xs">{count}</span>
    </button>
  );
}

function DisputeButton({ onClick }: { readonly onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press ml-auto rounded-full px-2.5 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-status-dispute hover:bg-status-dispute/10"
    >
      Call BS
    </button>
  );
}

/** Returns true when the active user can open a new Call BS Dispute on this Check-In. */
export function canDisputeCheckIn(
  checkIn: Pick<CheckIn, "memberId" | "status" | "dispute">,
  input: {
    readonly activeId: string;
    readonly configured: boolean;
    readonly clubId: string | null;
    readonly nowIso: string;
  },
): boolean {
  if (input.activeId === "" || (input.configured && input.clubId === null)) return false;
  if (checkIn.memberId === input.activeId || checkIn.status === "voided") return false;
  if (checkIn.dispute?.status === "cleared") return false;
  return !isDisputeActive(checkIn.dispute, input.nowIso);
}

export interface ReactionBarProps {
  readonly checkIn: CheckIn;
  readonly clubId?: string | null;
  readonly nowIsoOverride?: string | undefined;
  readonly onToggleReaction?: ((kind: ReactionKind) => void) | undefined;
  readonly onOpenComments?: (() => void) | undefined;
}

function useReactionBarHandlers(props: ReactionBarProps) {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const nowIso = useNowIso();
  const { openSheet } = useUi();
  const clubId = props.clubId ?? null;
  const activeId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const canDispute = canDisputeCheckIn(props.checkIn, {
    activeId,
    configured: auth.configured,
    clubId,
    nowIso: props.nowIsoOverride ?? nowIso,
  });
  return {
    activeId,
    canDispute,
    toggle: (kind: ReactionKind) =>
      props.onToggleReaction?.(kind) ??
      dispatch({ type: "toggle_reaction", checkInId: props.checkIn.id, kind }),
    openComments: () =>
      props.onOpenComments?.() ??
      openSheet({ kind: "comments", checkInId: props.checkIn.id, clubId }),
    openDispute: () => openSheet({ kind: "dispute", checkInId: props.checkIn.id, clubId }),
  };
}

export function ReactionBar(props: ReactionBarProps) {
  const handlers = useReactionBarHandlers(props);
  return (
    <div className="flex items-center gap-1.5">
      {REACTIONS.map((def) => (
        <ReactionChip
          key={def.kind}
          def={def}
          on={props.checkIn.reactions[def.kind].includes(handlers.activeId)}
          count={props.checkIn.reactions[def.kind].length}
          onToggle={() => handlers.toggle(def.kind)}
        />
      ))}
      <CommentCountButton count={props.checkIn.comments.length} onClick={handlers.openComments} />
      {handlers.canDispute && <DisputeButton onClick={handlers.openDispute} />}
    </div>
  );
}

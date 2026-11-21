"use client";

import { Heart, MessageCircle, Siren, Zap } from "lucide-react";
import type { ReactNode } from "react";
import type { CheckIn, ReactionKind } from "@/types/domain";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberIdOrDemo } from "@/state/clubs-state";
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

function canDisputeCheckIn(checkIn: CheckIn, activeId: string, configured: boolean): boolean {
  return (
    !configured &&
    checkIn.memberId !== activeId &&
    checkIn.status !== "voided" &&
    checkIn.dispute?.status !== "open"
  );
}

export interface ReactionBarProps {
  readonly checkIn: CheckIn;
  readonly clubId?: string | null;
  readonly onToggleReaction?: ((kind: ReactionKind) => void) | undefined;
  readonly onOpenComments?: (() => void) | undefined;
}

export function ReactionBar({
  checkIn,
  clubId = null,
  onToggleReaction,
  onOpenComments,
}: ReactionBarProps) {
  const { dispatch } = useAppState();
  const auth = useAuth();
  const { openSheet } = useUi();
  const activeId = activeMemberIdOrDemo({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const canDispute = canDisputeCheckIn(checkIn, activeId, auth.configured);
  const toggle = (kind: ReactionKind) =>
    onToggleReaction?.(kind) ?? dispatch({ type: "toggle_reaction", checkInId: checkIn.id, kind });
  const openComments = () =>
    onOpenComments?.() ?? openSheet({ kind: "comments", checkInId: checkIn.id, clubId });

  return (
    <div className="flex items-center gap-1.5">
      {REACTIONS.map((def) => (
        <ReactionChip
          key={def.kind}
          def={def}
          on={checkIn.reactions[def.kind].includes(activeId)}
          count={checkIn.reactions[def.kind].length}
          onToggle={() => toggle(def.kind)}
        />
      ))}
      <CommentCountButton count={checkIn.comments.length} onClick={openComments} />
      {canDispute && (
        <DisputeButton onClick={() => openSheet({ kind: "dispute", checkInId: checkIn.id })} />
      )}
    </div>
  );
}

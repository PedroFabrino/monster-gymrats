"use client";

import { Heart, MessageCircle, Siren, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isDisputeActive } from "@/domain/disputes";
import {
  applyOptimisticReactions,
  dropCompletedKinds,
  dropKind,
  settleDesiredReactions,
  type DesiredReactions,
} from "@/domain/reactions";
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
  readonly onToggleReaction?: ((kind: ReactionKind) => void | Promise<boolean | void>) | undefined;
  readonly onOpenComments?: (() => void) | undefined;
}

function useOptimisticReactions(props: ReactionBarProps, activeId: string) {
  const { dispatch } = useAppState();
  const [desired, setDesired] = useState<DesiredReactions>({});
  const seqRef = useRef<Partial<Record<ReactionKind, number>>>({});
  const completedRef = useRef<Set<ReactionKind>>(new Set());
  const reactions = props.checkIn.reactions;
  useEffect(() => {
    const completed = new Set(completedRef.current);
    completedRef.current.clear();
    setDesired((prev) =>
      dropCompletedKinds(settleDesiredReactions(reactions, activeId, prev), completed),
    );
  }, [reactions, activeId]);
  const shown = applyOptimisticReactions(reactions, activeId, desired);
  const run = async (kind: ReactionKind) => {
    if (props.onToggleReaction === undefined) {
      dispatch({ type: "toggle_reaction", checkInId: props.checkIn.id, kind });
      return;
    }
    const mySeq = (seqRef.current[kind] ?? 0) + 1;
    seqRef.current[kind] = mySeq;
    completedRef.current.delete(kind);
    setDesired((prev) => ({ ...prev, [kind]: !shown[kind].includes(activeId) }));
    const result = await props.onToggleReaction(kind);
    if (seqRef.current[kind] !== mySeq) return;
    if (result === false) setDesired((prev) => dropKind(prev, kind));
    else completedRef.current.add(kind);
  };
  return { shown, toggle: (kind: ReactionKind) => void run(kind) };
}

function useReactionBarHandlers(props: ReactionBarProps) {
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
  const { shown, toggle } = useOptimisticReactions(props, activeId);
  return {
    activeId,
    canDispute,
    shown,
    toggle,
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
          on={handlers.shown[def.kind].includes(handlers.activeId)}
          count={handlers.shown[def.kind].length}
          onToggle={() => handlers.toggle(def.kind)}
        />
      ))}
      <CommentCountButton count={props.checkIn.comments.length} onClick={handlers.openComments} />
      {handlers.canDispute && <DisputeButton onClick={handlers.openDispute} />}
    </div>
  );
}

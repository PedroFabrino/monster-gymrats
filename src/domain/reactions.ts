import type { ReactionKind } from "@/types/domain";

export type ReactionMap = Readonly<Record<ReactionKind, readonly string[]>>;
export type DesiredReactions = Readonly<Partial<Record<ReactionKind, boolean>>>;

const KINDS: readonly ReactionKind[] = ["bolt", "heart", "siren"];

function applyKind(ids: readonly string[], activeId: string, want: boolean | undefined) {
  if (want === undefined) return ids;
  const has = ids.includes(activeId);
  if (want && !has) return [...ids, activeId];
  if (!want && has) return ids.filter((id) => id !== activeId);
  return ids;
}

/** Overlays the active Member's not-yet-confirmed reaction intent on server reactions. */
export function applyOptimisticReactions(
  reactions: ReactionMap,
  activeId: string,
  desired: DesiredReactions,
): ReactionMap {
  if (activeId === "") return reactions;
  return {
    bolt: applyKind(reactions.bolt, activeId, desired.bolt),
    heart: applyKind(reactions.heart, activeId, desired.heart),
    siren: applyKind(reactions.siren, activeId, desired.siren),
  };
}

/** Drops intents the server reactions already reflect; returns the same object when unchanged. */
export function settleDesiredReactions(
  reactions: ReactionMap,
  activeId: string,
  desired: DesiredReactions,
): DesiredReactions {
  const pending = KINDS.filter((kind) => {
    const want = desired[kind];
    return want !== undefined && reactions[kind].includes(activeId) !== want;
  });
  const keptCount = Object.values(desired).filter((v) => v !== undefined).length;
  if (pending.length === keptCount) return desired;
  return Object.fromEntries(pending.map((kind) => [kind, desired[kind]]));
}

/** Removes one kind's intent; returns the same object when the kind has no intent. */
export function dropKind(desired: DesiredReactions, kind: ReactionKind): DesiredReactions {
  if (desired[kind] === undefined) return desired;
  return Object.fromEntries(Object.entries(desired).filter(([k]) => k !== kind));
}

/**
 * Drops intents whose latest request already completed, even when the server ended in another
 * state (other device or tab); returns the same object when nothing is dropped.
 */
export function dropCompletedKinds(
  desired: DesiredReactions,
  completed: ReadonlySet<ReactionKind>,
): DesiredReactions {
  return KINDS.reduce((acc, kind) => (completed.has(kind) ? dropKind(acc, kind) : acc), desired);
}

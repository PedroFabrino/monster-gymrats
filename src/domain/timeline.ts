import { z } from "zod";
import type {
  BrandId,
  CheckInStatus,
  Comment,
  Dispute,
  Flavor,
  Member,
  ReactionKind,
  StoredCheckIn,
} from "@/types/domain";
import { isCanonicalMonsterFlavor } from "./dex";
import { hoursBetween } from "./time";

export type TimelineFilter = "all" | "check_ins" | "media";
export type TimelineBadgeKind =
  "retro" | "offbrand" | "pending" | "unverified" | "disputed" | "voided";

export const TimelineFilterSchema = z.enum(["all", "check_ins", "media"]);
export const ReactionKindSchema = z.enum(["bolt", "heart", "siren"]);

export const SendClubChatInputSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(500, "Message must be 500 characters or fewer"),
});

export const ToggleCheckInReactionInputSchema = z.object({
  kind: ReactionKindSchema,
});

export const AddCheckInCommentInputSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(280, "Comment must be 280 characters or fewer"),
});

export interface ClubChatMessage {
  readonly id: string;
  readonly clubId: string;
  readonly memberId: string;
  readonly body: string;
  readonly postedAt: string;
}

export interface CheckInReactionRecord {
  readonly checkInId: string;
  readonly memberId: string;
  readonly kind: ReactionKind;
}

export interface CheckInCommentRecord {
  readonly id: string;
  readonly checkInId: string;
  readonly memberId: string;
  readonly body: string;
  readonly postedAt: string;
}

export interface CheckInDisputeRecord extends Dispute {
  readonly checkInId: string;
}

export interface TimelineCheckInView extends StoredCheckIn {
  readonly photoUrl: string | null;
  readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  readonly comments: readonly Comment[];
  readonly dispute: Dispute | null;
}

export type ClubTimelineEventItem =
  | {
      readonly kind: "check_in";
      readonly id: string;
      readonly postedAt: string;
      readonly checkIn: TimelineCheckInView;
    }
  | {
      readonly kind: "chat";
      readonly id: string;
      readonly postedAt: string;
      readonly memberId: string;
      readonly body: string;
    }
  | {
      readonly kind: "system";
      readonly id: string;
      readonly postedAt: string;
      readonly body: string;
    };

export interface ClubTimelineView {
  readonly clubId: string;
  readonly members: readonly Member[];
  readonly items: readonly ClubTimelineEventItem[];
}

export interface ContextualBadge {
  readonly kind: TimelineBadgeKind;
  readonly label: string;
}

export interface BadgeCheckInInput {
  readonly brand: BrandId;
  readonly consumedAt: string;
  readonly postedAt: string;
  readonly exifCapturedAt?: string | null | undefined;
  readonly retroactive: boolean;
  readonly unverified: boolean;
  readonly status: CheckInStatus;
  readonly hasOpenDispute?: boolean | undefined;
}

export interface AssembleClubTimelineInput {
  readonly clubId: string;
  readonly members: readonly Member[];
  readonly flavors: readonly Flavor[];
  readonly checkIns: readonly StoredCheckIn[];
  readonly messages: readonly ClubChatMessage[];
  readonly reactions: readonly CheckInReactionRecord[];
  readonly comments: readonly CheckInCommentRecord[];
  readonly disputes?: readonly CheckInDisputeRecord[] | undefined;
  readonly signedPhotoUrls?: ReadonlyMap<string, string>;
}

const KIND_ORDER: Readonly<Record<ClubTimelineEventItem["kind"], number>> = {
  check_in: 0,
  system: 1,
  chat: 2,
};

export function emptyReactions(): Readonly<Record<ReactionKind, readonly string[]>> {
  return { bolt: [], heart: [], siren: [] };
}

/** Groups reaction rows for a single Check-In into distinct member lists per ReactionKind. */
export function groupReactionsForCheckIn(
  records: readonly CheckInReactionRecord[],
  checkInId: string,
): Readonly<Record<ReactionKind, readonly string[]>> {
  const bolt = new Set<string>();
  const heart = new Set<string>();
  const siren = new Set<string>();
  for (const r of records) {
    if (r.checkInId !== checkInId) continue;
    if (r.kind === "bolt") bolt.add(r.memberId);
    else if (r.kind === "heart") heart.add(r.memberId);
    else siren.add(r.memberId);
  }
  return { bolt: [...bolt], heart: [...heart], siren: [...siren] };
}

/** Strips checkInId from a storage-backed Dispute record to return the core domain Dispute. */
export function toPlainDispute(record: CheckInDisputeRecord): Dispute {
  return {
    id: record.id,
    raisedBy: record.raisedBy,
    reason: record.reason,
    voterIds: record.voterIds,
    votesNeeded: record.votesNeeded,
    expiresAt: record.expiresAt,
    status: record.status,
  };
}

/** Returns the Dispute attached to a Check-In without leaking storage wrapper fields. */
export function findDisputeForCheckIn(
  records: readonly CheckInDisputeRecord[] | undefined,
  checkInId: string,
): Dispute | null {
  const match = records?.find((r) => r.checkInId === checkInId);
  return match === undefined ? null : toPlainDispute(match);
}

/** Extracts and chronologically sorts comments belonging to a single Check-In. */
export function groupCommentsForCheckIn(
  records: readonly CheckInCommentRecord[],
  checkInId: string,
): readonly Comment[] {
  return records
    .filter((r) => r.checkInId === checkInId)
    .map((r) => ({ id: r.id, memberId: r.memberId, body: r.body, postedAt: r.postedAt }))
    .toSorted((a, b) => a.postedAt.localeCompare(b.postedAt) || a.id.localeCompare(b.id));
}

/** Derives first-discovery Club Flavor Dex unlock system events from verified Monster Check-Ins. */
export function buildUnlockSystemEvents(input: {
  readonly clubId: string;
  readonly checkIns: readonly StoredCheckIn[];
  readonly members: readonly Member[];
  readonly flavors: readonly Flavor[];
}): readonly Extract<ClubTimelineEventItem, { readonly kind: "system" }>[] {
  const memberNames = new Map(input.members.map((m) => [m.id, m.displayName]));
  const canonicalMonster = new Map(
    input.flavors.filter(isCanonicalMonsterFlavor).map((f) => [f.id, f]),
  );
  const seenFlavors = new Set<string>();
  const ordered = input.checkIns
    .filter((c) => c.status === "verified")
    .toSorted((a, b) => a.consumedAt.localeCompare(b.consumedAt) || a.id.localeCompare(b.id));

  const events: Extract<ClubTimelineEventItem, { readonly kind: "system" }>[] = [];
  for (const checkIn of ordered) {
    const flavor = canonicalMonster.get(checkIn.flavorId);
    if (flavor === undefined || seenFlavors.has(flavor.id)) continue;
    seenFlavors.add(flavor.id);
    const name = memberNames.get(checkIn.memberId) ?? "Someone";
    events.push({
      kind: "system",
      id: `ev-${input.clubId}-${flavor.id}`,
      postedAt: checkIn.postedAt,
      body: `${name} unlocked ${flavor.name} for the Club!`,
    });
  }
  return events;
}

/** Assembles a chronological Club Timeline stream interleaving Check-Ins, chat messages, and events. */
export function assembleClubTimeline(input: AssembleClubTimelineInput): ClubTimelineView {
  const checkInItems: ClubTimelineEventItem[] = input.checkIns.map((c) => ({
    kind: "check_in",
    id: c.id,
    postedAt: c.postedAt,
    checkIn: {
      ...c,
      photoUrl: c.photoPath === null ? null : (input.signedPhotoUrls?.get(c.photoPath) ?? null),
      reactions: groupReactionsForCheckIn(input.reactions, c.id),
      comments: groupCommentsForCheckIn(input.comments, c.id),
      dispute: findDisputeForCheckIn(input.disputes, c.id),
    },
  }));
  const chatItems: ClubTimelineEventItem[] = input.messages.map((m) => ({
    kind: "chat",
    id: m.id,
    postedAt: m.postedAt,
    memberId: m.memberId,
    body: m.body,
  }));
  const systemItems = buildUnlockSystemEvents({
    clubId: input.clubId,
    checkIns: input.checkIns,
    members: input.members,
    flavors: input.flavors,
  });

  const items = [...checkInItems, ...chatItems, ...systemItems].toSorted(
    (a, b) =>
      a.postedAt.localeCompare(b.postedAt) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.id.localeCompare(b.id),
  );
  return { clubId: input.clubId, members: input.members, items };
}

/** Filters Club Timeline stream for "All Activity", "Check-Ins Only", or "Media Gallery". */
export function filterClubTimelineItems<
  T extends { readonly kind: "check_in" | "chat" | "system" },
>(items: readonly T[], filter: TimelineFilter): readonly T[] {
  if (filter === "all") return items;
  const checkIns = items.filter((item) => item.kind === "check_in");
  return filter === "media" ? checkIns.toReversed() : checkIns;
}

function buildRetroLabel(checkIn: BadgeCheckInInput): string {
  const retroHours = Math.max(0, Math.round(hoursBetween(checkIn.consumedAt, checkIn.postedAt)));
  const hasExif = checkIn.exifCapturedAt !== undefined && checkIn.exifCapturedAt !== null;
  if (hasExif && retroHours < 1) return "Retroactive Check-In • EXIF";
  return `Retroactive Check-In • ${retroHours}h ago`;
}

/** Builds ordered contextual badge chips for a Check-In card across feeds and sheets. */
export function checkInContextualBadges(checkIn: BadgeCheckInInput): readonly ContextualBadge[] {
  const badges: ContextualBadge[] = [];
  if (checkIn.retroactive) badges.push({ kind: "retro", label: buildRetroLabel(checkIn) });
  if (checkIn.brand !== "monster") {
    badges.push({ kind: "offbrand", label: "Off-Brand / Traitor Can" });
  }
  if (checkIn.status === "pending_flavor") {
    badges.push({ kind: "pending", label: "Pending Flavor" });
  }
  if (checkIn.unverified) badges.push({ kind: "unverified", label: "⚠️ Unverified Can" });
  if (checkIn.hasOpenDispute === true) badges.push({ kind: "disputed", label: "BS Disputed" });
  if (checkIn.status === "voided") badges.push({ kind: "voided", label: "Voided" });
  return badges;
}

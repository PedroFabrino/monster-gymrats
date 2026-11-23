import { z } from "zod";
import { extractMentionTokens, resolveMentionedMemberIds } from "@/domain/notifications";
import type { Club, StoredCheckIn } from "@/types/domain";
import { ValidationError } from "./errors";
import type { NotificationDispatcher } from "./notification-ports";
import type { CatalogRepository, ClubRepository, PhotoStorageGateway } from "./ports";

const ResourceIdSchema = z.string().trim().min(1, "ID is required").max(64, "ID is too long");

/** Validates Club or Check-In resource IDs cleanly across timeline endpoints. */
export function validateTimelineResourceId(raw: string, field: "clubId" | "checkInId"): string {
  const parsed = ResourceIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(`Invalid ${field}`, { [field]: ["Must be 1-64 characters"] });
  }
  return parsed.data;
}

/** Generates signed storage URLs for shared Club Check-In photos when storage is wired. */
export async function signTimelineCheckInPhotos(
  storage: PhotoStorageGateway | undefined,
  checkIns: readonly StoredCheckIn[],
): Promise<ReadonlyMap<string, string>> {
  if (storage === undefined) return new Map();
  const paths = [...new Set(checkIns.flatMap((c) => (c.photoPath === null ? [] : [c.photoPath])))];
  return paths.length === 0 ? new Map() : storage.createSignedPhotoUrls(paths);
}

/** Dispatches Web Push / inbox alerts for @mentions inside Club chat messages. */
export async function notifyChatMentions(input: {
  readonly notifications?: NotificationDispatcher | undefined;
  readonly clubs: ClubRepository;
  readonly club: Club;
  readonly actorId: string;
  readonly messageId: string;
  readonly body: string;
}): Promise<void> {
  if (input.notifications === undefined) return;
  if (extractMentionTokens(input.body).length === 0) return;
  const members = await input.clubs.listMembersByIds(input.club.memberIds);
  const recipientIds = resolveMentionedMemberIds(input.body, members, input.actorId);
  if (recipientIds.length === 0) return;
  const actorName = members.find((m) => m.id === input.actorId)?.displayName ?? "Club member";
  await Promise.allSettled([
    input.notifications.dispatchEvent({
      kind: "mention",
      messageId: input.messageId,
      actorId: input.actorId,
      actorName,
      clubId: input.club.id,
      clubName: input.club.name,
      body: input.body,
      recipientIds,
    }),
  ]);
}

/** Dispatches engagement alerts to a Check-In author when a Clubmate reacts or comments. */
export async function notifyCheckInEngagement(input: {
  readonly notifications?: NotificationDispatcher | undefined;
  readonly clubs: ClubRepository;
  readonly catalog: CatalogRepository;
  readonly club: Club;
  readonly checkInId: string;
  readonly actorId: string;
  readonly action: "reaction" | "comment";
  readonly detail?: string | undefined;
}): Promise<void> {
  if (input.notifications === undefined) return;
  const [checkIns, flavors, members] = await Promise.all([
    input.clubs.listClubCheckIns(input.club.id),
    input.catalog.listFlavors(),
    input.clubs.listMembersByIds(input.club.memberIds),
  ]);
  const target = checkIns.find((c) => c.id === input.checkInId);
  if (target === undefined || target.memberId === input.actorId) return;
  const actorName = members.find((m) => m.id === input.actorId)?.displayName ?? "Club member";
  const flavorName =
    flavors.find((f) => f.id === target.flavorId)?.name ?? target.requestedFlavorName ?? "Monster";
  await Promise.allSettled([
    input.notifications.dispatchEvent({
      kind: "reaction",
      action: input.action,
      checkInId: input.checkInId,
      actorId: input.actorId,
      actorName,
      clubId: input.club.id,
      clubName: input.club.name,
      flavorName,
      detail: input.detail,
      recipientIds: [target.memberId],
    }),
  ]);
}

/** Dispatches Dispute opened or resolved alerts to shared Club members. */
export async function notifyDisputeActivity(input: {
  readonly notifications?: NotificationDispatcher | undefined;
  readonly clubs: ClubRepository;
  readonly club: Club;
  readonly checkInId: string;
  readonly actorId: string;
  readonly phase: "opened" | "resolved";
  readonly outcome?: "cleared" | "voided" | undefined;
  readonly reason: string;
}): Promise<void> {
  if (input.notifications === undefined) return;
  const members = await input.clubs.listMembersByIds([input.actorId]);
  const actorName = members[0]?.displayName ?? "Club member";
  await Promise.allSettled([
    input.notifications.dispatchEvent({
      kind: "dispute",
      phase: input.phase,
      outcome: input.outcome,
      checkInId: input.checkInId,
      actorId: input.actorId,
      actorName,
      clubId: input.club.id,
      clubName: input.club.name,
      reason: input.reason,
      recipientIds: input.club.memberIds,
    }),
  ]);
}

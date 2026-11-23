import type { NotificationDispatcher } from "./notification-ports";
import type { ClubRepository, MemberProfileRepository } from "./ports";

export interface NotifyClubCheckInSharedInput {
  readonly notifications?: NotificationDispatcher | undefined;
  readonly clubs?: ClubRepository | undefined;
  readonly profiles?: MemberProfileRepository | undefined;
  readonly checkInId: string;
  readonly actorId: string;
  readonly flavorName: string;
  readonly clubIds: readonly string[];
}

/** Dispatches Club Check-In push notifications for every Club target on a shared Check-In. */
export async function notifyClubCheckInShared(input: NotifyClubCheckInSharedInput): Promise<void> {
  if (
    input.notifications === undefined ||
    input.clubs === undefined ||
    input.clubIds.length === 0
  ) {
    return;
  }
  const dispatcher = input.notifications;
  const clubsRepo = input.clubs;
  const [profile, targetClubs] = await Promise.all([
    input.profiles === undefined ? Promise.resolve(null) : input.profiles.findById(input.actorId),
    Promise.all(input.clubIds.map((clubId) => clubsRepo.findById(clubId))),
  ]);
  const actorName = profile?.displayName ?? "Club member";
  await Promise.allSettled(
    targetClubs.flatMap((club) =>
      club === null
        ? []
        : [
            dispatcher.dispatchEvent({
              kind: "check_in",
              checkInId: input.checkInId,
              actorId: input.actorId,
              actorName,
              clubId: club.id,
              clubName: club.name,
              flavorName: input.flavorName,
              recipientIds: club.memberIds,
            }),
          ],
    ),
  );
}

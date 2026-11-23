import {
  DISPUTE_WINDOW_HOURS,
  disputeQuorum,
  OpenDisputeInputSchema,
  PatchDisputeInputSchema,
  ResolveDisputeInputSchema,
} from "@/domain/disputes";
import { addHours } from "@/domain/time";
import {
  AddCheckInCommentInputSchema,
  assembleClubTimeline,
  SendClubChatInputSchema,
  ToggleCheckInReactionInputSchema,
  type ClubChatMessage,
  type ClubTimelineView,
} from "@/domain/timeline";
import type { Club, Comment, ReactionKind } from "@/types/domain";
import {
  notifyChatMentions,
  notifyCheckInEngagement,
  notifyDisputeActivity,
  signTimelineCheckInPhotos,
  validateTimelineResourceId,
} from "./club-timeline-notifications";
import { NotFoundError, UnauthorizedError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  Clock,
  ClubRepository,
  ClubTimelineRepository,
  DisputeMutationResult,
  IdGenerator,
  NotificationDispatcher,
  PhotoStorageGateway,
} from "./ports";
import { parseValidatedInput } from "./validation";

export interface ClubTimelineServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly clubs: ClubRepository;
  readonly catalog: CatalogRepository;
  readonly timeline: ClubTimelineRepository;
  readonly notifications?: NotificationDispatcher;
  readonly photoStorage?: PhotoStorageGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/** Coordinates unified Club Timeline assembly, chat, reactions, and comments with Club-member guards. */
export class ClubTimelineService {
  public constructor(private readonly deps: ClubTimelineServiceDeps) {}

  private async requireClubMember(
    rawClubId: string,
  ): Promise<{ readonly userId: string; readonly club: Club }> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const clubId = validateTimelineResourceId(rawClubId, "clubId");
    const club = await this.deps.clubs.findById(clubId);
    if (club === null) throw new NotFoundError("Club was not found");
    if (!club.memberIds.includes(user.id)) {
      throw new UnauthorizedError("Only Club members can access this Club Timeline");
    }
    return { userId: user.id, club };
  }

  private async requireSharedCheckIn(
    rawClubId: string,
    rawCheckInId: string,
  ): Promise<{ readonly userId: string; readonly club: Club; readonly checkInId: string }> {
    const { userId, club } = await this.requireClubMember(rawClubId);
    const checkInId = validateTimelineResourceId(rawCheckInId, "checkInId");
    const shared = await this.deps.timeline.isCheckInSharedToClub(checkInId, club.id);
    if (!shared) throw new NotFoundError("Check-In was not found in this Club");
    return { userId, club, checkInId };
  }

  public async getClubTimeline(clubId: string): Promise<ClubTimelineView> {
    const { club } = await this.requireClubMember(clubId);
    const [members, flavors, checkIns, messages] = await Promise.all([
      this.deps.clubs.listMembersByIds(club.memberIds),
      this.deps.catalog.listFlavors(),
      this.deps.clubs.listClubCheckIns(club.id),
      this.deps.timeline.listMessages(club.id),
    ]);
    const checkInIds = checkIns.map((c) => c.id);
    const [reactions, comments, disputes, signedPhotoUrls] = await Promise.all([
      checkInIds.length === 0 ? [] : this.deps.timeline.listReactionsForCheckIns(checkInIds),
      checkInIds.length === 0 ? [] : this.deps.timeline.listCommentsForCheckIns(checkInIds),
      checkInIds.length === 0
        ? []
        : this.deps.timeline.listDisputesForCheckIns(club.id, checkInIds),
      signTimelineCheckInPhotos(this.deps.photoStorage, checkIns),
    ]);
    return assembleClubTimeline({
      clubId: club.id,
      members,
      flavors,
      checkIns,
      messages,
      reactions,
      comments,
      disputes,
      signedPhotoUrls,
    });
  }

  public async sendChatMessage(rawClubId: string, rawInput: unknown): Promise<ClubChatMessage> {
    const { userId, club } = await this.requireClubMember(rawClubId);
    const input = parseValidatedInput(SendClubChatInputSchema, rawInput, "Invalid chat message");
    const created = await this.deps.timeline.createMessage({
      id: this.deps.ids.nextId(),
      clubId: club.id,
      memberId: userId,
      body: input.body,
      postedAt: this.deps.clock.nowIso(),
    });
    await notifyChatMentions({
      notifications: this.deps.notifications,
      clubs: this.deps.clubs,
      club,
      actorId: userId,
      messageId: created.id,
      body: created.body,
    });
    return created;
  }

  public async toggleReaction(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }> {
    const { userId, club, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const input = parseValidatedInput(
      ToggleCheckInReactionInputSchema,
      rawInput,
      "Invalid reaction",
    );
    const result = await this.deps.timeline.toggleReaction({
      checkInId,
      memberId: userId,
      kind: input.kind,
    });
    if (result.added) {
      await notifyCheckInEngagement({
        notifications: this.deps.notifications,
        clubs: this.deps.clubs,
        catalog: this.deps.catalog,
        club,
        checkInId,
        actorId: userId,
        action: "reaction",
      });
    }
    return result;
  }

  public async addComment(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<Comment> {
    const { userId, club, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const input = parseValidatedInput(AddCheckInCommentInputSchema, rawInput, "Invalid comment");
    const comment = await this.deps.timeline.createComment({
      id: this.deps.ids.nextId(),
      checkInId,
      memberId: userId,
      body: input.body,
      postedAt: this.deps.clock.nowIso(),
    });
    await notifyCheckInEngagement({
      notifications: this.deps.notifications,
      clubs: this.deps.clubs,
      catalog: this.deps.catalog,
      club,
      checkInId,
      actorId: userId,
      action: "comment",
      detail: comment.body,
    });
    return comment;
  }

  public async openDispute(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<DisputeMutationResult> {
    const { userId, club, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const input = parseValidatedInput(OpenDisputeInputSchema, rawInput, "Invalid dispute input");
    const nowIso = this.deps.clock.nowIso();
    const result = await this.deps.timeline.openDispute({
      id: this.deps.ids.nextId(),
      clubId: club.id,
      checkInId,
      raisedBy: userId,
      reason: input.reason,
      votesNeeded: disputeQuorum(club.memberIds.length),
      nowIso,
      expiresAt: addHours(nowIso, DISPUTE_WINDOW_HOURS),
    });
    await notifyDisputeActivity({
      notifications: this.deps.notifications,
      clubs: this.deps.clubs,
      club,
      checkInId,
      actorId: userId,
      phase: "opened",
      reason: result.dispute.reason,
    });
    return result;
  }

  public async voteDispute(
    rawClubId: string,
    rawCheckInId: string,
  ): Promise<DisputeMutationResult> {
    const { userId, club, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const result = await this.deps.timeline.voteDispute({
      clubId: club.id,
      checkInId,
      voterId: userId,
      nowIso: this.deps.clock.nowIso(),
    });
    if (result.dispute.status === "voided") {
      await notifyDisputeActivity({
        notifications: this.deps.notifications,
        clubs: this.deps.clubs,
        club,
        checkInId,
        actorId: userId,
        phase: "resolved",
        outcome: "voided",
        reason: result.dispute.reason,
      });
    }
    return result;
  }

  public async resolveDispute(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<DisputeMutationResult> {
    const { userId, club, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    if (!club.adminIds.includes(userId)) {
      throw new UnauthorizedError("Only Club admins can resolve a Dispute");
    }
    const input = parseValidatedInput(
      ResolveDisputeInputSchema,
      rawInput,
      "Invalid dispute resolution",
    );
    const nowIso = this.deps.clock.nowIso();
    const reason = input.outcome === "voided" ? input.reason : undefined;
    const result = await this.deps.timeline.resolveDispute({
      id: this.deps.ids.nextId(),
      clubId: club.id,
      checkInId,
      adminId: userId,
      outcome: input.outcome,
      ...(reason === undefined ? {} : { reason }),
      votesNeeded: disputeQuorum(club.memberIds.length),
      nowIso,
      expiresAt: addHours(nowIso, DISPUTE_WINDOW_HOURS),
    });
    await notifyDisputeActivity({
      notifications: this.deps.notifications,
      clubs: this.deps.clubs,
      club,
      checkInId,
      actorId: userId,
      phase: "resolved",
      outcome: input.outcome,
      reason: result.dispute.reason,
    });
    return result;
  }

  public async patchDispute(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<DisputeMutationResult> {
    const input = parseValidatedInput(PatchDisputeInputSchema, rawInput, "Invalid dispute action");
    if (input.action === "vote") return this.voteDispute(rawClubId, rawCheckInId);
    const reason = input.outcome === "voided" ? input.reason : undefined;
    return this.resolveDispute(rawClubId, rawCheckInId, {
      outcome: input.outcome,
      ...(reason === undefined ? {} : { reason }),
    });
  }
}

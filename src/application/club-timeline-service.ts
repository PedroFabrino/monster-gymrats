import { z, type ZodError } from "zod";
import {
  AddCheckInCommentInputSchema,
  assembleClubTimeline,
  SendClubChatInputSchema,
  ToggleCheckInReactionInputSchema,
  type ClubChatMessage,
  type ClubTimelineView,
} from "@/domain/timeline";
import type { Club, Comment, ReactionKind, StoredCheckIn } from "@/types/domain";
import { collectFieldErrors, NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  Clock,
  ClubRepository,
  ClubTimelineRepository,
  IdGenerator,
  PhotoStorageGateway,
} from "./ports";

export interface ClubTimelineServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly clubs: ClubRepository;
  readonly catalog: CatalogRepository;
  readonly timeline: ClubTimelineRepository;
  readonly photoStorage?: PhotoStorageGateway;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

const ResourceIdSchema = z.string().trim().min(1, "ID is required").max(64, "ID is too long");

function validateResourceId(raw: string, field: "clubId" | "checkInId"): string {
  const parsed = ResourceIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(`Invalid ${field}`, { [field]: ["Must be 1-64 characters"] });
  }
  return parsed.data;
}

function parseInput<T>(
  schema: {
    readonly safeParse: (v: unknown) => {
      readonly success: boolean;
      readonly data?: T;
      readonly error?: ZodError;
    };
  },
  raw: unknown,
  message: string,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success || parsed.data === undefined) {
    throw new ValidationError(
      message,
      parsed.error === undefined ? {} : collectFieldErrors(parsed.error),
    );
  }
  return parsed.data;
}

async function signCheckInPhotos(
  storage: PhotoStorageGateway | undefined,
  checkIns: readonly StoredCheckIn[],
): Promise<ReadonlyMap<string, string>> {
  if (storage === undefined) return new Map();
  const paths = [...new Set(checkIns.flatMap((c) => (c.photoPath === null ? [] : [c.photoPath])))];
  return paths.length === 0 ? new Map() : storage.createSignedPhotoUrls(paths);
}

/** Coordinates unified Club Timeline assembly, chat, reactions, and comments with Club-member guards. */
export class ClubTimelineService {
  public constructor(private readonly deps: ClubTimelineServiceDeps) {}

  private async requireClubMember(
    rawClubId: string,
  ): Promise<{ readonly userId: string; readonly club: Club }> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const clubId = validateResourceId(rawClubId, "clubId");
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
  ): Promise<{ readonly userId: string; readonly clubId: string; readonly checkInId: string }> {
    const { userId, club } = await this.requireClubMember(rawClubId);
    const checkInId = validateResourceId(rawCheckInId, "checkInId");
    const shared = await this.deps.timeline.isCheckInSharedToClub(checkInId, club.id);
    if (!shared) throw new NotFoundError("Check-In was not found in this Club");
    return { userId, clubId: club.id, checkInId };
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
    const [reactions, comments, signedPhotoUrls] = await Promise.all([
      checkInIds.length === 0 ? [] : this.deps.timeline.listReactionsForCheckIns(checkInIds),
      checkInIds.length === 0 ? [] : this.deps.timeline.listCommentsForCheckIns(checkInIds),
      signCheckInPhotos(this.deps.photoStorage, checkIns),
    ]);
    return assembleClubTimeline({
      clubId: club.id,
      members,
      flavors,
      checkIns,
      messages,
      reactions,
      comments,
      signedPhotoUrls,
    });
  }

  public async sendChatMessage(rawClubId: string, rawInput: unknown): Promise<ClubChatMessage> {
    const { userId, club } = await this.requireClubMember(rawClubId);
    const input = parseInput(SendClubChatInputSchema, rawInput, "Invalid chat message");
    return this.deps.timeline.createMessage({
      id: this.deps.ids.nextId(),
      clubId: club.id,
      memberId: userId,
      body: input.body,
      postedAt: this.deps.clock.nowIso(),
    });
  }

  public async toggleReaction(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<{
    readonly added: boolean;
    readonly reactions: Readonly<Record<ReactionKind, readonly string[]>>;
  }> {
    const { userId, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const input = parseInput(ToggleCheckInReactionInputSchema, rawInput, "Invalid reaction");
    return this.deps.timeline.toggleReaction({ checkInId, memberId: userId, kind: input.kind });
  }

  public async addComment(
    rawClubId: string,
    rawCheckInId: string,
    rawInput: unknown,
  ): Promise<Comment> {
    const { userId, checkInId } = await this.requireSharedCheckIn(rawClubId, rawCheckInId);
    const input = parseInput(AddCheckInCommentInputSchema, rawInput, "Invalid comment");
    return this.deps.timeline.createComment({
      id: this.deps.ids.nextId(),
      checkInId,
      memberId: userId,
      body: input.body,
      postedAt: this.deps.clock.nowIso(),
    });
  }
}

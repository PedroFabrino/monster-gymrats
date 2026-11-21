import type { ZodError } from "zod";
import {
  assembleClubDetailProjection,
  buildClubInviteCode,
  buildClubSlug,
  ClubDetailQuerySchema,
  CreateClubInputSchema,
  idToken,
  JoinClubByCodeInputSchema,
  UpdateClubSettingsInputSchema,
  type ClubDetailView,
  type ClubInvitePreview,
} from "@/domain/club";
import type { Club } from "@/types/domain";
import { collectFieldErrors, NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  Clock,
  ClubRepository,
  IdGenerator,
} from "./ports";

export interface ClubServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly clubs: ClubRepository;
  readonly catalog: CatalogRepository;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

function parseWith<T>(
  schema: {
    readonly safeParse: (v: unknown) => {
      readonly success: boolean;
      readonly data?: T;
      readonly error?: ZodError;
    };
  },
  rawInput: unknown,
  message: string,
): T {
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success || parsed.data === undefined) {
    throw new ValidationError(
      message,
      parsed.error === undefined ? {} : collectFieldErrors(parsed.error),
    );
  }
  return parsed.data;
}

/** Coordinates permanent Club creation, settings, invite auto-join, and cooperative standings. */
export class ClubService {
  public constructor(private readonly deps: ClubServiceDeps) {}

  public async listMyClubs(): Promise<readonly Club[]> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    return this.deps.clubs.listByMember(user.id);
  }

  public async createClub(rawInput: unknown): Promise<Club> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const input = parseWith(CreateClubInputSchema, rawInput, "Invalid Club input");
    const token = idToken(this.deps.ids.nextId());
    const club: Club = {
      id: buildClubSlug(input.name, token),
      name: input.name,
      inviteCode: buildClubInviteCode(input.name, token),
      memberIds: [user.id],
      adminIds: [user.id],
      tagline: input.tagline,
      photoMandatory: input.photoMandatory,
    };
    return this.deps.clubs.createClub(club, user.id);
  }

  public async updateClubSettings(clubId: string, rawInput: unknown): Promise<Club> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const existing = await this.deps.clubs.findById(clubId);
    if (existing === null) throw new NotFoundError("Club was not found");
    if (!existing.adminIds.includes(user.id)) {
      throw new UnauthorizedError("Only Club admins can update Club settings");
    }
    const input = parseWith(UpdateClubSettingsInputSchema, rawInput, "Invalid Club settings");
    const nextName = input.name ?? existing.name;
    const nextInviteCode = input.regenerateInviteCode
      ? buildClubInviteCode(nextName, idToken(this.deps.ids.nextId()))
      : existing.inviteCode;
    return this.deps.clubs.updateClub({
      ...existing,
      name: nextName,
      tagline: input.tagline ?? existing.tagline,
      photoMandatory: input.photoMandatory ?? existing.photoMandatory ?? true,
      inviteCode: nextInviteCode,
    });
  }

  public async getInvitePreview(rawCode: string): Promise<ClubInvitePreview> {
    const parsed = parseWith(JoinClubByCodeInputSchema, { code: rawCode }, "Invalid invite code");
    const preview = await this.deps.clubs.findInvitePreview(parsed.code);
    if (preview === null) throw new NotFoundError("Club invite was not found");
    return preview;
  }

  public async joinClubByCode(rawInput: unknown): Promise<Club> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const input = parseWith(JoinClubByCodeInputSchema, rawInput, "Invalid Club invite code");
    const joined = await this.deps.clubs.joinByCode(input.code, user.id);
    if (joined === null) throw new NotFoundError("Club invite was not found");
    return joined;
  }

  public async getClubDetail(clubId: string, rawQuery: unknown = {}): Promise<ClubDetailView> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();
    const query = parseWith(ClubDetailQuerySchema, rawQuery, "Invalid Club query");
    const club = await this.deps.clubs.findById(clubId);
    if (club === null) throw new NotFoundError("Club was not found");
    if (!club.memberIds.includes(user.id)) {
      throw new UnauthorizedError("You must join this Club before viewing it");
    }
    const [members, flavors, checkIns] = await Promise.all([
      this.deps.clubs.listMembersByIds(club.memberIds),
      this.deps.catalog.listFlavors(),
      this.deps.clubs.listClubCheckIns(club.id),
    ]);
    return assembleClubDetailProjection({
      club,
      members,
      flavors,
      checkIns,
      window: query.window,
      nowIso: this.deps.clock.nowIso(),
    });
  }
}

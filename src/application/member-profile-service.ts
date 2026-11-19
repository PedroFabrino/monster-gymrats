import type { z } from "zod";
import type { AuthUser } from "@/domain/auth";
import { deriveMemberHandle, ProfileInputSchema } from "@/domain/profile";
import type { Member } from "@/types/domain";
import {
  HandleConflictError,
  UnauthorizedError,
  ValidationError,
  type FieldErrorMap,
} from "./errors";
import type { AuthSessionGateway, MemberProfileRepository } from "./ports";

export interface MemberProfileView {
  readonly user: AuthUser;
  readonly profile: Member | null;
  readonly onboardingComplete: boolean;
}

export interface MemberProfileServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly profiles: MemberProfileRepository;
}

const MAX_HANDLE_RETRIES = 3;

function collectFieldErrors(error: z.ZodError): FieldErrorMap {
  const grouped: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    const list = grouped[field] ?? [];
    grouped[field] = [...list, issue.message];
  }
  return grouped;
}

function resolveAvatarUrl(
  inputUrl: string | null | undefined,
  existing: Member | null,
  user: AuthUser,
): string | null {
  if (inputUrl === undefined) {
    return existing !== null ? existing.avatarUrl : user.avatarUrl;
  }
  return inputUrl === "" ? null : inputUrl;
}

function deriveAttemptHandle(displayName: string, userId: string, attempt: number): string {
  if (attempt === 0) return deriveMemberHandle(displayName, userId);
  return deriveMemberHandle(`${displayName}${attempt}`, `${userId}${attempt}`);
}

/** Coordinates authenticated Member profile retrieval and onboarding updates. */
export class MemberProfileService {
  private readonly auth: AuthSessionGateway;
  private readonly profiles: MemberProfileRepository;

  public constructor(deps: MemberProfileServiceDeps) {
    this.auth = deps.auth;
    this.profiles = deps.profiles;
  }

  /** Returns the authenticated user's profile and onboarding completion status. */
  public async getMyProfile(): Promise<MemberProfileView> {
    const user = await this.auth.getCurrentUser();
    if (user === null) {
      throw new UnauthorizedError();
    }
    const profile = await this.profiles.findById(user.id);
    return {
      user,
      profile,
      onboardingComplete: profile !== null,
    };
  }

  /** Validates and persists the authenticated user's Member profile. */
  public async upsertMyProfile(rawInput: unknown): Promise<Member> {
    const user = await this.auth.getCurrentUser();
    if (user === null) {
      throw new UnauthorizedError();
    }
    const parsed = ProfileInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError("Invalid profile input", collectFieldErrors(parsed.error));
    }
    const existing = await this.profiles.findById(user.id);
    return this.persistWithHandleRetry({ user, existing, input: parsed.data });
  }

  private async persistWithHandleRetry(ctx: {
    readonly user: AuthUser;
    readonly existing: Member | null;
    readonly input: z.infer<typeof ProfileInputSchema>;
  }): Promise<Member> {
    const { user, existing, input } = ctx;
    const baseMember = {
      id: user.id,
      displayName: input.displayName,
      avatarColor: input.avatarColor,
      avatarUrl: resolveAvatarUrl(input.avatarUrl, existing, user),
      timezone: input.timezone,
      signatureFlavorId: input.signatureFlavorId,
    };
    if (existing !== null) {
      return this.profiles.upsert({ ...baseMember, handle: existing.handle });
    }
    for (let attempt = 0; attempt <= MAX_HANDLE_RETRIES; attempt += 1) {
      const handle = deriveAttemptHandle(input.displayName, user.id, attempt);
      try {
        return await this.profiles.upsert({ ...baseMember, handle });
      } catch (error) {
        if (!(error instanceof HandleConflictError) || attempt === MAX_HANDLE_RETRIES) throw error;
      }
    }
    throw new HandleConflictError();
  }
}

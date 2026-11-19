import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/domain/auth";
import type { Member } from "@/types/domain";
import { HandleConflictError, UnauthorizedError, ValidationError } from "./errors";
import { MemberProfileService } from "./member-profile-service";
import type { AuthSessionGateway, MemberProfileRepository } from "./ports";

class FakeAuthSessionGateway implements AuthSessionGateway {
  public constructor(private readonly user: AuthUser | null) {}
  public async getCurrentUser(): Promise<AuthUser | null> {
    return this.user;
  }
}

class FakeMemberProfileRepository implements MemberProfileRepository {
  public readonly store = new Map<string, Member>();
  public constructor(initial: readonly Member[] = []) {
    for (const member of initial) this.store.set(member.id, member);
  }
  public async findById(id: string): Promise<Member | null> {
    return this.store.get(id) ?? null;
  }
  public async upsert(member: Member): Promise<Member> {
    this.store.set(member.id, member);
    return member;
  }
}

const SAMPLE_USER: AuthUser = {
  id: "a1b2c3d4-1111-2222-3333-444455556666",
  email: "rafa@example.com",
  suggestedName: "Rafa",
  avatarUrl: "https://lh3.googleusercontent.com/avatar.png",
};

function validPayload(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    displayName: "Rafa",
    avatarColor: "#95D600",
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
    ...overrides,
  };
}

describe("MemberProfileService", () => {
  it("throws UnauthorizedError when reading profile without session", async () => {
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(null),
      profiles: new FakeMemberProfileRepository(),
    });
    await expect(service.getMyProfile()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("returns onboardingComplete false when authenticated user has no profile yet", async () => {
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: new FakeMemberProfileRepository(),
    });
    expect(await service.getMyProfile()).toEqual({
      user: SAMPLE_USER,
      profile: null,
      onboardingComplete: false,
    });
  });

  it("returns onboardingComplete true when member profile exists", async () => {
    const existing: Member = {
      id: SAMPLE_USER.id,
      displayName: "Rafa",
      handle: "rafa_a1b2",
      avatarColor: "#95D600",
      avatarUrl: SAMPLE_USER.avatarUrl,
      timezone: "America/Sao_Paulo",
      signatureFlavorId: "ultra-zero",
    };
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: new FakeMemberProfileRepository([existing]),
    });
    expect(await service.getMyProfile()).toEqual({
      user: SAMPLE_USER,
      profile: existing,
      onboardingComplete: true,
    });
  });

  it("rejects unauthenticated profile writes without modifying repository", async () => {
    const repo = new FakeMemberProfileRepository();
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(null),
      profiles: repo,
    });
    await expect(service.upsertMyProfile(validPayload())).rejects.toBeInstanceOf(UnauthorizedError);
    expect(repo.store.size).toBe(0);
  });

  it("creates a profile inheriting OAuth avatarUrl when omitted and deriving deterministic handle", async () => {
    const repo = new FakeMemberProfileRepository();
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: repo,
    });
    const created = await service.upsertMyProfile(
      validPayload({
        displayName: "  Night Owl  ",
        avatarColor: "#00D4FF",
        timezone: "America/Sao_Paulo",
        signatureFlavorId: "ultra-paradise",
      }),
    );
    expect(created).toEqual({
      id: SAMPLE_USER.id,
      displayName: "Night Owl",
      handle: "nightowl_a1b2",
      avatarColor: "#00D4FF",
      avatarUrl: SAMPLE_USER.avatarUrl,
      timezone: "America/Sao_Paulo",
      signatureFlavorId: "ultra-paradise",
    });
    expect(repo.store.get(SAMPLE_USER.id)).toEqual(created);
  });

  it("updates an existing profile and preserves explicit avatarUrl clear across future saves", async () => {
    const existing: Member = {
      id: SAMPLE_USER.id,
      displayName: "Old Name",
      handle: "oldname_a1b2",
      avatarColor: "#95D600",
      avatarUrl: SAMPLE_USER.avatarUrl,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    };
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: new FakeMemberProfileRepository([existing]),
    });

    const cleared = await service.upsertMyProfile(
      validPayload({
        displayName: "New Name",
        avatarColor: "#FF4D8D",
        avatarUrl: "",
        timezone: "America/New_York",
        signatureFlavorId: "mango-loco",
      }),
    );
    expect(cleared).toMatchObject({ handle: "oldname_a1b2", avatarUrl: null });

    const replaced = await service.upsertMyProfile(
      validPayload({ avatarUrl: "https://cdn.example.com/custom.png" }),
    );
    expect(replaced.avatarUrl).toBe("https://cdn.example.com/custom.png");

    expect((await service.upsertMyProfile(validPayload({ avatarUrl: null }))).avatarUrl).toBeNull();
    expect((await service.upsertMyProfile(validPayload())).avatarUrl).toBeNull();
  });

  it("throws ValidationError with fieldErrors on invalid profile fields", async () => {
    const repo = new FakeMemberProfileRepository();
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: repo,
    });
    const cases = [
      { field: "displayName", payload: validPayload({ displayName: "   " }) },
      { field: "displayName", payload: validPayload({ displayName: "A".repeat(31) }) },
      { field: "avatarColor", payload: validPayload({ avatarColor: "volt" }) },
      { field: "avatarUrl", payload: validPayload({ avatarUrl: "javascript:alert(1)" }) },
      { field: "timezone", payload: validPayload({ timezone: "Mars/Olympus" }) },
      {
        field: "signatureFlavorId",
        payload: validPayload({ signatureFlavorId: "redbull-sugarfree" }),
      },
      {
        field: "signatureFlavorId",
        payload: validPayload({ signatureFlavorId: "does-not-exist" }),
      },
    ];
    for (const testCase of cases) {
      let caught: unknown;
      try {
        await service.upsertMyProfile(testCase.payload);
      } catch (err) {
        caught = err;
      }
      expect(caught, testCase.field).toBeInstanceOf(ValidationError);
      if (caught instanceof ValidationError) {
        expect(caught.fieldErrors[testCase.field], testCase.field).toBeDefined();
      }
    }
    expect(repo.store.size).toBe(0);
  });

  it("retries handle derivation on HandleConflictError and throws after max attempts", async () => {
    let attempts = 0;
    const service = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: {
        findById: async () => null,
        upsert: async (member) => {
          attempts += 1;
          if (attempts === 1) throw new HandleConflictError();
          return member;
        },
      },
    });
    const created = await service.upsertMyProfile(validPayload());
    expect(attempts).toBe(2);
    expect(created.handle).not.toBe("rafa_a1b2");

    const failing = new MemberProfileService({
      auth: new FakeAuthSessionGateway(SAMPLE_USER),
      profiles: {
        findById: async () => null,
        upsert: async () => {
          throw new HandleConflictError();
        },
      },
    });
    await expect(failing.upsertMyProfile(validPayload())).rejects.toBeInstanceOf(
      HandleConflictError,
    );
  });
});

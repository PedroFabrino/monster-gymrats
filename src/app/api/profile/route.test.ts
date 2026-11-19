import { describe, expect, it } from "vitest";
import { MemberProfileService } from "@/application/member-profile-service";
import type { AuthSessionGateway, MemberProfileRepository } from "@/application/ports";
import type { AuthUser } from "@/domain/auth";
import type { Member } from "@/types/domain";
import { handleGetSession } from "../auth/session/handlers";
import { handleGetProfile, handlePutProfile } from "./handlers";

class FakeAuthGateway implements AuthSessionGateway {
  public constructor(private readonly user: AuthUser | null) {}

  public async getCurrentUser(): Promise<AuthUser | null> {
    return this.user;
  }
}

class FakeRepo implements MemberProfileRepository {
  public readonly map = new Map<string, Member>();

  public async findById(id: string): Promise<Member | null> {
    return this.map.get(id) ?? null;
  }

  public async upsert(member: Member): Promise<Member> {
    this.map.set(member.id, member);
    return member;
  }
}

const USER: AuthUser = {
  id: "u-1234",
  email: "rat@example.com",
  suggestedName: "GymRat",
  avatarUrl: null,
};

function makeService(user: AuthUser | null, initial?: Member): MemberProfileService {
  const repo = new FakeRepo();
  if (initial !== undefined) {
    repo.map.set(initial.id, initial);
  }
  return new MemberProfileService({
    auth: new FakeAuthGateway(user),
    profiles: repo,
  });
}

describe("profile and session route handlers", () => {
  it("returns 503 when profile service is unavailable", async () => {
    const getRes = await handleGetProfile(null);
    expect(getRes.status).toBe(503);
    expect(await getRes.json()).toMatchObject({ error: { code: "SERVICE_UNAVAILABLE" } });

    const putRes = await handlePutProfile(
      new Request("https://app.test/api/profile", { method: "PUT", body: "{}" }),
      null,
    );
    expect(putRes.status).toBe(503);
  });

  it("enforces 401 unauthorized on GET and PUT /api/profile", async () => {
    const service = makeService(null);

    const getRes = await handleGetProfile(service);
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });

    const putRes = await handlePutProfile(
      new Request("https://app.test/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Rafa",
          avatarColor: "#95D600",
          timezone: "UTC",
          signatureFlavorId: "ultra-zero",
        }),
      }),
      service,
    );
    expect(putRes.status).toBe(401);
  });

  it("returns 400 INVALID_JSON on malformed PUT body", async () => {
    const res = await handlePutProfile(
      new Request("https://app.test/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      }),
      makeService(USER),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "INVALID_JSON" } });
  });

  it("returns 400 VALIDATION_ERROR with fieldErrors on invalid PUT payload", async () => {
    const res = await handlePutProfile(
      new Request("https://app.test/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: " ",
          avatarColor: "bad",
          timezone: "Invalid/Zone",
          signatureFlavorId: "redbull-sugarfree",
        }),
      }),
      makeService(USER),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        fieldErrors: {
          displayName: expect.any(Array),
          timezone: expect.any(Array),
          signatureFlavorId: expect.any(Array),
        },
      },
    });
  });

  it("creates, updates, and reads profile on GET/PUT /api/profile", async () => {
    const service = makeService(USER);

    const emptyGet = await handleGetProfile(service);
    expect(emptyGet.status).toBe(200);
    expect(await emptyGet.json()).toEqual({
      user: USER,
      profile: null,
      onboardingComplete: false,
    });

    const createRes = await handlePutProfile(
      new Request("https://app.test/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Rafa",
          avatarColor: "#95D600",
          timezone: "America/Sao_Paulo",
          signatureFlavorId: "ultra-zero",
        }),
      }),
      service,
    );
    expect(createRes.status).toBe(200);
    expect(await createRes.json()).toMatchObject({
      profile: {
        id: USER.id,
        displayName: "Rafa",
        timezone: "America/Sao_Paulo",
        signatureFlavorId: "ultra-zero",
      },
    });

    const filledGet = await handleGetProfile(service);
    expect(filledGet.status).toBe(200);
    expect(await filledGet.json()).toMatchObject({ onboardingComplete: true });
  });

  it("reports session status for unconfigured, signed-out, and authenticated callers", async () => {
    const unconfigured = await handleGetSession(null);
    expect(unconfigured.status).toBe(200);
    expect(await unconfigured.json()).toEqual({
      configured: false,
      authenticated: false,
      user: null,
      profile: null,
    });

    const signedOut = await handleGetSession(makeService(null));
    expect(signedOut.status).toBe(200);
    expect(await signedOut.json()).toEqual({
      configured: true,
      authenticated: false,
      user: null,
      profile: null,
    });

    const member: Member = {
      id: USER.id,
      displayName: "Rafa",
      handle: "rafa_u123",
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    };
    const signedIn = await handleGetSession(makeService(USER, member));
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toEqual({
      configured: true,
      authenticated: true,
      user: USER,
      profile: member,
    });
  });

  it("returns sanitized 500 JSON when repository fails unexpectedly", async () => {
    const failingService = new MemberProfileService({
      auth: new FakeAuthGateway(USER),
      profiles: {
        async findById() {
          throw new Error("internal postgres password expired");
        },
        async upsert() {
          throw new Error("internal constraint trace");
        },
      },
    });

    const getRes = await handleGetProfile(failingService);
    expect(getRes.status).toBe(500);
    expect(await getRes.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Failed to load profile" },
    });

    const sessionRes = await handleGetSession(failingService);
    expect(sessionRes.status).toBe(500);
    expect(await sessionRes.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Failed to inspect session" },
    });

    const putRes = await handlePutProfile(
      new Request("https://app.test/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Rafa",
          avatarColor: "#95D600",
          timezone: "UTC",
          signatureFlavorId: "ultra-zero",
        }),
      }),
      failingService,
    );
    expect(putRes.status).toBe(500);
    expect(await putRes.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Failed to update profile" },
    });
  });
});

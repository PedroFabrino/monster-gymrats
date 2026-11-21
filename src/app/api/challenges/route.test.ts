import { describe, expect, it } from "vitest";
import { ChallengeService } from "@/application/challenge-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "@/application/test-fakes";
import type { AuthUser } from "@/domain/auth";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";
import {
  ChallengeDetailSuccessSchema,
  ChallengeListSuccessSchema,
  ChallengeMutationSuccessSchema,
} from "@/infrastructure/challenge-api-schemas";
import { handleGetChallengeDetail } from "./[id]/handlers";
import { handleEnrollChallenge } from "./[id]/enroll/handlers";
import { handleCreateChallenge, handleListChallenges } from "./handlers";

const NOW = "2026-11-18T18:00:00.000Z";
const FRIEND: AuthUser = {
  id: "bbbbbbbb-1111-2222-3333-444455556666",
  email: "pedro@example.com",
  suggestedName: "Pedro",
  avatarUrl: null,
};

async function createRouteHarness() {
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  challenges.platformAdminIds.add(SAMPLE_AUTH_USER.id);

  await profiles.upsert({
    id: SAMPLE_AUTH_USER.id,
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  });
  await profiles.upsert({
    id: FRIEND.id,
    displayName: "Pedro",
    handle: "pedro",
    avatarColor: "#00D4FF",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-paradise",
  });

  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const makeFor = (user: AuthUser | null) => {
    const auth = new FakeAuthGateway(user);
    return {
      clubs: new ClubService({ auth, clubs, catalog, clock, ids }),
      challenges: new ChallengeService({ auth, challenges, clubs, catalog, clock, ids }),
      checkIns: new CheckInService({ auth, catalog, checkIns, clubs, challenges, clock, ids }),
    };
  };

  return {
    owner: makeFor(SAMPLE_AUTH_USER),
    friend: makeFor(FRIEND),
    anon: makeFor(null),
    challenges,
  };
}

describe("Challenges HTTP route handlers", () => {
  it("enforces 503, 401, 400, 404, 201/200, and sanitized 500 across Challenge endpoints", async () => {
    expect((await handleListChallenges(null)).status).toBe(503);
    expect(
      (await handleCreateChallenge(new Request("https://app.test", { method: "POST" }), null))
        .status,
    ).toBe(503);
    expect((await handleGetChallengeDetail("c1", null)).status).toBe(503);
    expect(
      (await handleEnrollChallenge(new Request("https://app.test", { method: "POST" }), "c1", null))
        .status,
    ).toBe(503);

    const { owner, friend, anon, challenges } = await createRouteHarness();
    expect((await handleListChallenges(anon.challenges)).status).toBe(401);
    expect(
      (
        await handleCreateChallenge(
          new Request("https://app.test", { method: "POST", body: "{}" }),
          anon.challenges,
        )
      ).status,
    ).toBe(401);
    expect((await handleGetChallengeDetail("c-missing", anon.challenges)).status).toBe(401);
    expect(
      (
        await handleEnrollChallenge(
          new Request("https://app.test", { method: "POST", body: "{}" }),
          "c-missing",
          anon.challenges,
        )
      ).status,
    ).toBe(401);

    const club = await owner.clubs.createClub({ name: "Night Shift", photoMandatory: false });
    const badJson = await handleCreateChallenge(
      new Request("https://app.test", { method: "POST", body: "{" }),
      owner.challenges,
    );
    expect(badJson.status).toBe(400);

    const createdRes = await handleCreateChallenge(
      new Request("https://app.test", {
        method: "POST",
        body: JSON.stringify({
          name: "Night Shift Sprint",
          scope: "club",
          clubId: club.id,
          scoring: "flavor_hunter",
          dailyPointCap: 1,
          startsAt: "2026-11-01T00:00:00.000Z",
          endsAt: "2026-11-30T23:59:59.000Z",
        }),
      }),
      owner.challenges,
    );
    expect(createdRes.status).toBe(201);
    const { challenge: clubChal } = ChallengeMutationSuccessSchema.parse(await createdRes.json());

    expect((await handleGetChallengeDetail(clubChal.id, friend.challenges)).status).toBe(401);
    expect((await handleGetChallengeDetail("no-such-challenge", owner.challenges)).status).toBe(
      404,
    );

    const communityRes = await handleCreateChallenge(
      new Request("https://app.test", {
        method: "POST",
        body: JSON.stringify({
          name: "Global Dex Cup",
          scope: "community",
          scoring: "flavor_dex",
          startsAt: "2026-11-01T00:00:00.000Z",
          endsAt: "2026-11-30T23:59:59.000Z",
        }),
      }),
      owner.challenges,
    );
    expect(communityRes.status).toBe(201);
    const { challenge: communityChal } = ChallengeMutationSuccessSchema.parse(
      await communityRes.json(),
    );

    const listRes = await handleListChallenges(friend.challenges);
    expect(listRes.status).toBe(200);
    expect(ChallengeListSuccessSchema.parse(await listRes.json()).challenges).toHaveLength(1);

    const enrollRes = await handleEnrollChallenge(
      new Request("https://app.test", {
        method: "POST",
        body: JSON.stringify({ clubId: club.id, enrolled: true }),
      }),
      communityChal.id,
      owner.challenges,
    );
    expect(enrollRes.status).toBe(200);
    expect(ChallengeDetailSuccessSchema.parse(await enrollRes.json()).enrolledClubIds).toEqual([
      club.id,
    ]);

    challenges.listVisibleForMember = async () => {
      throw new Error("internal_pg_token=secret");
    };
    const errRes = await handleListChallenges(owner.challenges);
    expect(errRes.status).toBe(500);
    expect(await errRes.text()).not.toContain("internal_pg_token=secret");
  });
});

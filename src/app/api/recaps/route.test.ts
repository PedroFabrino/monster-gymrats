import { describe, expect, it } from "vitest";
import { ChallengeService } from "@/application/challenge-service";
import { ClubService } from "@/application/club-service";
import { NotificationService } from "@/application/notification-service";
import { RecapService } from "@/application/recap-service";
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
import { FakeNotificationRepository, FakePushGateway } from "@/application/test-notification-fake";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";
import {
  ChallengeRecapSuccessSchema,
  WrappedRecapSuccessSchema,
} from "@/infrastructure/recap-api-schemas";
import { handleDispatchChallengeRecap, handleGetChallengeRecap } from "./challenges/[id]/handlers";
import { handleGetWrappedRecap } from "./wrapped/handlers";

const NOW = "2026-11-22T18:00:00.000Z";

async function createRecapHarness() {
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  const repo = new FakeNotificationRepository();
  const pushGateway = new FakePushGateway();
  await profiles.upsert({
    id: SAMPLE_AUTH_USER.id,
    displayName: "Rafa",
    handle: "rafa",
    avatarColor: "#95D600",
    avatarUrl: null,
    timezone: "UTC",
    signatureFlavorId: "ultra-zero",
  });
  const clock = new FixedClock(NOW);
  const ids = new SequentialIds();
  const auth = new FakeAuthGateway(SAMPLE_AUTH_USER);
  const notif = new NotificationService({ auth, notifications: repo, pushGateway, clock, ids });
  return {
    clubs: new ClubService({ auth, clubs, catalog, clock, ids }),
    challenges: new ChallengeService({
      auth,
      challenges,
      clubs,
      catalog,
      notifications: notif,
      clock,
      ids,
    }),
    recaps: new RecapService({
      auth,
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      notifications: notif,
      clock,
    }),
    anonRecaps: new RecapService({
      auth: new FakeAuthGateway(null),
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      clock,
    }),
  };
}

describe("Recap API route handlers", () => {
  it("returns Personal/Club Wrapped cards and Challenge Recap cards with completion push dispatch", async () => {
    const h = await createRecapHarness();
    const club = await h.clubs.createClub({ name: "Recap Runners" });
    const ch = await h.challenges.createChallenge({
      name: "Autumn Finish",
      scope: "club",
      clubId: club.id,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-21T00:00:00.000Z",
    });

    const wrappedRes = await handleGetWrappedRecap(
      new Request(`https://app.test/api/recaps/wrapped?scope=club&period=year&clubId=${club.id}`),
      h.recaps,
    );
    expect(wrappedRes.status).toBe(200);
    expect(WrappedRecapSuccessSchema.parse(await wrappedRes.json()).recap.subjectName).toBe(
      "Recap Runners",
    );

    const chRes = await handleGetChallengeRecap(ch.id, h.recaps);
    expect(chRes.status).toBe(200);
    expect(ChallengeRecapSuccessSchema.parse(await chRes.json()).recap.completed).toBe(true);

    const postRes = await handleDispatchChallengeRecap(ch.id, h.recaps);
    expect(postRes.status).toBe(200);
  });

  it("enforces 400 validation, 401 auth, 404 missing, and 503 unconfigured checks", async () => {
    const h = await createRecapHarness();
    expect(
      (await handleGetWrappedRecap(new Request("https://app.test/api/recaps/wrapped"), null))
        .status,
    ).toBe(503);
    expect(
      (
        await handleGetWrappedRecap(
          new Request("https://app.test/api/recaps/wrapped"),
          h.anonRecaps,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleGetWrappedRecap(
          new Request("https://app.test/api/recaps/wrapped?scope=club"),
          h.recaps,
        )
      ).status,
    ).toBe(400);
    expect((await handleGetChallengeRecap("missing-id", h.recaps)).status).toBe(404);
    expect((await handleGetChallengeRecap("any-id", h.anonRecaps)).status).toBe(401);
    expect((await handleDispatchChallengeRecap("any-id", h.anonRecaps)).status).toBe(401);

    const club = await h.clubs.createClub({ name: "Active Club" });
    const activeCh = await h.challenges.createChallenge({
      name: "Still Running",
      scope: "club",
      clubId: club.id,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-20T00:00:00.000Z",
      endsAt: "2026-11-30T00:00:00.000Z",
    });
    expect((await handleDispatchChallengeRecap(activeCh.id, h.recaps)).status).toBe(400);
  });
});

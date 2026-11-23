import { describe, expect, it } from "vitest";
import { ChallengeService } from "@/application/challenge-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { ClubTimelineService } from "@/application/club-timeline-service";
import { UnauthorizedError } from "@/application/errors";
import { NotificationService } from "@/application/notification-service";
import { RecapService } from "@/application/recap-service";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import { FakeClubTimelineRepository } from "@/application/test-club-timeline-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  SequentialIds,
} from "@/application/test-fakes";
import { FakeNotificationRepository, FakePushGateway } from "@/application/test-notification-fake";
import type { AuthUser } from "@/domain/auth";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";

const NOW = "2026-11-20T18:00:00.000Z";

function makeTriggerUser(idx: number, name: string): AuthUser {
  const hex = idx.toString(16).padStart(4, "0");
  return {
    id: `dddddddd-1111-2222-3333-${hex.repeat(3)}`,
    email: `trigger${idx}@test.dev`,
    suggestedName: name,
    avatarUrl: null,
  };
}

function makeTriggerCheckIn(input: {
  readonly flavorId: string;
  readonly seedByte: number;
  readonly pHash: string;
  readonly clubId: string;
}) {
  const bytes = Uint8Array.from([input.seedByte, 1, 2, 3, 4, 5, 6, 7]);
  return {
    brand: "monster" as const,
    flavorId: input.flavorId,
    volumeMl: 473 as const,
    rating: 5,
    priceCents: null,
    caption: "",
    photoDataUrl: `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`,
    photoPhash: input.pHash,
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    consumedAt: NOW,
    clubIds: [input.clubId],
    challengeIds: [],
  };
}

async function createTriggerWorld() {
  const profiles = new FakeMemberProfileRepository();
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  const timeline = new FakeClubTimelineRepository(clubs);
  const notifications = new FakeNotificationRepository();
  const pushGateway = new FakePushGateway();
  const clock = { nowIso: () => NOW };
  const ids = new SequentialIds();
  const rafa = makeTriggerUser(1, "Rafa");
  const bia = makeTriggerUser(2, "Bia");
  const lucas = makeTriggerUser(3, "Lucas");
  for (const u of [rafa, bia, lucas]) {
    await profiles.upsert({
      id: u.id,
      displayName: u.suggestedName ?? "User",
      handle: (u.suggestedName ?? "user").toLowerCase(),
      avatarColor: "#95D600",
      avatarUrl: null,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    });
  }
  const asUser = (user: AuthUser) => {
    const auth = new FakeAuthGateway(user);
    const notif = new NotificationService({ auth, notifications, pushGateway, clock, ids });
    return {
      notif,
      clubs: new ClubService({ auth, clubs, catalog, clock, ids }),
      checkIns: new CheckInService({
        auth,
        catalog,
        checkIns,
        clubs,
        challenges,
        profiles,
        notifications: notif,
        clock,
        ids,
      }),
      timeline: new ClubTimelineService({
        auth,
        clubs,
        catalog,
        timeline,
        notifications: notif,
        clock,
        ids,
      }),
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
    };
  };
  return { rafa, bia, lucas, challengesRepo: challenges, asUser };
}

describe("Notification triggers and boundary guards", () => {
  it("ignores reaction removal, self-engagement, plain chat, opted-out reaction/mention, and blocks non-participant recaps", async () => {
    const world = await createTriggerWorld();
    const { rafa, bia, lucas } = world;
    const outsider = makeTriggerUser(4, "Outsider");
    const club = await world.asUser(rafa).clubs.createClub({ name: "Quiet Club" });
    await world.asUser(bia).clubs.joinClubByCode({ code: club.inviteCode });
    await world.asUser(lucas).clubs.joinClubByCode({ code: club.inviteCode });

    const created = await world.asUser(rafa).checkIns.createCheckIn(
      makeTriggerCheckIn({
        flavorId: "ultra-zero",
        seedByte: 30,
        pHash: "1010101010101010",
        clubId: club.id,
      }),
    );

    await world.asUser(rafa).timeline.toggleReaction(club.id, created.checkIn.id, { kind: "bolt" });
    await world.asUser(rafa).timeline.addComment(club.id, created.checkIn.id, { body: "Self" });
    await world.asUser(bia).timeline.sendChatMessage(club.id, { body: "No mentions here" });
    expect((await world.asUser(rafa).notif.getInbox()).notifications).toEqual([]);

    await world.asUser(bia).timeline.toggleReaction(club.id, created.checkIn.id, { kind: "bolt" });
    await world.asUser(bia).timeline.toggleReaction(club.id, created.checkIn.id, { kind: "bolt" });
    expect(
      (await world.asUser(rafa).notif.getInbox()).notifications.filter(
        (n) => n.kind === "reaction",
      ),
    ).toHaveLength(1);

    await world.asUser(rafa).notif.updatePreferences({ reaction: false, mention: false });
    await world
      .asUser(lucas)
      .timeline.toggleReaction(club.id, created.checkIn.id, { kind: "bolt" });
    await world.asUser(bia).timeline.sendChatMessage(club.id, { body: "Hey @rafa" });
    const rafaInboxAfterOptOut = (await world.asUser(rafa).notif.getInbox()).notifications;
    expect(rafaInboxAfterOptOut.filter((n) => n.kind === "reaction")).toHaveLength(1);
    expect(rafaInboxAfterOptOut.filter((n) => n.kind === "mention")).toHaveLength(0);

    await world
      .asUser(bia)
      .timeline.openDispute(club.id, created.checkIn.id, { reason: "Store Shelf / Didn't Drink" });
    await world.asUser(lucas).timeline.voteDispute(club.id, created.checkIn.id);
    expect(
      (await world.asUser(rafa).notif.getInbox()).notifications.some(
        (n) => n.kind === "dispute" && n.title.includes("Voided"),
      ),
    ).toBe(true);

    const created2 = await world.asUser(bia).checkIns.createCheckIn(
      makeTriggerCheckIn({
        flavorId: "mango-loco",
        seedByte: 31,
        pHash: "0f0f0f0f0f0f0f0f",
        clubId: club.id,
      }),
    );
    await world.asUser(rafa).timeline.resolveDispute(club.id, created2.checkIn.id, {
      outcome: "voided",
      reason: "Reused Photo",
    });
    expect(
      (await world.asUser(bia).notif.getInbox()).notifications.some(
        (n) => n.kind === "dispute" && n.title.includes("Voided"),
      ),
    ).toBe(true);

    world.challengesRepo.platformAdminIds.add(rafa.id);
    const comm = await world.asUser(rafa).challenges.createChallenge({
      name: "Global Showdown",
      scope: "community",
      clubId: null,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-19T00:00:00.000Z",
    });
    await world.asUser(rafa).challenges.enrollInChallenge(comm.id, {
      clubId: club.id,
      enrolled: true,
    });
    expect(
      (await world.asUser(bia).notif.getInbox()).notifications.some(
        (n) => n.kind === "recap" && n.url === `/challenges?challenge=${comm.id}`,
      ),
    ).toBe(true);

    await expect(
      world.asUser(outsider).recaps.dispatchChallengeCompletionRecap(comm.id),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

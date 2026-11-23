import { describe, expect, it } from "vitest";
import { ChallengeService } from "@/application/challenge-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { ClubTimelineService } from "@/application/club-timeline-service";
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

function makeUser(idx: number, name: string): AuthUser {
  const hex = idx.toString(16).padStart(4, "0");
  return {
    id: `bbbbbbbb-1111-2222-3333-${hex.repeat(3)}`,
    email: `user${idx}@test.dev`,
    suggestedName: name,
    avatarUrl: null,
  };
}

function makePhotoDataUrl(seedByte: number): string {
  const bytes = Uint8Array.from([seedByte, 1, 2, 3, 4, 5, 6, 7]);
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
}

function makeCheckInInput(input: {
  readonly flavorId: string;
  readonly seedByte: number;
  readonly pHash: string;
  readonly clubIds: readonly string[];
}) {
  return {
    brand: "monster" as const,
    flavorId: input.flavorId,
    volumeMl: 473 as const,
    rating: 5,
    priceCents: null,
    caption: "",
    photoDataUrl: makePhotoDataUrl(input.seedByte),
    photoPhash: input.pHash,
    exifCapturedAt: null,
    visionDetectedCan: true,
    overrideUnverified: false,
    flavorRequest: null,
    consumedAt: NOW,
    clubIds: input.clubIds,
    challengeIds: [],
  };
}

async function createNotificationWorld() {
  const profiles = new FakeMemberProfileRepository();
  const catalog = new FakeCatalogRepository();
  await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
  const checkIns = new FakeCheckInRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const challenges = new FakeChallengeRepository({ clubs, checkIns });
  const timelineRepo = new FakeClubTimelineRepository(clubs);
  const notificationsRepo = new FakeNotificationRepository();
  const pushGateway = new FakePushGateway();
  let now = NOW;
  const clock = { nowIso: () => now };
  const ids = new SequentialIds();

  const rafa = makeUser(1, "Rafa");
  const bia = makeUser(2, "Bia");
  const lucas = makeUser(3, "Lucas");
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
    const notifService = new NotificationService({
      auth,
      notifications: notificationsRepo,
      pushGateway,
      clock,
      ids,
    });
    return {
      notif: notifService,
      clubs: new ClubService({ auth, clubs, catalog, clock, ids }),
      checkIns: new CheckInService({
        auth,
        catalog,
        checkIns,
        clubs,
        challenges,
        profiles,
        notifications: notifService,
        clock,
        ids,
      }),
      timeline: new ClubTimelineService({
        auth,
        clubs,
        catalog,
        timeline: timelineRepo,
        notifications: notifService,
        clock,
        ids,
      }),
      challenges: new ChallengeService({
        auth,
        challenges,
        clubs,
        catalog,
        notifications: notifService,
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
        notifications: notifService,
        clock,
      }),
    };
  };

  return {
    rafa,
    bia,
    lucas,
    asUser,
    challengesRepo: challenges,
    notificationsRepo,
    pushGateway,
    setNow: (nextIso: string) => {
      now = nextIso;
    },
  };
}

describe("NotificationService push management and event fan-out", () => {
  it("manages Web Push subscriptions, prunes 410 Gone, counts 5xx failures, and toggles preferences", async () => {
    const world = await createNotificationWorld();
    const { rafa, bia } = world;

    await world.asUser(bia).notif.subscribePush({
      endpoint: "https://push.test/bia-active",
      keys: { p256dh: "A".repeat(40), auth: "B".repeat(16) },
    });
    await world.asUser(bia).notif.subscribePush({
      endpoint: "https://push.test/bia-expired",
      keys: { p256dh: "C".repeat(40), auth: "D".repeat(16) },
    });
    await world.asUser(bia).notif.subscribePush({
      endpoint: "https://push.test/bia-flaky",
      keys: { p256dh: "E".repeat(40), auth: "F".repeat(16) },
    });
    world.pushGateway.goneEndpoints.add("https://push.test/bia-expired");
    world.pushGateway.failingEndpoints.add("https://push.test/bia-flaky");

    const club = await world.asUser(rafa).clubs.createClub({ name: "Night Pushers" });
    await world.asUser(bia).clubs.joinClubByCode({ code: club.inviteCode });

    await world.asUser(rafa).checkIns.createCheckIn(
      makeCheckInInput({
        flavorId: "ultra-zero",
        seedByte: 10,
        pHash: "0102030405060708",
        clubIds: [club.id],
      }),
    );

    expect(world.pushGateway.sent).toHaveLength(1);
    expect(world.pushGateway.sent[0]?.payload.kind).toBe("check_in");
    expect(world.pushGateway.sent[0]?.payload.url).toBe(`/clubs/${club.id}`);
    expect(
      (await world.notificationsRepo.listSubscriptions(bia.id)).map((s) => s.endpoint),
    ).toEqual(["https://push.test/bia-active", "https://push.test/bia-flaky"]);

    const directSummary = await world.asUser(rafa).notif.dispatchEvent({
      kind: "check_in",
      checkInId: "ci-direct",
      actorId: rafa.id,
      actorName: "Rafa",
      clubId: club.id,
      clubName: club.name,
      flavorName: "Ultra Zero",
      recipientIds: [bia.id],
    });
    expect(directSummary.pushedCount).toBe(1);
    expect(directSummary.failedCount).toBe(1);

    const updatedPrefs = await world.asUser(bia).notif.updatePreferences({ check_in: false });
    expect(updatedPrefs.check_in).toBe(false);

    await world.asUser(rafa).checkIns.createCheckIn(
      makeCheckInInput({
        flavorId: "mango-loco",
        seedByte: 11,
        pHash: "ffffffffffffffff",
        clubIds: [club.id],
      }),
    );

    expect(world.pushGateway.sent).toHaveLength(2);
    await world.asUser(bia).notif.unsubscribePush({ endpoint: "https://push.test/bia-active" });
    await world.asUser(bia).notif.unsubscribePush({ endpoint: "https://push.test/bia-flaky" });
    expect(await world.notificationsRepo.listSubscriptions(bia.id)).toEqual([]);
  });

  it("dispatches push payloads for all 5 trigger types and respects per-category preferences", async () => {
    const world = await createNotificationWorld();
    const { rafa, bia, lucas } = world;

    for (const user of [rafa, bia, lucas]) {
      await world.asUser(user).notif.subscribePush({
        endpoint: `https://push.test/${user.suggestedName?.toLowerCase()}`,
        keys: { p256dh: "E".repeat(40), auth: "F".repeat(16) },
      });
    }
    // Lucas disables Dispute and Recap alerts, Bia keeps all enabled
    await world.asUser(lucas).notif.updatePreferences({ dispute: false, recap: false });

    const club = await world.asUser(rafa).clubs.createClub({ name: "Push Club" });
    await world.asUser(bia).clubs.joinClubByCode({ code: club.inviteCode });
    await world.asUser(lucas).clubs.joinClubByCode({ code: club.inviteCode });

    // 1. Check-In shared to Club
    const created = await world.asUser(rafa).checkIns.createCheckIn(
      makeCheckInInput({
        flavorId: "ultra-zero",
        seedByte: 20,
        pHash: "1122334455667788",
        clubIds: [club.id],
      }),
    );

    // 2. Reaction + Comment added (to Rafa only)
    await world.asUser(bia).timeline.toggleReaction(club.id, created.checkIn.id, { kind: "bolt" });
    await world
      .asUser(bia)
      .timeline.addComment(club.id, created.checkIn.id, { body: "Nice cold can" });

    // 3. Chat @mention (to Lucas only, even if others don't match)
    await world
      .asUser(bia)
      .timeline.sendChatMessage(club.id, { body: "Hey @lucas drop your can pic" });

    // 4. Dispute opened & resolved (Lucas opted out of disputes, so only Rafa/Lucas/Bia minus actor filtered)
    await world
      .asUser(bia)
      .timeline.openDispute(club.id, created.checkIn.id, { reason: "Store Shelf / Didn't Drink" });
    await world
      .asUser(rafa)
      .timeline.resolveDispute(club.id, created.checkIn.id, { outcome: "cleared" });

    // 5. Challenge started & completed (idempotent dedupe check on second call)
    const ch = await world.asUser(rafa).challenges.createChallenge({
      name: "Weekend Dash",
      scope: "club",
      clubId: club.id,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-18T00:00:00.000Z",
      endsAt: "2026-11-22T00:00:00.000Z",
    });
    await world.asUser(bia).challenges.enrollInChallenge(ch.id, { enrolled: true });
    await world.asUser(lucas).challenges.enrollInChallenge(ch.id, { enrolled: true });
    world.setNow("2026-11-25T12:00:00.000Z");

    const first = await world.asUser(rafa).recaps.dispatchChallengeCompletionRecap(ch.id);
    const second = await world.asUser(rafa).recaps.dispatchChallengeCompletionRecap(ch.id);
    expect(first.delivery.insertedCount).toBe(2); // rafa + bia (lucas opted out)
    expect(second.delivery.insertedCount).toBe(0);

    const kindsByMember = new Map<string, string[]>();
    for (const entry of world.pushGateway.sent) {
      const list = kindsByMember.get(entry.subscription.memberId) ?? [];
      list.push(entry.payload.kind);
      kindsByMember.set(entry.subscription.memberId, list);
    }
    expect(kindsByMember.get(rafa.id)).toContain("reaction");
    expect(kindsByMember.get(rafa.id)).toContain("dispute");
    expect(kindsByMember.get(rafa.id)).toContain("recap");
    expect(kindsByMember.get(lucas.id)).toEqual(["check_in", "mention"]);

    const biaInbox = await world.asUser(bia).notif.getInbox();
    expect(biaInbox.unreadCount).toBeGreaterThan(0);
    await world.asUser(bia).notif.markRead({});
    expect((await world.asUser(bia).notif.getInbox()).unreadCount).toBe(0);
  });
});

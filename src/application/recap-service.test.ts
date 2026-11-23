import { describe, expect, it } from "vitest";
import { ChallengeService } from "@/application/challenge-service";
import { ClubService } from "@/application/club-service";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/application/errors";
import { RecapService } from "@/application/recap-service";
import { FakeChallengeRepository } from "@/application/test-challenge-fake";
import { FakeClubRepository } from "@/application/test-club-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  SequentialIds,
} from "@/application/test-fakes";
import { FakeNotificationRepository, FakePushGateway } from "@/application/test-notification-fake";
import { NotificationService } from "@/application/notification-service";
import type { AuthUser } from "@/domain/auth";
import { buildCanonicalCatalogSeed } from "@/domain/catalog-seed";
import type { StoredCheckIn } from "@/types/domain";

const NOW = "2026-11-20T18:00:00.000Z";

function makeUser(idx: number, name: string): AuthUser {
  const hex = idx.toString(16).padStart(4, "0");
  return {
    id: `cccccccc-1111-2222-3333-${hex.repeat(3)}`,
    email: `recap${idx}@test.dev`,
    suggestedName: name,
    avatarUrl: null,
  };
}

function storedCheckIn(input: {
  readonly id: string;
  readonly memberId: string;
  readonly flavorId: string;
  readonly consumedAt: string;
}): StoredCheckIn {
  return {
    id: input.id,
    memberId: input.memberId,
    brand: "monster",
    flavorId: input.flavorId,
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "",
    photoPath: null,
    photoSha256: `sha-${input.id}`,
    photoPhash: "0123456789abcdef",
    exifCapturedAt: null,
    consumedAt: input.consumedAt,
    postedAt: input.consumedAt,
    retroactive: false,
    unverified: false,
    offBrand: false,
    status: "verified",
  };
}

describe("RecapService", () => {
  it("computes Personal and Club Monthly/Yearly Wrapped cards and blocks non-members from Club Wrapped", async () => {
    const profiles = new FakeMemberProfileRepository();
    const catalog = new FakeCatalogRepository();
    await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
    const checkIns = new FakeCheckInRepository();
    const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
    const challenges = new FakeChallengeRepository({ clubs, checkIns });
    const clock = { nowIso: () => NOW };
    const ids = new SequentialIds();

    const rafa = makeUser(1, "Rafa");
    const outsider = makeUser(2, "Outsider");
    for (const u of [rafa, outsider]) {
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

    const rafaClubs = new ClubService({
      auth: new FakeAuthGateway(rafa),
      clubs,
      catalog,
      clock,
      ids,
    });
    const club = await rafaClubs.createClub({ name: "Recap Crew" });

    const ci1 = storedCheckIn({
      id: "rci-1",
      memberId: rafa.id,
      flavorId: "ultra-zero",
      consumedAt: "2026-11-19T10:00:00.000Z",
    });
    const ci2 = storedCheckIn({
      id: "rci-2",
      memberId: rafa.id,
      flavorId: "ultra-zero",
      consumedAt: "2026-11-20T10:00:00.000Z",
    });
    await checkIns.createCheckIn(ci1);
    await checkIns.createCheckIn(ci2);
    await clubs.createGroupShares([
      { checkInId: ci1.id, targetType: "club", targetId: club.id },
      { checkInId: ci2.id, targetType: "club", targetId: club.id },
    ]);

    const rafaRecaps = new RecapService({
      auth: new FakeAuthGateway(rafa),
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      clock,
    });
    const personal = await rafaRecaps.getWrappedRecap({ scope: "personal", period: "month" });
    expect(personal.totalCans).toBe(2);
    expect(personal.crownsCount).toBe(1);
    expect(personal.streakCurrent).toBe(2);

    const clubWrapped = await rafaRecaps.getWrappedRecap({
      scope: "club",
      period: "year",
      clubId: club.id,
    });
    expect(clubWrapped.subjectName).toBe("Recap Crew");
    expect(clubWrapped.totalCans).toBe(2);

    const outsiderRecaps = new RecapService({
      auth: new FakeAuthGateway(outsider),
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      clock,
    });
    await expect(
      outsiderRecaps.getWrappedRecap({ scope: "club", period: "month", clubId: club.id }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("computes Challenge Recap cards and guards completion push dispatch until ended", async () => {
    const profiles = new FakeMemberProfileRepository();
    const catalog = new FakeCatalogRepository();
    await catalog.upsertCanonicalSeed(buildCanonicalCatalogSeed());
    const checkIns = new FakeCheckInRepository();
    const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
    const challenges = new FakeChallengeRepository({ clubs, checkIns });
    const notificationsRepo = new FakeNotificationRepository();
    const pushGateway = new FakePushGateway();
    let currentNow = NOW;
    const clock = { nowIso: () => currentNow };
    const ids = new SequentialIds();

    const rafa = makeUser(1, "Rafa");
    const outsider = makeUser(2, "Outsider");
    for (const u of [rafa, outsider]) {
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

    const auth = new FakeAuthGateway(rafa);
    const notif = new NotificationService({
      auth,
      notifications: notificationsRepo,
      pushGateway,
      clock,
      ids,
    });
    const clubSvc = new ClubService({ auth, clubs, catalog, clock, ids });
    const club = await clubSvc.createClub({ name: "Sprint Club" });
    const challengeSvc = new ChallengeService({
      auth,
      challenges,
      clubs,
      catalog,
      notifications: notif,
      clock,
      ids,
    });
    const challenge = await challengeSvc.createChallenge({
      name: "Monthly Ultra Race",
      scope: "club",
      clubId: club.id,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-21T23:59:59.000Z",
    });
    const recaps = new RecapService({
      auth,
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      notifications: notif,
      clock,
    });

    const activeRecap = await recaps.getChallengeRecap(challenge.id);
    expect(activeRecap.completed).toBe(false);
    await expect(recaps.dispatchChallengeCompletionRecap(challenge.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(recaps.getChallengeRecap("missing-id")).rejects.toBeInstanceOf(NotFoundError);

    const outsiderRecaps = new RecapService({
      auth: new FakeAuthGateway(outsider),
      profiles,
      catalog,
      checkIns,
      clubs,
      challenges,
      clock,
    });
    await expect(outsiderRecaps.getChallengeRecap(challenge.id)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    currentNow = "2026-11-22T12:00:00.000Z";
    const doneRecap = await recaps.getChallengeRecap(challenge.id);
    expect(doneRecap.completed).toBe(true);
    const dispatched = await recaps.dispatchChallengeCompletionRecap(challenge.id);
    expect(dispatched.recap.completed).toBe(true);
    expect(dispatched.delivery.insertedCount).toBe(1);

    // Community Challenge recap aggregates enrolled Clubs
    challenges.platformAdminIds.add(rafa.id);
    const comm = await challengeSvc.createChallenge({
      name: "Community Classic",
      scope: "community",
      clubId: null,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-21T23:59:59.000Z",
    });
    await challengeSvc.enrollInChallenge(comm.id, { clubId: club.id, enrolled: true });
    const ciComm = storedCheckIn({
      id: "comm-ci-1",
      memberId: rafa.id,
      flavorId: "mango-loco",
      consumedAt: "2026-11-15T10:00:00.000Z",
    });
    await checkIns.createCheckIn(ciComm);
    await clubs.createGroupShares([
      { checkInId: ciComm.id, targetType: "club", targetId: club.id },
      { checkInId: ciComm.id, targetType: "challenge", targetId: comm.id },
    ]);

    const commRecap = await recaps.getChallengeRecap(comm.id);
    expect(commRecap.totalCans).toBe(1);
    expect(commRecap.topClubWinner?.clubId).toBe(club.id);
    expect(commRecap.winner?.memberId).toBe(rafa.id);
  });
});

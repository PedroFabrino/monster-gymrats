import { describe, expect, it } from "vitest";
import { CatalogService } from "./catalog-service";
import { CheckInService } from "./check-in-service";
import { ClubService } from "./club-service";
import { ClubTimelineService } from "./club-timeline-service";
import { NotFoundError, UnauthorizedError, ValidationError } from "./errors";
import { FakeClubRepository } from "./test-club-fake";
import { FakeClubTimelineRepository } from "./test-club-timeline-fake";
import {
  FakeAuthGateway,
  FakeCatalogRepository,
  FakeCheckInRepository,
  FakeMemberProfileRepository,
  FakePhotoStorageGateway,
  FakeVisionGateway,
  FixedClock,
  SAMPLE_AUTH_USER,
  SequentialIds,
} from "./test-fakes";

const T1 = "2026-11-18T20:00:00.000Z";
const FRIEND = {
  id: "bbbbbbbb-1111-2222-3333-444455556666",
  email: "pedro@example.com",
  suggestedName: "Pedro",
  avatarUrl: null,
} as const;
const OUTSIDER = {
  id: "cccccccc-1111-2222-3333-444455556666",
  email: "outsider@example.com",
  suggestedName: "Outsider",
  avatarUrl: null,
} as const;

async function makeTimelineHarness() {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const timelineRepo = new FakeClubTimelineRepository(clubs);
  const photoStorage = new FakePhotoStorageGateway();
  let now = T1;
  const clock = { nowIso: () => now };
  const ids = new SequentialIds();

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
    signatureFlavorId: "mango-loco",
  });

  const makeActor = (user: typeof SAMPLE_AUTH_USER | typeof FRIEND | typeof OUTSIDER | null) => {
    const auth = new FakeAuthGateway(user);
    return {
      catalogService: new CatalogService({
        auth,
        catalog,
        checkIns,
        vision: new FakeVisionGateway({
          isBeverageCan: true,
          isMonsterCan: true,
          detectedBrandSlug: "monster",
          flavorGuess: "Ultra Zero",
          topMatches: [],
          reason: "seed",
        }),
        clock: new FixedClock(T1),
        ids,
      }),
      clubService: new ClubService({ auth, clubs, catalog, clock, ids }),
      checkInService: new CheckInService({
        auth,
        catalog,
        checkIns,
        clubs,
        photoStorage,
        clock,
        ids,
      }),
      timelineService: new ClubTimelineService({
        auth,
        clubs,
        catalog,
        timeline: timelineRepo,
        photoStorage,
        clock,
        ids,
      }),
    };
  };

  const owner = makeActor(SAMPLE_AUTH_USER);
  await owner.catalogService.seedCanonicalCatalog();
  return {
    owner,
    friend: makeActor(FRIEND),
    outsider: makeActor(OUTSIDER),
    anon: makeActor(null),
    setNow: (iso: string) => {
      now = iso;
    },
  };
}

describe("ClubTimelineService", () => {
  it("interleaves Check-Ins, chat messages, signed photo URLs, reactions, and comments chronologically", async () => {
    const { owner, friend, setNow } = await makeTimelineHarness();
    const club = await owner.clubService.createClub({ name: "Night Shift" });
    await friend.clubService.joinClubByCode({ code: club.inviteCode });

    const ci = await owner.checkInService.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "Midnight zero",
      consumedAt: "2026-11-18T19:50:00.000Z",
      photoDataUrl: "data:image/jpeg;base64,AQIDBAU=",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [club.id],
    });

    setNow("2026-11-18T20:05:00.000Z");
    const msg = await friend.timelineService.sendChatMessage(club.id, { body: "LFG Night Shift" });
    expect(msg.body).toBe("LFG Night Shift");

    const addReact = await friend.timelineService.toggleReaction(club.id, ci.checkIn.id, {
      kind: "bolt",
    });
    expect(addReact).toEqual({
      added: true,
      reactions: { bolt: [FRIEND.id], heart: [], siren: [] },
    });

    setNow("2026-11-18T20:06:00.000Z");
    const comment = await friend.timelineService.addComment(club.id, ci.checkIn.id, {
      body: "Frosty can",
    });
    expect(comment).toMatchObject({ memberId: FRIEND.id, body: "Frosty can" });

    const stream = await owner.timelineService.getClubTimeline(club.id);
    expect(stream.items.map((i) => i.kind)).toEqual(["check_in", "system", "chat"]);
    const first = stream.items[0];
    expect(first?.kind).toBe("check_in");
    if (first?.kind === "check_in") {
      expect(first.checkIn.photoUrl).toBe(
        `https://signed.local/${SAMPLE_AUTH_USER.id}/${ci.checkIn.id}.jpg`,
      );
      expect(first.checkIn.reactions.bolt).toEqual([FRIEND.id]);
      expect(first.checkIn.comments).toEqual([comment]);
    }

    const removedReact = await friend.timelineService.toggleReaction(club.id, ci.checkIn.id, {
      kind: "bolt",
    });
    expect(removedReact).toEqual({ added: false, reactions: { bolt: [], heart: [], siren: [] } });
  });

  it("denies non-members and unshared Check-Ins across reads, chat, reactions, and comments", async () => {
    const { owner, friend, outsider, anon } = await makeTimelineHarness();
    const club = await owner.clubService.createClub({ name: "Private Club" });
    const otherClub = await owner.clubService.createClub({ name: "Other Club" });
    const ci = await owner.checkInService.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "Private",
      consumedAt: T1,
      photoDataUrl: "data:image/jpeg;base64,AQIDBAU=",
      photoPhash: "1111111111111111",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [otherClub.id],
    });

    await expect(anon.timelineService.getClubTimeline(club.id)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(outsider.timelineService.getClubTimeline(club.id)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(
      outsider.timelineService.sendChatMessage(club.id, { body: "Spy" }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      outsider.timelineService.toggleReaction(club.id, ci.checkIn.id, { kind: "siren" }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      outsider.timelineService.addComment(club.id, ci.checkIn.id, { body: "Blocked" }),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    await friend.clubService.joinClubByCode({ code: club.inviteCode });
    await expect(
      friend.timelineService.toggleReaction(club.id, ci.checkIn.id, { kind: "bolt" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      friend.timelineService.addComment(club.id, ci.checkIn.id, { body: "Wrong club" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      friend.timelineService.sendChatMessage(club.id, { body: "   " }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

import { describe, expect, it } from "vitest";
import { CatalogService } from "@/application/catalog-service";
import { CheckInService } from "@/application/check-in-service";
import { ClubService } from "@/application/club-service";
import { ClubTimelineService } from "@/application/club-timeline-service";
import { FakeClubRepository } from "@/application/test-club-fake";
import { FakeClubTimelineRepository } from "@/application/test-club-timeline-fake";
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
} from "@/application/test-fakes";
import {
  AddCommentSuccessSchema,
  ClubChatMessageSuccessSchema,
  ClubTimelineSuccessSchema,
  ToggleReactionSuccessSchema,
} from "@/infrastructure/club-timeline-api-schemas";
import { handleAddComment } from "../check-ins/[checkInId]/comments/handlers";
import { handleToggleReaction } from "../check-ins/[checkInId]/reactions/handlers";
import { handleGetClubTimeline, handleSendClubChat } from "./handlers";

const NOW = "2026-11-18T21:00:00.000Z";
const OUTSIDER = {
  id: "cccccccc-1111-2222-3333-444455556666",
  email: "outsider@example.com",
  suggestedName: "Outsider",
  avatarUrl: null,
} as const;

async function makeRouteHarness() {
  const catalog = new FakeCatalogRepository();
  const checkIns = new FakeCheckInRepository();
  const profiles = new FakeMemberProfileRepository();
  const clubs = new FakeClubRepository({ checkIns, profiles, catalog });
  const timelineRepo = new FakeClubTimelineRepository(clubs);
  const photoStorage = new FakePhotoStorageGateway();
  const clock = new FixedClock(NOW);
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

  const makeActor = (user: typeof SAMPLE_AUTH_USER | typeof OUTSIDER | null) => {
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
        clock,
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
  return { owner, outsider: makeActor(OUTSIDER), anon: makeActor(null), timelineRepo };
}

describe("Club Timeline HTTP route handlers", () => {
  it("handles timeline fetch, chat, reactions, comments, and enforces 503/401/400/404/500", async () => {
    expect((await handleGetClubTimeline("c1", null)).status).toBe(503);
    expect(
      (await handleSendClubChat(new Request("https://app.test", { method: "POST" }), "c1", null))
        .status,
    ).toBe(503);
    expect(
      (
        await handleToggleReaction(
          new Request("https://app.test", { method: "POST" }),
          { clubId: "c1", checkInId: "ci-1" },
          null,
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await handleAddComment(
          new Request("https://app.test", { method: "POST" }),
          { clubId: "c1", checkInId: "ci-1" },
          null,
        )
      ).status,
    ).toBe(503);

    const { owner, outsider, anon, timelineRepo } = await makeRouteHarness();
    const club = await owner.clubService.createClub({ name: "Night Shift" });
    const ci = await owner.checkInService.createCheckIn({
      flavorId: "ultra-zero",
      brand: "monster",
      volumeMl: 473,
      rating: 5,
      priceCents: null,
      caption: "Shift fuel",
      consumedAt: NOW,
      photoDataUrl: "data:image/jpeg;base64,AQIDBAU=",
      photoPhash: "0123456789abcdef",
      exifCapturedAt: null,
      visionDetectedCan: true,
      overrideUnverified: false,
      flavorRequest: null,
      clubIds: [club.id],
    });

    expect((await handleGetClubTimeline(club.id, anon.timelineService)).status).toBe(401);
    expect((await handleGetClubTimeline(club.id, outsider.timelineService)).status).toBe(401);
    expect(
      (
        await handleSendClubChat(
          new Request("https://app.test", {
            method: "POST",
            body: JSON.stringify({ body: "Spy" }),
          }),
          club.id,
          outsider.timelineService,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleAddComment(
          new Request("https://app.test", {
            method: "POST",
            body: JSON.stringify({ body: "Spy" }),
          }),
          { clubId: club.id, checkInId: ci.checkIn.id },
          outsider.timelineService,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await handleToggleReaction(
          new Request("https://app.test", {
            method: "POST",
            body: JSON.stringify({ kind: "bolt" }),
          }),
          { clubId: club.id, checkInId: ci.checkIn.id },
          outsider.timelineService,
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await handleSendClubChat(
          new Request("https://app.test", { method: "POST", body: "{" }),
          club.id,
          owner.timelineService,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleToggleReaction(
          new Request("https://app.test", {
            method: "POST",
            body: JSON.stringify({ kind: "bad" }),
          }),
          { clubId: club.id, checkInId: ci.checkIn.id },
          owner.timelineService,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleAddComment(
          new Request("https://app.test", { method: "POST", body: JSON.stringify({ body: "x" }) }),
          { clubId: club.id, checkInId: "missing-ci" },
          owner.timelineService,
        )
      ).status,
    ).toBe(404);

    const chatRes = await handleSendClubChat(
      new Request("https://app.test", { method: "POST", body: JSON.stringify({ body: "First!" }) }),
      club.id,
      owner.timelineService,
    );
    expect(chatRes.status).toBe(201);
    expect(ClubChatMessageSuccessSchema.parse(await chatRes.json()).message.body).toBe("First!");

    const reactRes = await handleToggleReaction(
      new Request("https://app.test", { method: "POST", body: JSON.stringify({ kind: "bolt" }) }),
      { clubId: club.id, checkInId: ci.checkIn.id },
      owner.timelineService,
    );
    expect(reactRes.status).toBe(200);
    expect(ToggleReactionSuccessSchema.parse(await reactRes.json())).toEqual({
      added: true,
      reactions: { bolt: [SAMPLE_AUTH_USER.id], heart: [], siren: [] },
    });

    const commentRes = await handleAddComment(
      new Request("https://app.test", { method: "POST", body: JSON.stringify({ body: "Ice!" }) }),
      { clubId: club.id, checkInId: ci.checkIn.id },
      owner.timelineService,
    );
    expect(commentRes.status).toBe(201);
    expect(AddCommentSuccessSchema.parse(await commentRes.json()).comment.body).toBe("Ice!");

    const timelineRes = await handleGetClubTimeline(club.id, owner.timelineService);
    expect(timelineRes.status).toBe(200);
    const parsedTimeline = ClubTimelineSuccessSchema.parse(await timelineRes.json());
    expect(parsedTimeline.items.map((i) => i.kind)).toEqual(["check_in", "system", "chat"]);

    timelineRepo.listMessages = async () => {
      throw new Error("internal_secret=xyz");
    };
    const errRes = await handleGetClubTimeline(club.id, owner.timelineService);
    expect(errRes.status).toBe(500);
    expect(await errRes.text()).not.toContain("internal_secret=xyz");
  });
});

import { describe, expect, it } from "vitest";
import { createInitialState } from "@/state/app-state";
import type { CheckIn, Club, Dispute } from "@/types/domain";
import { resolveDisputeCardMeta } from "./DisputeCard";
import { buildLiveDisputeModel, buildPreviewDisputeModel } from "./DisputeSheet";
import { canDisputeCheckIn } from "./ReactionBar";

const NOW = "2026-11-18T18:00:00.000Z";
const OPEN_DISPUTE: Dispute = {
  id: "d-1",
  raisedBy: "u-bia",
  reason: "Store Shelf / Didn't Drink",
  voterIds: ["u-bia"],
  votesNeeded: 2,
  expiresAt: "2026-11-20T18:00:00.000Z",
  status: "open",
};

const CLUB: Club = {
  id: "club-1",
  name: "Test Crew",
  inviteCode: "TEST01",
  memberIds: ["u-admin", "u-poster", "u-bia"],
  adminIds: ["u-admin"],
  tagline: "Crew",
};

const SAMPLE_CHECK_IN: CheckIn = {
  id: "ci-1",
  memberId: "u-poster",
  brand: "monster",
  flavorId: "ultra-zero",
  requestedFlavorName: null,
  volumeMl: 473,
  rating: 5,
  priceCents: null,
  caption: "Ice",
  consumedAt: NOW,
  postedAt: NOW,
  retroactive: false,
  unverified: false,
  status: "verified",
  scene: "gym",
  reactions: { bolt: [], heart: [], siren: [] },
  comments: [],
  dispute: OPEN_DISPUTE,
};

describe("canDisputeCheckIn", () => {
  it("enforces member, signed-in live club, status, cleared, and 48h expiry rules", () => {
    expect(
      canDisputeCheckIn(
        { memberId: "u-poster", status: "verified", dispute: null },
        { activeId: "", configured: true, clubId: "club-1", nowIso: NOW },
      ),
    ).toBe(false);
    expect(
      canDisputeCheckIn(
        { memberId: "u-poster", status: "verified", dispute: OPEN_DISPUTE },
        { activeId: "u-voter", configured: true, clubId: "club-1", nowIso: NOW },
      ),
    ).toBe(false);
    expect(
      canDisputeCheckIn(
        { memberId: "u-poster", status: "verified", dispute: OPEN_DISPUTE },
        {
          activeId: "u-voter",
          configured: true,
          clubId: "club-1",
          nowIso: "2026-11-20T18:00:01.000Z",
        },
      ),
    ).toBe(true);
    expect(
      canDisputeCheckIn(
        {
          memberId: "u-poster",
          status: "verified",
          dispute: { ...OPEN_DISPUTE, status: "cleared" },
        },
        { activeId: "u-voter", configured: true, clubId: "club-1", nowIso: NOW },
      ),
    ).toBe(false);
  });
});

describe("resolveDisputeCardMeta", () => {
  it("marks expired Disputes accurately while preserving admin override controls", () => {
    const expiredMeta = resolveDisputeCardMeta({
      checkIn: { memberId: "u-poster" },
      dispute: OPEN_DISPUTE,
      club: CLUB,
      activeId: "u-admin",
      raiserName: "Bia",
      nowIso: "2026-11-20T18:00:01.000Z",
    });
    expect(expiredMeta).toMatchObject({ expired: true, hoursLeft: 0, isAdmin: true, voted: false });
  });
});

describe("DisputeSheet models", () => {
  it("surfaces live timeline errors explicitly instead of returning an invisible sheet", () => {
    const errModel = buildLiveDisputeModel({
      checkInId: "ci-1",
      clubId: "club-1",
      activeId: "u-admin",
      clubs: [CLUB],
      timeline: {
        mode: "error",
        error: "Unable to load timeline",
        items: [],
        members: [],
        nowIso: NOW,
        meId: "u-admin",
      },
    });
    expect(errModel).toMatchObject({ loading: false, error: "Unable to load timeline" });

    const readyModel = buildLiveDisputeModel({
      checkInId: "ci-1",
      clubId: "club-1",
      activeId: "u-admin",
      clubs: [CLUB],
      timeline: {
        mode: "ready",
        error: null,
        items: [
          { kind: "check_in", id: "ci-1", postedAt: NOW, checkIn: SAMPLE_CHECK_IN, photoUrl: null },
        ],
        members: [
          {
            id: "u-poster",
            displayName: "Pedro",
            handle: "pedro",
            avatarColor: "#fff",
            avatarUrl: null,
            timezone: "UTC",
            signatureFlavorId: "ultra-zero",
          },
        ],
        nowIso: NOW,
        meId: "u-admin",
      },
    });
    expect(readyModel).toMatchObject({
      loading: false,
      error: null,
      votesNeeded: 2,
      isAdmin: true,
      author: { displayName: "Pedro" },
    });

    const preview = buildPreviewDisputeModel({
      state: createInitialState(),
      checkInId: "f-thiago-shelf",
      clubId: "night-shift",
      activeId: "u-rafa",
    });
    expect(preview.votesNeeded).toBeGreaterThanOrEqual(2);
    expect(preview.checkIn?.id).toBe("f-thiago-shelf");
  });
});

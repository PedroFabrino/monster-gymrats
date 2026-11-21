import { describe, expect, it } from "vitest";
import { FLAVORS } from "@/data/flavors";
import { DEMO_NOW } from "@/data/mock-data";
import { SAMPLE_PRESETS } from "@/data/presets";
import { addHours } from "@/domain/time";
import {
  applyServerCheckInToPayload,
  buildCheckInPayload,
  buildCreateCheckInApiInput,
  inferRetroHours,
} from "./check-in-payload";
import { initialDraft, type CheckInDraft } from "./draft";

const PRESET = SAMPLE_PRESETS[0];

function makeUploadedDraft(overrides: Partial<CheckInDraft> = {}): CheckInDraft {
  if (PRESET === undefined) throw new Error("Missing sample preset");
  const base = initialDraft({
    preset: PRESET,
    result: {
      kind: "match",
      flavorId: "ultra-zero",
      confidence: 0.96,
      runnersUp: [],
    },
    catalog: FLAVORS,
    unverified: false,
    uploadedPhoto: {
      dataUrl: "data:image/jpeg;base64,AQIDBA==",
      sha256: "a".repeat(64),
      pHash: "0123456789abcdef",
      exifCapturedAt: null,
    },
  });
  return { ...base, ...overrides };
}

describe("check-in payload helpers", () => {
  it("anchors real-wall-time EXIF offsets cleanly onto DEMO_NOW state window and tags <1h EXIF", () => {
    const realNow = "2026-11-19T12:00:00.000Z";
    const draft20m = makeUploadedDraft({
      uploadedPhoto: {
        dataUrl: "data:image/jpeg;base64,AQIDBA==",
        sha256: "a".repeat(64),
        pHash: "0123456789abcdef",
        exifCapturedAt: addHours(realNow, -20 / 60),
      },
    });
    const payload = buildCheckInPayload({
      draft: draft20m,
      options: [],
      seq: 1,
      nowIso: DEMO_NOW,
      realNowIso: realNow,
    });
    expect(payload.checkIn.retroactive).toBe(true);
    expect(payload.checkIn.consumedAt).toBe(addHours(DEMO_NOW, -20 / 60));

    const apiInput = buildCreateCheckInApiInput(draft20m, realNow, [
      {
        key: "club:c1",
        targetType: "club",
        targetId: "c1",
        label: "Club 1",
        selected: true,
        blockedReason: null,
      },
      {
        key: "club:c2",
        targetType: "club",
        targetId: "c2",
        label: "Club 2",
        selected: false,
        blockedReason: null,
      },
      {
        key: "challenge:ch1",
        targetType: "challenge",
        targetId: "ch1",
        label: "Dex Sprint",
        selected: true,
        blockedReason: null,
      },
    ]);
    expect(apiInput?.consumedAt).toBe(realNow);
    expect(apiInput?.visionDetectedCan).toBe(true);
    expect(apiInput?.clubIds).toEqual(["c1"]);
    expect(apiInput?.challengeIds).toEqual(["ch1"]);
  });

  it("syncs server Check-In ID and pending_flavor display state cleanly", () => {
    const realNow = "2026-11-19T12:00:00.000Z";
    const draftReq = makeUploadedDraft({
      flavorId: null,
      request: { name: "Ultra Fantasy", series: "Ultra" },
    });
    const initial = buildCheckInPayload({
      draft: draftReq,
      options: [
        {
          key: "club:c1",
          targetType: "club",
          targetId: "c1",
          label: "Club",
          selected: true,
          blockedReason: null,
        },
      ],
      seq: 7,
      nowIso: DEMO_NOW,
      realNowIso: realNow,
    });
    const synced = applyServerCheckInToPayload(
      initial,
      {
        id: "uuid-server-1",
        memberId: "u-1",
        brand: "monster",
        flavorId: "prov-ultra-fantasy-1",
        requestedFlavorName: "Ultra Fantasy",
        volumeMl: 473,
        rating: 4,
        priceCents: null,
        caption: "",
        photoPath: "u-1/uuid-server-1.jpg",
        photoSha256: "a".repeat(64),
        photoPhash: "0123456789abcdef",
        exifCapturedAt: null,
        consumedAt: realNow,
        postedAt: realNow,
        retroactive: true,
        unverified: false,
        offBrand: false,
        status: "pending_flavor",
      },
      [{ checkInId: "uuid-server-1", targetType: "club", targetId: "c1" }],
    );

    expect(synced.checkIn.id).toBe("uuid-server-1");
    expect(synced.checkIn.flavorId).toBeNull();
    expect(synced.checkIn.status).toBe("pending_flavor");
    expect(synced.shares[0]?.checkInId).toBe("uuid-server-1");
    expect(synced.fingerprint?.checkInId).toBe("uuid-server-1");
    expect(inferRetroHours(addHours(realNow, -2.5), realNow)).toBe(3);
  });
});

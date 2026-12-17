import { describe, expect, it } from "vitest";
import type { TimelineCheckInView } from "@/domain/timeline";
import { SERVICE_NOT_CONFIGURED_MESSAGE } from "@/domain/preview-fallback";
import { resolveLiveOutcomeState, toDisplayCheckIn } from "./useClubTimeline";

const SAMPLE_VIEW: TimelineCheckInView = {
  id: "ci-1",
  memberId: "u-1",
  brand: "monster",
  flavorId: "ultra-zero",
  requestedFlavorName: null,
  volumeMl: 473,
  rating: null,
  priceCents: null,
  caption: "Ice cold",
  photoPath: "u-1/ci-1.jpg",
  photoSha256: "a".repeat(64),
  photoPhash: "0".repeat(16),
  exifCapturedAt: "2026-11-18T19:50:00.000Z",
  consumedAt: "2026-11-18T20:00:00.000Z",
  postedAt: "2026-11-18T20:05:00.000Z",
  retroactive: true,
  unverified: false,
  offBrand: false,
  status: "verified",
  photoUrl: "https://cdn.example.com/signed.jpg",
  reactions: { bolt: ["u-1"], heart: [], siren: [] },
  comments: [],
  dispute: null,
};

describe("useClubTimeline pure state helpers", () => {
  it("converts TimelineCheckInView into CheckIn display shape safely", () => {
    expect(toDisplayCheckIn(SAMPLE_VIEW)).toMatchObject({
      id: "ci-1",
      rating: 5,
      exifCapturedAt: "2026-11-18T19:50:00.000Z",
      reactions: { bolt: ["u-1"], heart: [], siren: [] },
    });
  });

  it("fails closed with the not-configured message when the gate is unavailable", () => {
    const state = resolveLiveOutcomeState({
      gate: "unavailable",
      authError: null,
      baseKey: "k",
      settled: null,
      liveNowIso: "2026-01-01T00:00:00.000Z",
      meId: "m",
    });
    expect(state.mode).toBe("error");
    expect(state.error).toBe(SERVICE_NOT_CONFIGURED_MESSAGE);
    expect(state.items).toEqual([]);
  });

  it("maps live loading, unauthenticated, error, and ready states without mixing preview state", () => {
    expect(
      resolveLiveOutcomeState({
        gate: "unauthenticated",
        authError: null,
        baseKey: "timeline:u-1:c1",
        settled: null,
        liveNowIso: "2026-11-18T20:10:00.000Z",
        meId: "",
      }),
    ).toMatchObject({ mode: "error", items: [] });

    expect(
      resolveLiveOutcomeState({
        gate: "fetch",
        authError: null,
        baseKey: "timeline:u-1:c1",
        settled: null,
        liveNowIso: "2026-11-18T20:10:00.000Z",
        meId: "u-1",
      }),
    ).toMatchObject({ mode: "loading" });

    expect(
      resolveLiveOutcomeState({
        gate: "fetch",
        authError: null,
        baseKey: "timeline:u-1:c1",
        settled: {
          key: "timeline:u-1:c1",
          outcome: {
            ok: true,
            timeline: {
              clubId: "c1",
              members: [],
              items: [
                {
                  kind: "check_in",
                  id: "ci-1",
                  postedAt: SAMPLE_VIEW.postedAt,
                  checkIn: SAMPLE_VIEW,
                },
              ],
            },
          },
        },
        liveNowIso: "2026-11-18T20:10:00.000Z",
        meId: "u-1",
      }),
    ).toMatchObject({
      mode: "ready",
      items: [{ kind: "check_in", photoUrl: "https://cdn.example.com/signed.jpg" }],
    });
  });
});

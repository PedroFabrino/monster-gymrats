import { describe, expect, it } from "vitest";
import { ME_ID } from "@/data/mock-data";
import { RIVAL_CLUBS, RIVAL_PLAYERS } from "@/data/social-seed";
import type { Challenge, CheckIn, Member } from "@/types/domain";
import { createInitialState } from "./app-state";
import { previewChallengeDetail } from "./useChallenges";

function buildCheckIn(input: {
  readonly id: string;
  readonly memberId: string;
  readonly flavorId: string;
  readonly consumedAt: string;
}): CheckIn {
  return {
    id: input.id,
    memberId: input.memberId,
    brand: "monster",
    flavorId: input.flavorId,
    requestedFlavorName: null,
    volumeMl: 473,
    rating: 5,
    priceCents: null,
    caption: "Session can",
    consumedAt: input.consumedAt,
    postedAt: input.consumedAt,
    retroactive: false,
    unverified: false,
    status: "verified",
    scene: "gym",
    reactions: { bolt: [], heart: [], siren: [] },
    comments: [],
    dispute: null,
  };
}

function withViewerTimezone(members: readonly Member[], timezone: string): readonly Member[] {
  return members.map((m) => (m.id === ME_ID ? { ...m, timezone } : m));
}

describe("previewChallengeDetail", () => {
  it("computes standings and Daily Point Cap notice in each Member timezone for Club Challenges", () => {
    const base = createInitialState();
    const clubChallenge: Challenge = {
      id: "ch-tz-club",
      name: "Timezone Cap Sprint",
      scope: "club",
      clubId: "club-tz",
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-10T00:00:00.000Z",
      endsAt: "2026-11-30T00:00:00.000Z",
      playerCount: 1,
      joined: true,
    };
    const state = {
      ...base,
      nowIso: "2026-11-18T18:00:00.000Z",
      members: withViewerTimezone(base.members, "America/Sao_Paulo"),
      clubs: [
        {
          id: "club-tz",
          name: "Sao Paulo Crew",
          inviteCode: "SPCREW",
          memberIds: [ME_ID],
          adminIds: [ME_ID],
          tagline: "UTC-3 club",
        },
      ],
      challenges: [clubChallenge],
      checkIns: [
        buildCheckIn({
          id: "ci-prev-local",
          memberId: ME_ID,
          flavorId: "ultra-zero",
          consumedAt: "2026-11-18T02:00:00.000Z",
        }),
        buildCheckIn({
          id: "ci-today-1",
          memberId: ME_ID,
          flavorId: "mango-loco",
          consumedAt: "2026-11-18T12:00:00.000Z",
        }),
        buildCheckIn({
          id: "ci-today-2",
          memberId: ME_ID,
          flavorId: "pipeline-punch",
          consumedAt: "2026-11-18T17:00:00.000Z",
        }),
      ],
      shares: [
        {
          checkInId: "ci-prev-local",
          targetType: "challenge" as const,
          targetId: clubChallenge.id,
        },
        { checkInId: "ci-today-1", targetType: "challenge" as const, targetId: clubChallenge.id },
        { checkInId: "ci-today-2", targetType: "challenge" as const, targetId: clubChallenge.id },
      ],
    };

    const detail = previewChallengeDetail(state, clubChallenge);
    const viewer = detail.individualStandings.find((row) => row.memberId === ME_ID);
    expect(viewer).toMatchObject({
      cans: 3,
      points: 2,
      cappedOut: 1,
      rank: 1,
    });
    expect(viewer?.isPreviewRival).toBeUndefined();
    expect(detail.viewerCapNotice).toEqual({
      cansToday: 2,
      pointsToday: 1,
    });
  });

  it("keeps Member timezone Club totals/averages intact when merging preview Community rivals", () => {
    const base = createInitialState();
    const communityChallenge: Challenge = {
      id: "ch-tz-community",
      name: "Global Club Smackdown",
      scope: "community",
      clubId: null,
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-10T00:00:00.000Z",
      endsAt: "2026-11-30T00:00:00.000Z",
      playerCount: 1,
      joined: true,
    };
    const peer: Member = {
      id: "u-peer-utc",
      displayName: "Peer UTC",
      handle: "peerutc",
      avatarColor: "#22C55E",
      avatarUrl: null,
      timezone: "UTC",
      signatureFlavorId: "ultra-zero",
    };
    const state = {
      ...base,
      nowIso: "2026-11-18T18:00:00.000Z",
      members: [...withViewerTimezone(base.members, "America/Sao_Paulo"), peer],
      clubs: [
        {
          id: "club-local",
          name: "Local Squad",
          inviteCode: "LOC001",
          memberIds: [ME_ID, peer.id],
          adminIds: [ME_ID],
          tagline: "Two members",
        },
      ],
      challenges: [communityChallenge],
      checkIns: [
        buildCheckIn({
          id: "ci-sp-1",
          memberId: ME_ID,
          flavorId: "ultra-zero",
          consumedAt: "2026-11-18T02:00:00.000Z",
        }),
        buildCheckIn({
          id: "ci-sp-2",
          memberId: ME_ID,
          flavorId: "mango-loco",
          consumedAt: "2026-11-18T12:00:00.000Z",
        }),
      ],
      shares: [
        { checkInId: "ci-sp-1", targetType: "challenge" as const, targetId: communityChallenge.id },
        { checkInId: "ci-sp-2", targetType: "challenge" as const, targetId: communityChallenge.id },
      ],
    };

    const detail = previewChallengeDetail(state, communityChallenge);
    const localClub = detail.clubAverageStandings.find((row) => row.clubId === "club-local");
    expect(localClub).toMatchObject({
      memberCount: 2,
      totalCans: 2,
      totalPoints: 2,
      averagePoints: 1,
    });
    expect(detail.clubTotalStandings.some((row) => row.clubId === RIVAL_CLUBS[0]?.id)).toBe(true);
    const rival = detail.individualStandings.find((row) => row.memberId === RIVAL_PLAYERS[0]?.id);
    expect(rival?.isPreviewRival).toBe(true);
    const viewer = detail.individualStandings.find((row) => row.memberId === ME_ID);
    expect(viewer?.isPreviewRival).toBeUndefined();
  });
});

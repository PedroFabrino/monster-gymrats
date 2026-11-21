import { describe, expect, it } from "vitest";
import { SupabaseChallengeRepository } from "./challenge-repository";
import type { ChallengeTableStore } from "./challenge-store";

function createFakeChallengeStore(
  overrides: Partial<ChallengeTableStore> = {},
): ChallengeTableStore {
  const row = {
    id: "g-dex-1",
    name: "Global Dex 2026",
    scope: "community" as const,
    club_id: null,
    brand_rule: "monster_only" as const,
    scoring: "flavor_dex" as const,
    daily_point_cap: 1,
    starts_at: "2026-11-01T00:00:00+00:00",
    ends_at: "2026-11-30T23:59:59+00:00",
    created_by: "u-rafa",
  };
  return {
    async findPlatformAdminRow(id) {
      return { data: id === "u-rafa" ? { member_id: id } : null, error: null };
    },
    async listChallengeRows() {
      return { data: [row], error: null };
    },
    async findChallengeRowById(id) {
      return { data: id === row.id ? row : null, error: null };
    },
    async callCreateChallengeRpc() {
      return { data: row, error: null };
    },
    async listParticipantRows() {
      return { data: [{ challenge_id: row.id, member_id: "u-bia" }], error: null };
    },
    async listEnrolledClubRows() {
      return { data: [{ challenge_id: row.id, club_id: "night-shift" }], error: null };
    },
    async listClubRows() {
      return {
        data: [
          {
            id: "night-shift",
            name: "Night Shift",
            tagline: "Crew",
            invite_code: "NS-1",
            photo_mandatory: true,
          },
        ],
        error: null,
      };
    },
    async listClubMemberRows() {
      return {
        data: [
          { club_id: "night-shift", member_id: "u-rafa", role: "admin" },
          { club_id: "night-shift", member_id: "u-pedro", role: "member" },
        ],
        error: null,
      };
    },
    async upsertParticipantRow() {
      return { data: null, error: null };
    },
    async deleteParticipantRow() {
      return { data: null, error: null };
    },
    async upsertClubEnrollmentRow() {
      return { data: null, error: null };
    },
    async deleteClubEnrollmentRow() {
      return { data: null, error: null };
    },
    async callListChallengeCheckInsRpc() {
      return {
        data: [
          {
            id: "ci-1",
            member_id: "u-rafa",
            brand_slug: "monster",
            flavor_id: "ultra-zero",
            consumed_at: "2026-11-18T10:00:00+00:00",
            status: "verified",
          },
        ],
        error: null,
      };
    },
    ...overrides,
  };
}

describe("SupabaseChallengeRepository", () => {
  it("hydrates Challenge summaries, clubs, and minimal scoring summaries cleanly", async () => {
    const repo = new SupabaseChallengeRepository(createFakeChallengeStore());
    expect(await repo.isPlatformAdmin("u-rafa")).toBe(true);
    expect(await repo.isPlatformAdmin("u-pedro")).toBe(false);

    const list = await repo.listVisibleForMember("u-pedro");
    expect(list).toEqual([
      {
        id: "g-dex-1",
        name: "Global Dex 2026",
        scope: "community",
        clubId: null,
        brandRule: "monster_only",
        scoring: "flavor_dex",
        dailyPointCap: 1,
        startsAt: "2026-11-01T00:00:00.000Z",
        endsAt: "2026-11-30T23:59:59.000Z",
        playerCount: 3,
        joined: true,
      },
    ]);

    expect(await repo.listChallengeCheckIns("g-dex-1")).toEqual([
      {
        id: "ci-1",
        memberId: "u-rafa",
        brand: "monster",
        flavorId: "ultra-zero",
        consumedAt: "2026-11-18T10:00:00.000Z",
        status: "verified",
      },
    ]);

    const clubs = await repo.findClubsByIds(["night-shift"]);
    expect(clubs[0]?.memberIds).toEqual(["u-rafa", "u-pedro"]);
    expect(await repo.findById("missing")).toBeNull();
  });

  it("wraps DB errors from enrollment and query calls", async () => {
    const repo = new SupabaseChallengeRepository(
      createFakeChallengeStore({
        async upsertParticipantRow() {
          return { data: null, error: { message: "rls violation" } };
        },
        async listChallengeRows() {
          return { data: null, error: { message: "connection timeout" } };
        },
      }),
    );

    await expect(repo.listVisibleForMember("u-rafa")).rejects.toThrow("Failed to list Challenges");
    await expect(
      repo.setMemberEnrollment({ challengeId: "g-dex-1", memberId: "u-rafa", enrolled: true }),
    ).rejects.toThrow("Failed to update Challenge enrollment");
  });
});

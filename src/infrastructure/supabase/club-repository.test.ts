import { describe, expect, it } from "vitest";
import { SupabaseClubRepository } from "./club-repository";
import type { ClubTableStore } from "./club-store";

function createFakeClubStore(overrides: Partial<ClubTableStore> = {}): ClubTableStore {
  return {
    listJoinedClubIds: async () => ({ data: [{ club_id: "club-1" }], error: null }),
    listClubRows: async () => ({
      data: [
        {
          id: "club-1",
          name: "Night Shift",
          tagline: "All night",
          invite_code: "NIGHT-1",
          photo_mandatory: true,
        },
      ],
      error: null,
    }),
    findClubRowById: async () => ({
      data: {
        id: "club-1",
        name: "Night Shift",
        tagline: "All night",
        invite_code: "NIGHT-1",
        photo_mandatory: true,
      },
      error: null,
    }),
    listMemberRowsForClubs: async () => ({
      data: [{ club_id: "club-1", member_id: "u-1", role: "admin" }],
      error: null,
    }),
    insertClubAndAdmin: async () => ({
      data: {
        id: "club-1",
        name: "Night Shift",
        tagline: "All night",
        invite_code: "NIGHT-1",
        photo_mandatory: true,
      },
      error: null,
    }),
    updateClubRow: async () => ({
      data: {
        id: "club-1",
        name: "Night Shift",
        tagline: "Updated",
        invite_code: "NIGHT-2",
        photo_mandatory: false,
      },
      error: null,
    }),
    callJoinByInviteRpc: async () => ({ data: "club-1", error: null }),
    callInvitePreviewRpc: async () => ({
      data: [
        {
          id: "club-1",
          name: "Night Shift",
          tagline: "All night",
          invite_code: "NIGHT-1",
          photo_mandatory: true,
          member_count: 3,
          unlocked_flavors_count: 5,
          owner_id: "u-1",
          owner_display_name: "Rafa",
          owner_handle: "rafa",
          owner_avatar_color: "#95D600",
          owner_avatar_url: null,
        },
      ],
      error: null,
    }),
    listMemberProfileRows: async () => ({
      data: [
        {
          id: "u-1",
          display_name: "Rafa",
          handle: "rafa",
          avatar_color: "#95D600",
          avatar_url: null,
          timezone: "UTC",
          signature_flavor_id: "ultra-zero",
        },
      ],
      error: null,
    }),
    upsertGroupShareRows: async (rows) => ({ data: rows, error: null }),
    listClubShareRows: async () => ({
      data: [{ check_in_id: "ci-1", target_type: "club", target_id: "club-1" }],
      error: null,
    }),
    listCheckInRowsByIds: async () => ({
      data: [
        {
          id: "ci-1",
          member_id: "u-1",
          brand_slug: "monster",
          flavor_id: "ultra-zero",
          requested_flavor_name: null,
          volume_ml: 473,
          rating: 5,
          price_cents: null,
          caption: "Can",
          photo_path: "u-1/ci-1.jpg",
          photo_sha256: "a".repeat(64),
          photo_phash: "0".repeat(16),
          exif_captured_at: null,
          consumed_at: "2026-11-18T20:00:00.000Z",
          posted_at: "2026-11-18T20:05:00.000Z",
          retroactive: false,
          unverified: false,
          off_brand: false,
          status: "verified",
        },
      ],
      error: null,
    }),
    ...overrides,
  };
}

describe("SupabaseClubRepository", () => {
  it("hydrates Clubs, invite previews, Group Shares, and Club Check-Ins with Zod validation", async () => {
    const repo = new SupabaseClubRepository(createFakeClubStore());

    const clubs = await repo.listByMember("u-1");
    expect(clubs).toEqual([
      {
        id: "club-1",
        name: "Night Shift",
        tagline: "All night",
        inviteCode: "NIGHT-1",
        photoMandatory: true,
        memberIds: ["u-1"],
        adminIds: ["u-1"],
      },
    ]);

    const preview = await repo.findInvitePreview("NIGHT-1");
    expect(preview).toMatchObject({
      id: "club-1",
      memberCount: 3,
      unlockedFlavorsCount: 5,
      owner: { displayName: "Rafa" },
    });

    const shares = await repo.createGroupShares(
      [{ checkInId: "ci-1", targetType: "club", targetId: "club-1" }],
      "u-1",
    );
    expect(shares).toEqual([{ checkInId: "ci-1", targetType: "club", targetId: "club-1" }]);
    expect(await repo.listClubCheckIns("club-1")).toHaveLength(1);
    expect(await repo.listMembersByIds(["u-1"])).toHaveLength(1);
    expect(await repo.listMembersByIds([])).toEqual([]);
  });

  it("maps missing invite RPC P0002 to null and throws on DB/Zod errors", async () => {
    const notFoundRepo = new SupabaseClubRepository(
      createFakeClubStore({
        callJoinByInviteRpc: async () => ({
          data: null,
          error: { code: "P0002", message: "Club invite was not found" },
        }),
      }),
    );
    expect(await notFoundRepo.joinByCode("MISSING")).toBeNull();

    const failingRepo = new SupabaseClubRepository(
      createFakeClubStore({
        listJoinedClubIds: async () => ({ data: null, error: { message: "db error" } }),
      }),
    );
    await expect(failingRepo.listByMember("u-1")).rejects.toThrow(
      "Failed to list joined Clubs: db error",
    );

    const badPayloadRepo = new SupabaseClubRepository(
      createFakeClubStore({
        callInvitePreviewRpc: async () => ({ data: [{ id: 123 }], error: null }),
      }),
    );
    await expect(badPayloadRepo.findInvitePreview("NIGHT-1")).rejects.toThrow();
  });
});

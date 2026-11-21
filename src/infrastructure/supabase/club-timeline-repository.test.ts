import { describe, expect, it } from "vitest";
import { SupabaseClubTimelineRepository } from "./club-timeline-repository";
import type { ClubTimelineTableStore } from "./club-timeline-store";

function createFakeTimelineStore(
  overrides: Partial<ClubTimelineTableStore> = {},
): ClubTimelineTableStore {
  return {
    findSharedRow: async () => ({ data: { check_in_id: "ci-1" }, error: null }),
    listMessageRows: async () => ({
      data: [
        {
          id: "m-1",
          club_id: "club-1",
          member_id: "u-1",
          body: "Ready for cans",
          posted_at: "2026-11-18T20:00:00.000Z",
        },
      ],
      error: null,
    }),
    insertMessageRow: async (msg) => ({
      data: {
        id: msg.id,
        club_id: msg.clubId,
        member_id: msg.memberId,
        body: msg.body,
        posted_at: msg.postedAt,
      },
      error: null,
    }),
    listReactionRows: async () => ({
      data: [{ check_in_id: "ci-1", member_id: "u-1", kind: "bolt" }],
      error: null,
    }),
    toggleReactionRpc: async () => ({ data: true, error: null }),
    listCommentRows: async () => ({
      data: [
        {
          id: "cm-1",
          check_in_id: "ci-1",
          member_id: "u-1",
          body: "Crisp",
          posted_at: "2026-11-18T20:05:00.000Z",
        },
      ],
      error: null,
    }),
    insertCommentRow: async (r) => ({
      data: {
        id: r.id,
        check_in_id: r.checkInId,
        member_id: r.memberId,
        body: r.body,
        posted_at: r.postedAt,
      },
      error: null,
    }),
    ...overrides,
  };
}

describe("SupabaseClubTimelineRepository", () => {
  it("hydrates chat messages, reactions, comments, and toggles reactions atomically", async () => {
    const repo = new SupabaseClubTimelineRepository(createFakeTimelineStore());
    expect(await repo.isCheckInSharedToClub("ci-1", "club-1")).toBe(true);
    expect(await repo.listMessages("club-1")).toHaveLength(1);
    expect(
      await repo.createMessage({
        id: "m-2",
        clubId: "club-1",
        memberId: "u-1",
        body: "Second",
        postedAt: "2026-11-18T20:01:00.000Z",
      }),
    ).toMatchObject({ body: "Second" });
    expect(await repo.toggleReaction({ checkInId: "ci-1", memberId: "u-1", kind: "bolt" })).toEqual(
      {
        added: true,
        reactions: { bolt: ["u-1"], heart: [], siren: [] },
      },
    );
    expect(await repo.listReactionsForCheckIns([])).toEqual([]);
    expect(await repo.listCommentsForCheckIns([])).toEqual([]);
    expect(await repo.listCommentsForCheckIns(["ci-1"])).toHaveLength(1);
    expect(
      await repo.createComment({
        id: "cm-2",
        checkInId: "ci-1",
        memberId: "u-1",
        body: "Cold!",
        postedAt: "2026-11-18T20:06:00.000Z",
      }),
    ).toMatchObject({ body: "Cold!" });
  });

  it("handles missing/non-UUID shares cleanly and wraps DB/RPC errors", async () => {
    const missingShareRepo = new SupabaseClubTimelineRepository(
      createFakeTimelineStore({
        findSharedRow: async () => ({ data: null, error: null }),
      }),
    );
    expect(await missingShareRepo.isCheckInSharedToClub("ci-1", "club-1")).toBe(false);

    const invalidUuidRepo = new SupabaseClubTimelineRepository(
      createFakeTimelineStore({
        findSharedRow: async () => ({
          data: null,
          error: { code: "22P02", message: "invalid input syntax for type uuid" },
        }),
      }),
    );
    expect(await invalidUuidRepo.isCheckInSharedToClub("not-a-uuid", "club-1")).toBe(false);

    const removedRepo = new SupabaseClubTimelineRepository(
      createFakeTimelineStore({
        toggleReactionRpc: async () => ({ data: false, error: null }),
        listReactionRows: async () => ({ data: [], error: null }),
      }),
    );
    expect(
      await removedRepo.toggleReaction({ checkInId: "ci-1", memberId: "u-1", kind: "bolt" }),
    ).toEqual({
      added: false,
      reactions: { bolt: [], heart: [], siren: [] },
    });

    const badRepo = new SupabaseClubTimelineRepository(
      createFakeTimelineStore({
        listMessageRows: async () => ({ data: null, error: { message: "db error" } }),
        insertMessageRow: async () => ({ data: null, error: { message: "rls denied" } }),
        insertCommentRow: async () => ({ data: null, error: { message: "rls denied" } }),
      }),
    );
    await expect(badRepo.listMessages("club-1")).rejects.toThrow("Failed to load Club chat");
    await expect(
      badRepo.createMessage({
        id: "m-2",
        clubId: "club-1",
        memberId: "u-1",
        body: "No",
        postedAt: "2026-11-18T20:01:00.000Z",
      }),
    ).rejects.toThrow("Failed to send Club chat message");
    await expect(
      badRepo.createComment({
        id: "cm-2",
        checkInId: "ci-1",
        memberId: "u-1",
        body: "No",
        postedAt: "2026-11-18T20:01:00.000Z",
      }),
    ).rejects.toThrow("Failed to post comment");
  });
});

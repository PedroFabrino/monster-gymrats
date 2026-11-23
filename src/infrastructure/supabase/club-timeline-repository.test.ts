import { describe, expect, it } from "vitest";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/application/errors";
import { SupabaseClubTimelineRepository } from "./club-timeline-repository";
import type { ClubTimelineTableStore } from "./club-timeline-store";

const SAMPLE_RPC_ROW = {
  id: "d-1",
  check_in_id: "ci-1",
  raised_by: "u-2",
  reason: "Store Shelf / Didn't Drink",
  voter_ids: ["u-2"],
  votes_needed: 2,
  expires_at: "2026-11-20T20:00:00.000Z",
  status: "open",
  check_in_status: "verified",
};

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
    listDisputeRows: async () => ({
      data: [
        {
          id: "d-1",
          check_in_id: "ci-1",
          raised_by: "u-2",
          reason: "Reused Photo",
          votes_needed: 2,
          expires_at: "2026-11-20T20:00:00.000Z",
          status: "open",
        },
      ],
      error: null,
    }),
    listDisputeVoteRows: async () => ({
      data: [{ dispute_id: "d-1", voter_id: "u-2" }],
      error: null,
    }),
    openDisputeRpc: async () => ({ data: [SAMPLE_RPC_ROW], error: null }),
    voteDisputeRpc: async () => ({
      data: [
        {
          ...SAMPLE_RPC_ROW,
          voter_ids: ["u-2", "u-3"],
          status: "voided",
          check_in_status: "voided",
        },
      ],
      error: null,
    }),
    resolveDisputeRpc: async () => ({
      data: [{ ...SAMPLE_RPC_ROW, status: "cleared" }],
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

  it("hydrates and mutates Disputes via RPCs and maps Postgres auth/validation codes", async () => {
    const repo = new SupabaseClubTimelineRepository(createFakeTimelineStore());
    expect(await repo.listDisputesForCheckIns("club-1", [])).toEqual([]);
    const list = await repo.listDisputesForCheckIns("club-1", ["ci-1"]);
    expect(list[0]).toMatchObject({ checkInId: "ci-1", voterIds: ["u-2"], status: "open" });

    const emptyDisputesRepo = new SupabaseClubTimelineRepository(
      createFakeTimelineStore({ listDisputeRows: async () => ({ data: [], error: null }) }),
    );
    expect(await emptyDisputesRepo.listDisputesForCheckIns("club-1", ["ci-1"])).toEqual([]);

    expect(
      await repo.openDispute({
        id: "d-1",
        clubId: "club-1",
        checkInId: "ci-1",
        raisedBy: "u-2",
        reason: "Store Shelf / Didn't Drink",
        votesNeeded: 2,
        nowIso: "2026-11-18T20:00:00.000Z",
        expiresAt: "2026-11-20T20:00:00.000Z",
      }),
    ).toMatchObject({ dispute: { status: "open" }, checkInStatus: "verified" });

    expect(
      await repo.voteDispute({
        clubId: "club-1",
        checkInId: "ci-1",
        voterId: "u-3",
        nowIso: "2026-11-18T21:00:00.000Z",
      }),
    ).toMatchObject({ dispute: { status: "voided" }, checkInStatus: "voided" });

    expect(
      await repo.resolveDispute({
        id: "d-1",
        clubId: "club-1",
        checkInId: "ci-1",
        adminId: "u-1",
        outcome: "cleared",
        votesNeeded: 2,
        nowIso: "2026-11-18T21:00:00.000Z",
        expiresAt: "2026-11-20T21:00:00.000Z",
      }),
    ).toMatchObject({ dispute: { status: "cleared" } });

    const sampleOpen = {
      id: "d-1",
      clubId: "club-1",
      checkInId: "ci-1",
      raisedBy: "u-2",
      reason: "Fake",
      votesNeeded: 2,
      nowIso: "2026-11-18T20:00:00.000Z",
      expiresAt: "2026-11-20T20:00:00.000Z",
    };
    const errRepo = (code: string) =>
      new SupabaseClubTimelineRepository(
        createFakeTimelineStore({
          openDisputeRpc: async () => ({ data: null, error: { code, message: "err" } }),
        }),
      );
    await expect(errRepo("42501").openDispute(sampleOpen)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(errRepo("P0002").openDispute(sampleOpen)).rejects.toBeInstanceOf(NotFoundError);
    await expect(errRepo("22P02").openDispute(sampleOpen)).rejects.toBeInstanceOf(NotFoundError);
    await expect(errRepo("22023").openDispute(sampleOpen)).rejects.toBeInstanceOf(ValidationError);
    await expect(errRepo("XX000").openDispute(sampleOpen)).rejects.toThrow(
      "Failed to open Dispute",
    );
  });
});

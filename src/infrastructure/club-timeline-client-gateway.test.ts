import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserClubTimelineGateway } from "./club-timeline-client-gateway";
import { scopeForRealtimeTable } from "./club-timeline-realtime";

describe("createBrowserClubTimelineGateway", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("loads Club Timeline, posts chat messages, toggles reactions, and posts comments", async () => {
    const gateway = createBrowserClubTimelineGateway({ realtimeClientFactory: () => null });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          clubId: "club-1",
          members: [],
          items: [
            {
              kind: "chat",
              id: "m-1",
              postedAt: "2026-11-18T20:00:00.000Z",
              memberId: "u-1",
              body: "Yo",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    expect(await gateway.getTimeline("club-1")).toMatchObject({
      ok: true,
      timeline: { clubId: "club-1" },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: {
            id: "m-2",
            clubId: "club-1",
            memberId: "u-1",
            body: "Fresh",
            postedAt: "2026-11-18T20:01:00.000Z",
          },
        }),
        { status: 201 },
      ),
    );
    expect(await gateway.sendChatMessage("club-1", "Fresh")).toMatchObject({
      ok: true,
      message: { body: "Fresh" },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          added: true,
          reactions: { bolt: ["u-1"], heart: [], siren: [] },
        }),
        { status: 200 },
      ),
    );
    expect(
      await gateway.toggleReaction({ clubId: "club-1", checkInId: "ci-1", kind: "bolt" }),
    ).toEqual({
      ok: true,
      added: true,
      reactions: { bolt: ["u-1"], heart: [], siren: [] },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          comment: {
            id: "cm-1",
            memberId: "u-1",
            body: "Ice cold",
            postedAt: "2026-11-18T20:02:00.000Z",
          },
        }),
        { status: 201 },
      ),
    );
    expect(
      await gateway.addComment({ clubId: "club-1", checkInId: "ci-1", body: "Ice cold" }),
    ).toMatchObject({
      ok: true,
      comment: { body: "Ice cold" },
    });
  });

  it("ref-counts Realtime channels across concurrent views and surfaces unsubscribe errors", async () => {
    let emitEvent: (scope: "timeline" | "standings") => void = () => {};
    let subscriptions = 0;
    let unsubscriptions = 0;
    const errors: unknown[] = [];

    const gateway = createBrowserClubTimelineGateway({
      realtimeClientFactory: () => ({
        subscribeClub(_clubId, onEvent) {
          subscriptions += 1;
          emitEvent = onEvent;
          return {
            async unsubscribe() {
              unsubscriptions += 1;
            },
          };
        },
      }),
      onRealtimeError: (err) => errors.push(err),
    });

    const listenerA = vi.fn();
    const listenerB = vi.fn();
    const unsubA = gateway.subscribeClubTimeline("club-1", listenerA);
    const unsubB = gateway.subscribeClubTimeline("club-1", listenerB);

    expect(subscriptions).toBe(1);
    emitEvent("standings");
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerA).toHaveBeenCalledWith("standings");
    expect(listenerB).toHaveBeenCalledTimes(1);

    unsubA();
    expect(unsubscriptions).toBe(0);
    emitEvent("timeline");
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(2);

    unsubB();
    expect(unsubscriptions).toBe(1);
    expect(errors).toEqual([]);

    const failingGateway = createBrowserClubTimelineGateway({
      realtimeClientFactory: () => ({
        subscribeClub: () => ({
          unsubscribe: () => Promise.reject(new Error("socket error")),
        }),
      }),
      onRealtimeError: (err) => errors.push(err),
    });
    failingGateway.subscribeClubTimeline("club-2", () => {})();
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).toHaveLength(1);
  });

  it("handles API errors and malformed JSON responses safely", async () => {
    const gateway = createBrowserClubTimelineGateway({ realtimeClientFactory: () => null });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Members only" } }), {
        status: 401,
      }),
    );
    expect(await gateway.getTimeline("club-1")).toEqual({ ok: false, message: "Members only" });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("{bad", { status: 200 }));
    expect(await gateway.sendChatMessage("club-1", "Hi")).toEqual({
      ok: false,
      message: "Unexpected server response format",
    });
  });

  it("opens, votes on, and resolves Disputes via the Dispute API endpoints", async () => {
    const gateway = createBrowserClubTimelineGateway({ realtimeClientFactory: () => null });
    const openDispute = {
      id: "d-1",
      raisedBy: "u-2",
      reason: "Store Shelf / Didn't Drink",
      voterIds: ["u-2"],
      votesNeeded: 2,
      expiresAt: "2026-11-20T20:00:00.000Z",
      status: "open",
    };
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ dispute: openDispute, checkInStatus: "verified" }), {
        status: 201,
      }),
    );
    expect(
      await gateway.openDispute({
        clubId: "club-1",
        checkInId: "ci-1",
        reason: "Store Shelf / Didn't Drink",
      }),
    ).toEqual({ ok: true, dispute: openDispute, checkInStatus: "verified" });

    const voidedDispute = { ...openDispute, voterIds: ["u-2", "u-3"], status: "voided" };
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ dispute: voidedDispute, checkInStatus: "voided" }), {
        status: 200,
      }),
    );
    expect(await gateway.voteDispute({ clubId: "club-1", checkInId: "ci-1" })).toEqual({
      ok: true,
      dispute: voidedDispute,
      checkInStatus: "voided",
    });

    const clearedDispute = { ...openDispute, status: "cleared" };
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ dispute: clearedDispute, checkInStatus: "verified" }), {
        status: 200,
      }),
    );
    expect(
      await gateway.resolveDispute({ clubId: "club-1", checkInId: "ci-1", outcome: "cleared" }),
    ).toEqual({ ok: true, dispute: clearedDispute, checkInStatus: "verified" });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Club admin required" } }),
        {
          status: 401,
        },
      ),
    );
    expect(
      await gateway.resolveDispute({
        clubId: "club-1",
        checkInId: "ci-1",
        outcome: "voided",
        reason: "Store Shelf / Didn't Drink",
      }),
    ).toEqual({ ok: false, message: "Club admin required" });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ invalid: true }), { status: 200 }));
    expect(await gateway.voteDispute({ clubId: "club-1", checkInId: "ci-1" })).toEqual({
      ok: false,
      message: "Unexpected Dispute response",
    });
  });
});

describe("scopeForRealtimeTable", () => {
  it.each([
    ["club_messages", "timeline"],
    ["check_in_reactions", "timeline"],
    ["check_in_comments", "timeline"],
    ["group_shares", "standings"],
    ["check_in_disputes", "standings"],
    ["check_in_dispute_votes", "standings"],
    ["check_ins", "standings"],
    ["unknown_table", "standings"],
  ])("maps %s to %s", (table, scope) => {
    expect(scopeForRealtimeTable(table)).toBe(scope);
  });
});

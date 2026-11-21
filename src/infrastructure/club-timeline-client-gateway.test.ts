import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserClubTimelineGateway } from "./club-timeline-client-gateway";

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
    let emitEvent: () => void = () => {};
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
    emitEvent();
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledTimes(1);

    unsubA();
    expect(unsubscriptions).toBe(0);
    emitEvent();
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
});

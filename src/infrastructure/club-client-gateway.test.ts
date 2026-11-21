import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserClubGateway } from "./club-client-gateway";

describe("createBrowserClubGateway", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("lists, creates, updates, joins Clubs, and handles error envelopes", async () => {
    const gateway = createBrowserClubGateway();
    const clubPayload = {
      id: "night-shift-1",
      name: "Night Shift",
      inviteCode: "NIGHT-1",
      memberIds: ["u-1"],
      adminIds: ["u-1"],
      tagline: "Green cans",
      photoMandatory: true,
    };

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ clubs: [clubPayload] }), { status: 200 }));
    expect(await gateway.listMyClubs()).toEqual({ ok: true, clubs: [clubPayload] });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ club: clubPayload }), { status: 201 }));
    expect(await gateway.createClub({ name: "Night Shift" })).toEqual({
      ok: true,
      club: clubPayload,
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "No invite" } }), {
        status: 404,
      }),
    );
    expect(await gateway.joinClubByCode("BAD-1")).toEqual({ ok: false, message: "No invite" });

    const ctrl = new AbortController();
    ctrl.abort();
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("Aborted", "AbortError"));
    await expect(gateway.getClubDetail("night-shift-1", "week", ctrl.signal)).rejects.toMatchObject(
      {
        name: "AbortError",
      },
    );
  });

  it("fetches public invite previews and handles malformed JSON cleanly", async () => {
    const gateway = createBrowserClubGateway();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "night-shift-1",
          name: "Night Shift",
          tagline: "Green cans",
          inviteCode: "NIGHT-1",
          photoMandatory: true,
          memberCount: 2,
          unlockedFlavorsCount: 4,
          totalMonsterFlavors: 60,
          owner: null,
        }),
        { status: 200 },
      ),
    );
    expect(await gateway.getInvitePreview("NIGHT-1")).toMatchObject({
      ok: true,
      preview: { id: "night-shift-1", memberCount: 2 },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("not json", { status: 200 }));
    expect(await gateway.getInvitePreview("NIGHT-1")).toEqual({
      ok: false,
      message: "Unexpected server response format",
    });
  });

  it("updates Club settings and fetches Club detail projections", async () => {
    const gateway = createBrowserClubGateway();
    const clubPayload = {
      id: "night-shift-1",
      name: "Night Shift Updated",
      inviteCode: "NIGHT-2",
      memberIds: ["u-1"],
      adminIds: ["u-1"],
      tagline: "New rule",
      photoMandatory: false,
    };

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ club: clubPayload }), { status: 200 }));
    expect(
      await gateway.updateClubSettings("night-shift-1", {
        name: "Night Shift Updated",
        photoMandatory: false,
      }),
    ).toEqual({ ok: true, club: clubPayload });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Admins only" } }), {
        status: 403,
      }),
    );
    expect(await gateway.updateClubSettings("night-shift-1", { name: "Fail" })).toEqual({
      ok: false,
      message: "Admins only",
    });

    const detailPayload = {
      club: clubPayload,
      members: [],
      window: "week",
      leaderboard: [],
      flavorCounts: [],
      offBrandFlavorCounts: [],
      dexProgress: { unlocked: 0, total: 60, pct: 0 },
      seriesProgress: [],
      dexItems: [],
      checkIns: [],
    };
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(detailPayload), { status: 200 }));
    expect(await gateway.getClubDetail("night-shift-1", "week")).toEqual({
      ok: true,
      detail: detailPayload,
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "INTERNAL", message: "Boom" } }), {
        status: 500,
      }),
    );
    expect(await gateway.getClubDetail("night-shift-1", "week")).toEqual({
      ok: false,
      message: "Boom",
    });
  });
});

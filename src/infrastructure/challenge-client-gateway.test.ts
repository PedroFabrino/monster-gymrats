import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserChallengeGateway } from "./challenge-client-gateway";

describe("createBrowserChallengeGateway", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates list and create Challenge payloads", async () => {
    const challenge = {
      id: "c-sprint-1",
      name: "November Sprint",
      scope: "club",
      clubId: "night-shift",
      brandRule: "monster_only",
      scoring: "total_cans",
      dailyPointCap: 1,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-11-30T23:59:59.000Z",
      playerCount: 3,
      joined: true,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ challenges: [challenge] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ challenge }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const gw = createBrowserChallengeGateway();
    const listRes = await gw.listChallenges();
    expect(listRes).toEqual({ ok: true, challenges: [challenge] });

    const createRes = await gw.createChallenge({ name: "November Sprint" });
    expect(createRes).toEqual({ ok: true, challenge });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("normalizes unexpected schemas and API errors on detail and enrollment calls", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ bad: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Only Club admins can enroll" } }), {
          status: 401,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const gw = createBrowserChallengeGateway();
    expect(await gw.getChallengeDetail("c-1")).toEqual({
      ok: false,
      message: "Unexpected Challenge details response",
    });
    expect(await gw.enrollInChallenge("g-1", { clubId: "night-shift", enrolled: true })).toEqual({
      ok: false,
      message: "Only Club admins can enroll",
    });
  });
});

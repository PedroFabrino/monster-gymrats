import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserAnalyticsGateway } from "./analytics-client-gateway";

describe("createBrowserAnalyticsGateway", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("fetches and validates personal analytics, surfaces error envelopes, and rethrows AbortError", async () => {
    const gateway = createBrowserAnalyticsGateway();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timezone: "America/Sao_Paulo",
          todayKey: "2026-11-18",
          monthKey: "2026-11",
          streak: { current: 2, longest: 4 },
          calendar: { leadingBlanks: 0, cells: [{ key: "2026-11-18", day: 18, kind: "monster" }] },
          summary: {
            window: "month",
            cans: 2,
            monsterCans: 2,
            offBrandCans: 0,
            uniqueFlavors: 1,
            caffeineMg: 300,
          },
          dexProgress: { unlocked: 1, total: 60, pct: 2 },
          seriesProgress: [{ series: "Ultra", unlocked: 1, total: 14, pct: 7 }],
          dexItems: [
            {
              flavorId: "ultra-zero",
              count: 2,
              avgRating: 4.5,
              ratedCount: 2,
              firstAt: "2026-11-17T10:00:00.000Z",
            },
          ],
          flavorCounts: [{ flavorId: "ultra-zero", count: 2, rank: 1 }],
        }),
        { status: 200 },
      ),
    );
    const ok = await gateway.getPersonalAnalytics({
      window: "month",
      offBrand: false,
      month: "2026-10",
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/analytics/personal?window=month&offBrand=false&month=2026-10",
      expect.objectContaining({ method: "GET" }),
    );
    expect(ok).toMatchObject({
      ok: true,
      data: { timezone: "America/Sao_Paulo", streak: { current: 2, longest: 4 } },
    });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ invalid: true }), { status: 200 }));
    expect(await gateway.getPersonalAnalytics({ window: "month", offBrand: false })).toEqual({
      ok: false,
      message: "Unexpected personal analytics response",
    });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("<html>bad</html>", { status: 502 }));
    expect(await gateway.getPersonalAnalytics({ window: "month", offBrand: false })).toEqual({
      ok: false,
      message: "Failed to load personal analytics",
    });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response("not-json", { status: 200 }));
    expect(await gateway.getPersonalAnalytics({ window: "month", offBrand: false })).toEqual({
      ok: false,
      message: "Unexpected server response format",
    });

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("network down"));
    expect(await gateway.getGlobalFlavorCounts({ window: "week", offBrand: false })).toEqual({
      ok: false,
      message: "Failed to load global Flavor counts",
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Sign in" } }), {
        status: 401,
      }),
    );
    expect(await gateway.getPersonalAnalytics({ window: "all", offBrand: false })).toEqual({
      ok: false,
      message: "Sign in",
    });

    const controller = new AbortController();
    controller.abort();
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("Aborted", "AbortError"));
    await expect(
      gateway.getPersonalAnalytics({ window: "all", offBrand: false }, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("fetches global counts and handles malformed payloads safely", async () => {
    const gateway = createBrowserAnalyticsGateway();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          window: "week",
          offBrand: false,
          totalCans: 5,
          items: [{ flavorId: "ultra-zero", count: 5, rank: 1 }],
        }),
        { status: 200 },
      ),
    );
    expect(await gateway.getGlobalFlavorCounts({ window: "week", offBrand: false })).toEqual({
      ok: true,
      data: {
        window: "week",
        offBrand: false,
        totalCans: 5,
        items: [{ flavorId: "ultra-zero", count: 5, rank: 1 }],
      },
    });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ bad: 1 }), { status: 200 }));
    expect(await gateway.getGlobalFlavorCounts({ window: "week", offBrand: false })).toEqual({
      ok: false,
      message: "Unexpected global Flavor counts response",
    });
  });
});

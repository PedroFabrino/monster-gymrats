import { afterEach, describe, expect, it, vi } from "vitest";
import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import { createInitialState } from "./app-state";
import { mergeSettled } from "./gateway-cache";
import {
  materializeLoadState,
  pickGlobalFlavorEntry,
  pickPersonalDexEntry,
  resolveDetailClub,
  resolveDexCells,
  resolveGlobalGate,
  resolvePersonalGate,
} from "./analytics-state";
import { clubDexCells, myDexCells } from "./dex-selectors";

const INITIAL_STATE = createInitialState();

const SAMPLE_PERSONAL: PersonalAnalyticsResponse = {
  timezone: "America/Sao_Paulo",
  todayKey: "2026-11-19",
  monthKey: "2026-11",
  streak: { current: 1, longest: 2 },
  calendar: { leadingBlanks: 0, cells: [{ key: "2026-11-19", day: 19, kind: "monster" }] },
  summary: {
    window: "all",
    cans: 1,
    monsterCans: 1,
    offBrandCans: 0,
    uniqueFlavors: 1,
    caffeineMg: 150,
  },
  dexProgress: { unlocked: 1, total: 60, pct: 2 },
  seriesProgress: [{ series: "Ultra", unlocked: 1, total: 14, pct: 7 }],
  dexItems: [
    {
      flavorId: "ultra-zero",
      count: 1,
      avgRating: 5,
      ratedCount: 1,
      firstAt: "2026-11-19T10:00:00.000Z",
    },
  ],
  flavorCounts: [{ flavorId: "ultra-zero", count: 1, rank: 1 }],
};

const SAMPLE_GLOBAL: GlobalFlavorCountsResponse = {
  window: "all",
  offBrand: false,
  totalCans: 3,
  items: [{ flavorId: "ultra-zero", count: 3, rank: 1 }],
};

describe("analytics live-vs-preview state guards", () => {
  it("never falls back to preview mode when configured or loading, and surfaces errors explicitly", () => {
    expect(resolvePersonalGate({ authStatus: "loading", configured: false, enabled: true })).toBe(
      "loading",
    );
    expect(
      resolvePersonalGate({ authStatus: "unconfigured", configured: false, enabled: true }),
    ).toBe("preview");
    expect(resolvePersonalGate({ authStatus: "error", configured: true, enabled: true })).toBe(
      "auth_error",
    );
    expect(
      resolveGlobalGate({ authStatus: "unauthenticated", configured: true, enabled: true }),
    ).toBe("fetch");

    expect(
      materializeLoadState({
        gate: "loading",
        authError: null,
        resourceKey: "k1",
        settled: null,
      }),
    ).toEqual({ mode: "loading" });

    expect(
      materializeLoadState({
        gate: "fetch",
        authError: null,
        resourceKey: "week",
        settled: { key: "month", outcome: { ok: true, data: SAMPLE_PERSONAL } },
      }),
    ).toEqual({ mode: "loading" });

    expect(
      materializeLoadState({
        gate: "fetch",
        authError: null,
        resourceKey: "week",
        settled: { key: "week", outcome: { ok: false, message: "Analytics 500" } },
      }),
    ).toEqual({ mode: "error", message: "Analytics 500" });
  });

  it("prevents mock Club or Dex leakage when live personal analytics are active", () => {
    const localEntry = {
      count: 9,
      avgRating: 5,
      ratedCount: 9,
      firstAt: "2026-10-01T10:00:00.000Z",
    };

    expect(
      pickPersonalDexEntry({
        loadState: { mode: "ready", data: SAMPLE_PERSONAL },
        flavorId: "mango-loco",
        localEntry,
      }),
    ).toBeUndefined();

    expect(
      pickPersonalDexEntry({
        loadState: { mode: "error", message: "offline" },
        flavorId: "ultra-zero",
        localEntry,
      }),
    ).toBeUndefined();

    expect(
      pickPersonalDexEntry({
        loadState: { mode: "preview" },
        flavorId: "ultra-zero",
        localEntry,
      }),
    ).toEqual(localEntry);

    expect(
      resolveDetailClub({ configured: true, clubId: null, clubs: INITIAL_STATE.clubs }),
    ).toBeUndefined();
    expect(
      resolveDetailClub({ configured: false, clubId: null, clubs: INITIAL_STATE.clubs })?.id,
    ).toBeDefined();

    const liveCells = resolveDexCells({
      loadState: { mode: "ready", data: SAMPLE_PERSONAL },
      previewCells: myDexCells(INITIAL_STATE),
    });
    expect(liveCells.get("ultra-zero")?.crowned).toBe(false);
    expect(liveCells.has("mango-loco")).toBe(false);

    expect(
      pickGlobalFlavorEntry({
        loadState: { mode: "ready", data: SAMPLE_GLOBAL },
        flavorId: "mango-loco",
      }),
    ).toEqual({ count: 0, rankLabel: "—" });
  });

  it("filters preview dex cells strictly to canonical Monster flavors", () => {
    const mine = myDexCells(INITIAL_STATE);
    const club = clubDexCells(INITIAL_STATE, "night-shift");
    expect(mine.size).toBeGreaterThan(0);
    expect(mine.has("redbull-original")).toBe(false);
    expect(club.has("redbull-original")).toBe(false);
  });
});

describe("unconfigured client gates by environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("previews seeded data outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    const input = { authStatus: "unconfigured", configured: false, enabled: true } as const;
    expect(resolvePersonalGate(input)).toBe("preview");
    expect(resolveGlobalGate(input)).toBe("preview");
  });

  it("fails closed with an error state in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const input = { authStatus: "unconfigured", configured: false, enabled: true } as const;
    const gate = resolvePersonalGate(input);
    expect(gate).toBe("unavailable");
    expect(resolveGlobalGate(input)).toBe("unavailable");
    expect(
      materializeLoadState({ gate, authError: null, resourceKey: "k", settled: null }),
    ).toEqual({ mode: "error", message: "Service is not configured" });
    expect(
      resolveDetailClub({ configured: false, clubId: null, clubs: INITIAL_STATE.clubs }),
    ).toBeUndefined();
  });
});

describe("stale-while-revalidate load state", () => {
  const base = { gate: "fetch", authError: null } as const;

  it("is loading before anything settled", () => {
    expect(materializeLoadState({ ...base, resourceKey: "r", settled: null })).toEqual({
      mode: "loading",
    });
  });

  it("keeps showing prior data for the same resource after a revision bump", () => {
    const settled = { key: "r", outcome: { ok: true, data: 1 } } as const;
    expect(materializeLoadState({ ...base, resourceKey: "r", settled })).toEqual({
      mode: "ready",
      data: 1,
    });
  });

  it("is loading for a different resource", () => {
    const settled = { key: "a", outcome: { ok: true, data: 1 } } as const;
    expect(materializeLoadState({ ...base, resourceKey: "b", settled })).toEqual({
      mode: "loading",
    });
  });

  it("keeps data after a background error and surfaces a first-load error", () => {
    const kept = mergeSettled(
      { key: "r", outcome: { ok: true, data: 1 } },
      { key: "r", outcome: { ok: false, message: "x" } },
    );
    expect(materializeLoadState({ ...base, resourceKey: "r", settled: kept })).toEqual({
      mode: "ready",
      data: 1,
    });
    const first = mergeSettled(null, { key: "r", outcome: { ok: false, message: "x" } });
    expect(materializeLoadState({ ...base, resourceKey: "r", settled: first })).toEqual({
      mode: "error",
      message: "x",
    });
  });
});

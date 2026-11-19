import {
  GlobalFlavorCountsQuerySchema,
  PersonalAnalyticsQuerySchema,
  type GlobalFlavorCountsResponse,
  type PersonalAnalyticsResponse,
  type PersonalAnalyticsSummary,
  type PersonalDexItem,
} from "@/domain/analytics";
import { dexProgress, groupDexBySeries, isCanonicalMonsterFlavor, personalDex } from "@/domain/dex";
import { caffeineTotal, localFlavorCounts, rankFlavorCounts } from "@/domain/stats";
import { dayActivity, monsterStreak, monthCalendar } from "@/domain/streak";
import { dayKey, isInWindow } from "@/domain/time";
import type { Flavor, StoredCheckIn, TimeWindow } from "@/types/domain";
import { collectFieldErrors, UnauthorizedError, ValidationError } from "./errors";
import type {
  AuthSessionGateway,
  CatalogRepository,
  CheckInRepository,
  Clock,
  MemberProfileRepository,
} from "./ports";

export interface AnalyticsServiceDeps {
  readonly auth: AuthSessionGateway;
  readonly profiles: MemberProfileRepository;
  readonly catalog: CatalogRepository;
  readonly checkIns: CheckInRepository;
  readonly clock: Clock;
}

function parsePersonalQuery(rawQuery: unknown) {
  const parsed = PersonalAnalyticsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError("Invalid personal analytics query", collectFieldErrors(parsed.error));
  }
  return parsed.data;
}

function parseGlobalQuery(rawQuery: unknown) {
  const parsed = GlobalFlavorCountsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError("Invalid global analytics query", collectFieldErrors(parsed.error));
  }
  return parsed.data;
}

function canonicalFlavorIdsFor(flavors: readonly Flavor[], offBrand: boolean): ReadonlySet<string> {
  return new Set(
    flavors
      .filter((f) => f.catalogStatus === "canonical" && (f.brand !== "monster") === offBrand)
      .map((f) => f.id),
  );
}

function buildDexProjection(input: {
  readonly userId: string;
  readonly flavors: readonly Flavor[];
  readonly checkIns: readonly StoredCheckIn[];
}) {
  const canonicalMonster = input.flavors.filter(isCanonicalMonsterFlavor);
  const canonicalMonsterIds = new Set(canonicalMonster.map((f) => f.id));
  const dexMap = personalDex(input.checkIns, input.userId, canonicalMonsterIds);
  const dexItems: readonly PersonalDexItem[] = [...dexMap].map(([flavorId, entry]) => ({
    flavorId,
    count: entry.count,
    avgRating: entry.avgRating,
    ratedCount: entry.ratedCount,
    firstAt: entry.firstAt,
  }));
  return {
    dexItems,
    dexProgress: dexProgress(dexMap, canonicalMonster),
    seriesProgress: groupDexBySeries(canonicalMonster, dexMap),
  };
}

function buildWindowSummary(input: {
  readonly checkIns: readonly StoredCheckIn[];
  readonly flavors: readonly Flavor[];
  readonly window: TimeWindow;
  readonly nowIso: string;
}): PersonalAnalyticsSummary {
  const active = input.checkIns.filter(
    (c) => c.status !== "voided" && isInWindow(c.consumedAt, input.window, input.nowIso),
  );
  return {
    window: input.window,
    cans: active.length,
    monsterCans: active.filter((c) => c.brand === "monster").length,
    offBrandCans: active.filter((c) => c.brand !== "monster").length,
    uniqueFlavors: new Set(
      active.flatMap((c) => (c.status === "verified" && c.flavorId !== null ? [c.flavorId] : [])),
    ).size,
    caffeineMg: caffeineTotal(active, input.flavors),
  };
}

function assemblePersonalAnalytics(input: {
  readonly userId: string;
  readonly timezone: string;
  readonly nowIso: string;
  readonly month: string | undefined;
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly flavors: readonly Flavor[];
  readonly checkIns: readonly StoredCheckIn[];
}): PersonalAnalyticsResponse {
  const todayKey = dayKey(input.nowIso, input.timezone);
  const monthKey = input.month ?? todayKey.slice(0, 7);
  const activity = dayActivity(input.checkIns, input.userId, input.timezone);
  const dex = buildDexProjection(input);
  const countIds = canonicalFlavorIdsFor(input.flavors, input.offBrand);
  const rawCounts = localFlavorCounts(input.checkIns, {
    ...input,
    canonicalFlavorIds: countIds,
  });
  return {
    timezone: input.timezone,
    todayKey,
    monthKey,
    streak: monsterStreak(activity, todayKey),
    calendar: monthCalendar(activity, monthKey, todayKey),
    summary: buildWindowSummary(input),
    dexProgress: dex.dexProgress,
    seriesProgress: dex.seriesProgress,
    dexItems: dex.dexItems,
    flavorCounts: rankFlavorCounts(rawCounts, countIds),
  };
}

/** Computes timezone-aware Monster Streaks, Personal Flavor Dex, and Flavor count rankings. */
export class AnalyticsService {
  public constructor(private readonly deps: AnalyticsServiceDeps) {}

  public async getPersonalAnalytics(rawQuery: unknown): Promise<PersonalAnalyticsResponse> {
    const user = await this.deps.auth.getCurrentUser();
    if (user === null) throw new UnauthorizedError();

    const query = parsePersonalQuery(rawQuery);
    const nowIso = this.deps.clock.nowIso();
    const [member, flavors, checkIns] = await Promise.all([
      this.deps.profiles.findById(user.id),
      this.deps.catalog.listFlavors(),
      this.deps.checkIns.listByMember(user.id),
    ]);

    return assemblePersonalAnalytics({
      userId: user.id,
      timezone: member?.timezone ?? "UTC",
      nowIso,
      month: query.month,
      window: query.window,
      offBrand: query.offBrand,
      flavors,
      checkIns,
    });
  }

  public async getGlobalFlavorCounts(rawQuery: unknown): Promise<GlobalFlavorCountsResponse> {
    const query = parseGlobalQuery(rawQuery);
    const nowIso = this.deps.clock.nowIso();
    const [flavors, rawCounts] = await Promise.all([
      this.deps.catalog.listFlavors(),
      this.deps.checkIns.listGlobalFlavorCounts({
        window: query.window,
        offBrand: query.offBrand,
        nowIso,
      }),
    ]);

    const canonicalIds = canonicalFlavorIdsFor(flavors, query.offBrand);
    const items = rankFlavorCounts(rawCounts, canonicalIds);
    return {
      window: query.window,
      offBrand: query.offBrand,
      totalCans: items.reduce((sum, item) => sum + item.count, 0),
      items,
    };
  }
}

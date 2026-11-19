import { z } from "zod";
import type { TimeWindow } from "@/types/domain";
import type { DexProgress, SeriesDexProgress } from "./dex";
import type { RankedFlavorCount } from "./stats";
import type { CalendarCell, StreakSummary } from "./streak";

export const TimeWindowSchema = z.enum(["all", "year", "month", "week"]);

export const MonthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must follow YYYY-MM");

const OffBrandInputSchema = z.preprocess(
  (value) => (value === "true" ? true : value === "false" ? false : value),
  z.boolean().default(false),
);

export const PersonalAnalyticsQuerySchema = z.object({
  window: TimeWindowSchema.default("all"),
  offBrand: OffBrandInputSchema,
  month: MonthKeySchema.optional(),
});

export const GlobalFlavorCountsQuerySchema = z.object({
  window: TimeWindowSchema.default("all"),
  offBrand: OffBrandInputSchema,
});

export interface PersonalDexItem {
  readonly flavorId: string;
  readonly count: number;
  readonly avgRating: number | null;
  readonly ratedCount: number;
  readonly firstAt: string;
}

export interface PersonalAnalyticsSummary {
  readonly window: TimeWindow;
  readonly cans: number;
  readonly monsterCans: number;
  readonly offBrandCans: number;
  readonly uniqueFlavors: number;
  readonly caffeineMg: number;
}

export interface PersonalAnalyticsResponse {
  readonly timezone: string;
  readonly todayKey: string;
  readonly monthKey: string;
  readonly streak: StreakSummary;
  readonly calendar: {
    readonly leadingBlanks: number;
    readonly cells: readonly CalendarCell[];
  };
  readonly summary: PersonalAnalyticsSummary;
  readonly dexProgress: DexProgress;
  readonly seriesProgress: readonly SeriesDexProgress[];
  readonly dexItems: readonly PersonalDexItem[];
  readonly flavorCounts: readonly RankedFlavorCount[];
}

export interface GlobalFlavorCountsResponse {
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly totalCans: number;
  readonly items: readonly RankedFlavorCount[];
}

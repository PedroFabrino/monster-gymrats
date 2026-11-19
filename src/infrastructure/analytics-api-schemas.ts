import { z } from "zod";
import { TimeWindowSchema } from "@/domain/analytics";
import { MONSTER_SERIES } from "@/domain/dex";

const RankedFlavorCountSchema = z.object({
  flavorId: z.string(),
  count: z.number().int().min(0),
  rank: z.number().int().min(1),
});

const CalendarCellSchema = z.object({
  key: z.string(),
  day: z.number().int().min(1).max(31),
  kind: z.enum(["monster", "offbrand", "rest", "future"]),
});

const SeriesProgressSchema = z.object({
  series: z.enum(MONSTER_SERIES),
  unlocked: z.number().int().min(0),
  total: z.number().int().min(0),
  pct: z.number().int().min(0).max(100),
});

const PersonalDexItemSchema = z.object({
  flavorId: z.string(),
  count: z.number().int().min(1),
  avgRating: z.number().nullable(),
  ratedCount: z.number().int().min(0),
  firstAt: z.string(),
});

export const PersonalAnalyticsSuccessSchema = z.object({
  timezone: z.string(),
  todayKey: z.string(),
  monthKey: z.string(),
  streak: z.object({
    current: z.number().int().min(0),
    longest: z.number().int().min(0),
  }),
  calendar: z.object({
    leadingBlanks: z.number().int().min(0).max(6),
    cells: z.array(CalendarCellSchema),
  }),
  summary: z.object({
    window: TimeWindowSchema,
    cans: z.number().int().min(0),
    monsterCans: z.number().int().min(0),
    offBrandCans: z.number().int().min(0),
    uniqueFlavors: z.number().int().min(0),
    caffeineMg: z.number().min(0),
  }),
  dexProgress: z.object({
    unlocked: z.number().int().min(0),
    total: z.number().int().min(0),
    pct: z.number().int().min(0).max(100),
  }),
  seriesProgress: z.array(SeriesProgressSchema),
  dexItems: z.array(PersonalDexItemSchema),
  flavorCounts: z.array(RankedFlavorCountSchema),
});

export const GlobalFlavorCountsSuccessSchema = z.object({
  window: TimeWindowSchema,
  offBrand: z.boolean(),
  totalCans: z.number().int().min(0),
  items: z.array(RankedFlavorCountSchema),
});

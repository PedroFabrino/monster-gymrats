"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { Flavor, FlavorSeries } from "@/types/domain";
import { ChipRow } from "@/components/ui/Controls";
import { ProgressRing } from "@/components/ui/Progress";
import { MONSTER_FLAVORS } from "@/data/flavors";
import {
  dexProgress,
  isCanonicalMonsterFlavor,
  type DexProgress,
  type SeriesDexProgress,
} from "@/domain/dex";
import { useUi } from "@/state/UiProvider";
import type { DexCellView } from "@/state/dex-selectors";
import { DexGrid } from "./DexGrid";

type SeriesFilter = "All" | Exclude<FlavorSeries, "Off-Brand">;

const SERIES_OPTIONS: readonly { readonly value: SeriesFilter; readonly label: string }[] = (
  ["All", "Ultra", "Original", "Juice", "Rehab", "Java", "Reserve", "Nitro"] as const
).map((s) => ({ value: s, label: s }));

interface DexBrowserProps {
  readonly cells: ReadonlyMap<string, DexCellView>;
  readonly clubId: string | null;
  readonly caption: string;
  readonly overrideProgress?: DexProgress | undefined;
  readonly seriesProgress?: readonly SeriesDexProgress[] | undefined;
}

function DexProgressCard({
  progress,
  caption,
  seriesSummary,
}: {
  readonly progress: DexProgress;
  readonly caption: string;
  readonly seriesSummary: string | null;
}) {
  return (
    <div className="card flex items-center gap-4 p-4">
      <ProgressRing pct={progress.pct} size={92} stroke={9}>
        <span className="metric text-xl font-bold">{progress.pct}%</span>
      </ProgressRing>
      <div className="min-w-0">
        <p className="eyebrow">{caption}</p>
        <p className="mt-1 font-display text-3xl font-extrabold leading-none">
          <span className="metric">{progress.unlocked}</span>
          <span className="text-ink-faint"> / </span>
          <span className="metric">{progress.total}</span>
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          Monster Flavors • {progress.pct}% unlocked
          {seriesSummary !== null && ` • ${seriesSummary}`}
        </p>
      </div>
    </div>
  );
}

function DexSearchInput({
  query,
  onChange,
}: {
  readonly query: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="relative block">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
      <input
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search unlocked flavors"
        className="input !pl-9"
        aria-label="Search flavors"
      />
    </label>
  );
}

function filterDexFlavors(opts: {
  readonly monsterCatalog: readonly Flavor[];
  readonly cells: ReadonlyMap<string, DexCellView>;
  readonly series: SeriesFilter;
  readonly query: string;
}): readonly Flavor[] {
  const q = opts.query.trim().toLowerCase();
  return opts.monsterCatalog.filter(
    (f) =>
      (opts.series === "All" || f.series === opts.series) &&
      (q === "" || (opts.cells.has(f.id) && f.name.toLowerCase().includes(q))),
  );
}

function seriesSummaryLabel(input: {
  readonly monsterCatalog: readonly Flavor[];
  readonly cells: ReadonlyMap<string, DexCellView>;
  readonly series: SeriesFilter;
  readonly serverSeries: readonly SeriesDexProgress[] | undefined;
}): string | null {
  if (input.series === "All") return null;
  const fromServer = input.serverSeries?.find((entry) => entry.series === input.series);
  const p =
    fromServer ??
    dexProgress(
      input.cells,
      input.monsterCatalog.filter((f) => f.series === input.series),
    );
  return `${input.series}: ${p.unlocked}/${p.total} (${p.pct}%)`;
}

export function DexBrowser({
  cells,
  clubId,
  caption,
  overrideProgress,
  seriesProgress,
}: DexBrowserProps) {
  const { openSheet } = useUi();
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState<SeriesFilter>("All");
  const monsterCatalog = useMemo(() => MONSTER_FLAVORS.filter(isCanonicalMonsterFlavor), []);
  const progress = overrideProgress ?? dexProgress(cells, monsterCatalog);
  const seriesSummary = useMemo(
    () => seriesSummaryLabel({ monsterCatalog, cells, series, serverSeries: seriesProgress }),
    [monsterCatalog, cells, series, seriesProgress],
  );
  const flavors = useMemo(
    () => filterDexFlavors({ monsterCatalog, cells, series, query }),
    [monsterCatalog, cells, series, query],
  );

  return (
    <div className="flex flex-col gap-4">
      <DexProgressCard progress={progress} caption={caption} seriesSummary={seriesSummary} />
      <DexSearchInput query={query} onChange={setQuery} />
      <ChipRow options={SERIES_OPTIONS} value={series} onChange={setSeries} />
      {flavors.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          No unlocked flavors match that search.
        </p>
      ) : (
        <DexGrid
          flavors={flavors}
          cells={cells}
          onSelect={(flavorId) => openSheet({ kind: "flavor", flavorId, clubId })}
        />
      )}
    </div>
  );
}

"use client";

import { Share2, UserCog } from "lucide-react";
import { useMemo, useState } from "react";
import type { TimeWindow } from "@/types/domain";
import { TopBar } from "@/components/shell/TopBar";
import { Segmented } from "@/components/ui/Controls";
import { FLAVORS } from "@/data/flavors";
import type { PersonalAnalyticsResponse } from "@/domain/analytics";
import { caffeineTotal } from "@/domain/stats";
import { isInWindow, TIME_WINDOW_LABEL } from "@/domain/time";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import { useAppState } from "@/state/AppStateProvider";
import { useUi } from "@/state/UiProvider";
import { myCheckIns } from "@/state/selectors";
import { usePersonalAnalytics } from "@/state/useAnalytics";
import { FlavorLeaderboard } from "./FlavorLeaderboard";
import { StreakCard } from "./StreakCard";

const WINDOWS: readonly { readonly value: TimeWindow; readonly label: string }[] = (
  ["all", "year", "month", "week"] as const
).map((w) => ({ value: w, label: TIME_WINDOW_LABEL[w] }));

function SummaryCards({
  cans,
  flavors,
  caffeine,
}: {
  readonly cans: number;
  readonly flavors: number;
  readonly caffeine: number;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[
        ["Cans", cans.toLocaleString("en-US")],
        ["Flavors", String(flavors)],
        ["Caffeine", `${(caffeine / 1000).toFixed(1)}g`],
      ].map(([label, value]) => (
        <div key={label} className="card p-3">
          <p className="text-[10px] uppercase tracking-wider text-ink-faint">{label}</p>
          <p className="metric mt-0.5 text-xl font-bold">{value}</p>
        </div>
      ))}
    </div>
  );
}

function StatsActions({
  onProfile,
  onWrapped,
}: {
  readonly onProfile: () => void;
  readonly onWrapped: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="btn-ghost" onClick={onProfile}>
        <UserCog className="h-4 w-4 text-volt" /> Profile &amp; Alerts
      </button>
      <button type="button" className="btn-primary !text-base" onClick={onWrapped}>
        <Share2 className="h-4 w-4" /> Wrapped
      </button>
    </div>
  );
}

function useWindowSummary(
  window: TimeWindow,
  analyticsState: AnalyticsLoadState<PersonalAnalyticsResponse>,
) {
  const { state } = useAppState();
  const localSummary = useMemo(() => {
    const mine = myCheckIns(state).filter(
      (c) => c.status !== "voided" && isInWindow(c.consumedAt, window, state.nowIso),
    );
    return {
      cans: mine.length,
      flavors: new Set(
        mine.flatMap((c) => (c.status === "verified" && c.flavorId !== null ? [c.flavorId] : [])),
      ).size,
      caffeine: caffeineTotal(mine, FLAVORS),
    };
  }, [state, window]);

  if (analyticsState.mode === "preview") return localSummary;
  if (analyticsState.mode === "ready") {
    return {
      cans: analyticsState.data.summary.cans,
      flavors: analyticsState.data.summary.uniqueFlavors,
      caffeine: analyticsState.data.summary.caffeineMg,
    };
  }
  return { cans: 0, flavors: 0, caffeine: 0 };
}

export function StatsScreen() {
  const { openSheet } = useUi();
  const [window, setWindow] = useState<TimeWindow>("month");
  const analyticsState = usePersonalAnalytics({ window, offBrand: false });
  const summary = useWindowSummary(window, analyticsState);

  return (
    <>
      <TopBar title="Stats">
        <div className="mt-3">
          <Segmented options={WINDOWS} value={window} onChange={setWindow} />
        </div>
      </TopBar>
      <div className="flex flex-col gap-4 px-4 pt-4">
        {analyticsState.mode === "error" && (
          <p
            role="alert"
            className="rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute"
          >
            {analyticsState.message}
          </p>
        )}
        <SummaryCards cans={summary.cans} flavors={summary.flavors} caffeine={summary.caffeine} />
        <FlavorLeaderboard window={window} personalState={analyticsState} />
        <StreakCard personalState={analyticsState} />
        <StatsActions
          onProfile={() => openSheet({ kind: "profile" })}
          onWrapped={() => openSheet({ kind: "wrapped" })}
        />
      </div>
    </>
  );
}

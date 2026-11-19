"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import type { Club, TimeWindow } from "@/types/domain";
import { Segmented, Toggle } from "@/components/ui/Controls";
import { ProgressBar } from "@/components/ui/Progress";
import { FLAVORS } from "@/data/flavors";
import { HOME_CLUB_ID } from "@/data/mock-data";
import type { GlobalFlavorCountsResponse, PersonalAnalyticsResponse } from "@/domain/analytics";
import { globalFlavorCounts, localFlavorCounts, type FlavorCount } from "@/domain/stats";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { clubCheckIns, flavorById, myCheckIns, myClubs } from "@/state/selectors";
import { useGlobalFlavorCounts, usePersonalAnalytics } from "@/state/useAnalytics";

type Scope = "personal" | "club" | "global";
interface ScopeNotice {
  readonly kind: "error" | "info";
  readonly text: string;
}

const SCOPES: readonly { readonly value: Scope; readonly label: string }[] = [
  { value: "personal", label: "Personal" },
  { value: "club", label: "Club" },
  { value: "global", label: "Global" },
];

const UNIT: Readonly<Record<Scope, string>> = {
  personal: "cans",
  club: "club cans",
  global: "global cans",
};

function resolveLeaderboardRows(input: {
  readonly state: AppState;
  readonly configured: boolean;
  readonly scope: Scope;
  readonly window: TimeWindow;
  readonly offBrand: boolean;
  readonly clubId: string;
  readonly activePersonal: AnalyticsLoadState<PersonalAnalyticsResponse>;
  readonly globalState: AnalyticsLoadState<GlobalFlavorCountsResponse>;
}): readonly FlavorCount[] {
  if (input.scope === "personal") {
    if (input.activePersonal.mode === "ready") return input.activePersonal.data.flavorCounts;
    if (input.activePersonal.mode !== "preview") return [];
    return localFlavorCounts(myCheckIns(input.state), {
      window: input.window,
      nowIso: input.state.nowIso,
      offBrand: input.offBrand,
    });
  }
  if (input.scope === "global") {
    if (input.globalState.mode === "ready") return input.globalState.data.items;
    if (input.globalState.mode !== "preview") return [];
    return globalFlavorCounts(FLAVORS, {
      window: input.window,
      offBrand: input.offBrand,
      checkIns: input.state.checkIns,
      baselineIds: input.state.baselineIds,
      nowIso: input.state.nowIso,
    });
  }
  if (input.configured) return [];
  return localFlavorCounts(clubCheckIns(input.state, input.clubId), {
    window: input.window,
    nowIso: input.state.nowIso,
    offBrand: input.offBrand,
  });
}

function resolveScopeNotice(input: {
  readonly scope: Scope;
  readonly configured: boolean;
  readonly activePersonal: AnalyticsLoadState<PersonalAnalyticsResponse>;
  readonly globalState: AnalyticsLoadState<GlobalFlavorCountsResponse>;
}): ScopeNotice | null {
  if (input.scope === "club" && input.configured) {
    return { kind: "info", text: "Club Flavor Counts activate when Clubs sync." };
  }
  const active = input.scope === "global" ? input.globalState : input.activePersonal;
  if (active.mode === "error") return { kind: "error", text: active.message };
  if (active.mode === "loading") return { kind: "info", text: "Loading counts..." };
  return null;
}

function ClubScopeSelect({
  clubs,
  clubId,
  onChange,
}: {
  readonly clubs: readonly Club[];
  readonly clubId: string;
  readonly onChange: (id: string) => void;
}) {
  if (clubs.length <= 1) return null;
  return (
    <label className="relative mt-3 block">
      <span className="sr-only">Choose Club</span>
      <select
        value={clubId}
        onChange={(e) => onChange(e.target.value)}
        className="input appearance-none py-2 pr-9 text-xs font-semibold"
      >
        {clubs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
    </label>
  );
}

function FlavorCountRow({
  row,
  rank,
  max,
  unit,
}: {
  readonly row: FlavorCount;
  readonly rank: number;
  readonly max: number;
  readonly unit: string;
}) {
  const flavor = flavorById(row.flavorId);
  return (
    <li className="animate-fade-in">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate font-semibold">
          <span className="metric mr-1.5 text-ink-faint">#{rank}</span>
          {flavor?.name ?? row.flavorId}
        </span>
        <span className="metric shrink-0 text-ink-muted">
          {row.count.toLocaleString("en-US")} {unit}
        </span>
      </div>
      <ProgressBar
        pct={(row.count / max) * 100}
        color={flavor?.color ?? "#95D600"}
        className="h-2"
      />
    </li>
  );
}

function LeaderboardHeader({
  offBrand,
  onToggle,
}: {
  readonly offBrand: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="eyebrow">Flavor Counts</h2>
      <label className="flex items-center gap-2 text-xs text-ink-muted">
        Off-Brand
        <Toggle checked={offBrand} onChange={onToggle} label="Show Off-Brand cans" />
      </label>
    </div>
  );
}

function LeaderboardNotice({ notice }: { readonly notice: ScopeNotice | null }) {
  if (notice === null) return null;
  return (
    <p
      role={notice.kind === "error" ? "alert" : undefined}
      className={`mt-3 text-xs ${notice.kind === "error" ? "text-status-dispute" : "text-ink-muted"}`}
    >
      {notice.text}
    </p>
  );
}

function LeaderboardList({
  rows,
  unit,
  showEmpty,
}: {
  readonly rows: readonly FlavorCount[];
  readonly unit: string;
  readonly showEmpty: boolean;
}) {
  const max = rows[0]?.count ?? 1;
  return (
    <ol className="mt-4 flex flex-col gap-3">
      {rows.map((r, i) => (
        <FlavorCountRow key={r.flavorId} row={r} rank={i + 1} max={max} unit={unit} />
      ))}
      {rows.length === 0 && showEmpty && (
        <p className="py-6 text-center text-sm text-ink-muted">No cans in this time range.</p>
      )}
    </ol>
  );
}

function useLeaderboardView(input: {
  readonly window: TimeWindow;
  readonly scope: Scope;
  readonly offBrand: boolean;
  readonly clubId: string;
  readonly personalState: AnalyticsLoadState<PersonalAnalyticsResponse>;
}) {
  const { state } = useAppState();
  const auth = useAuth();
  const { window, scope, offBrand, clubId, personalState } = input;
  const globalState = useGlobalFlavorCounts({ window, offBrand, enabled: scope === "global" });
  const personalOffBrand = usePersonalAnalytics({
    window,
    offBrand: true,
    enabled: scope === "personal" && offBrand,
  });
  const activePersonal = offBrand ? personalOffBrand : personalState;
  const top = useMemo(
    () =>
      resolveLeaderboardRows({
        state,
        configured: auth.configured,
        scope,
        window,
        offBrand,
        clubId,
        activePersonal,
        globalState,
      }).slice(0, 8),
    [state, auth.configured, scope, window, offBrand, clubId, activePersonal, globalState],
  );
  const notice = resolveScopeNotice({
    scope,
    configured: auth.configured,
    activePersonal,
    globalState,
  });
  return { showClubSelect: scope === "club" && !auth.configured, top, notice };
}

export function FlavorLeaderboard({
  window,
  personalState = { mode: "preview" },
}: {
  readonly window: TimeWindow;
  readonly personalState?: AnalyticsLoadState<PersonalAnalyticsResponse>;
}) {
  const { state } = useAppState();
  const [scope, setScope] = useState<Scope>("personal");
  const [offBrand, setOffBrand] = useState(false);
  const clubs = myClubs(state);
  const [clubId, setClubId] = useState(() => clubs[0]?.id ?? HOME_CLUB_ID);
  const view = useLeaderboardView({ window, scope, offBrand, clubId, personalState });

  return (
    <section className="card min-w-0 overflow-hidden p-4">
      <LeaderboardHeader offBrand={offBrand} onToggle={() => setOffBrand((v) => !v)} />
      <Segmented options={SCOPES} value={scope} onChange={setScope} />
      {view.showClubSelect && (
        <ClubScopeSelect clubs={clubs} clubId={clubId} onChange={setClubId} />
      )}
      <LeaderboardNotice notice={view.notice} />
      <LeaderboardList rows={view.top} unit={UNIT[scope]} showEmpty={view.notice === null} />
    </section>
  );
}

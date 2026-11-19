"use client";

import { Crown, Globe2, Sparkles, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import type { Club, Flavor, Member, TimeWindow } from "@/types/domain";
import { CanArt } from "@/components/ui/CanArt";
import { Segmented, StarRating } from "@/components/ui/Controls";
import { FLAVORS } from "@/data/flavors";
import type { GlobalFlavorCountsResponse } from "@/domain/analytics";
import type { ClubDexEntry, PersonalDexEntry } from "@/domain/dex";
import { globalRank } from "@/domain/stats";
import { formatCalendarDate, TIME_WINDOW_LABEL } from "@/domain/time";
import { pickGlobalFlavorEntry, type AnalyticsLoadState } from "@/state/analytics-state";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useGlobalFlavorCounts } from "@/state/useAnalytics";

const WINDOWS: readonly { readonly value: TimeWindow; readonly label: string }[] = (
  ["all", "year", "month", "week"] as const
).map((w) => ({ value: w, label: TIME_WINDOW_LABEL[w] }));

function Section({
  icon,
  title,
  children,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-hairline bg-carbon p-4">
      <h3 className="eyebrow mb-3 flex items-center gap-1.5">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function Stat({ label, value }: { readonly label: string; readonly value: ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-ink-faint">{label}</p>
      <div className="metric mt-0.5 text-lg font-bold text-ink">{value}</div>
    </div>
  );
}

export function HeroSpecs({
  flavor,
  accent,
  unlocked,
}: {
  readonly flavor: Flavor;
  readonly accent: string;
  readonly unlocked: boolean;
}) {
  return (
    <div
      className="relative flex items-center gap-5 overflow-hidden rounded-2xl border p-4"
      style={{
        borderColor: `${accent}55`,
        background: `radial-gradient(80% 90% at 20% 50%, ${flavor.color}22, transparent)`,
      }}
    >
      <CanArt
        color={flavor.color}
        accent={flavor.accent}
        locked={!unlocked}
        className="h-32 shrink-0 drop-shadow-2xl"
      />
      <div className="grid flex-1 grid-cols-2 gap-3">
        <Stat label="Volume" value={`${flavor.volumeMl}ml`} />
        <Stat label="Caffeine" value={`${flavor.caffeineMg}mg`} />
        <Stat label="Sugar" value={`${flavor.sugarG}g`} />
        <Stat label="Series" value={<span style={{ color: accent }}>{flavor.series}</span>} />
      </div>
    </div>
  );
}

export function PersonalSection({
  entry,
  timezone,
}: {
  readonly entry: PersonalDexEntry | undefined;
  readonly timezone: string;
}) {
  return (
    <Section icon={<User className="h-3.5 w-3.5" />} title="You">
      {entry === undefined ? (
        <p className="text-sm text-ink-muted">Not in your Dex yet. Log one to unlock it.</p>
      ) : (
        <div className="flex items-end justify-between gap-3">
          <div className="flex gap-5">
            <Stat label="Your Check-Ins" value={`x${entry.count}`} />
            <Stat label="First tasted" value={formatCalendarDate(entry.firstAt, timezone)} />
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-ink-faint">
              {entry.avgRating === null
                ? "Avg rating Unrated"
                : `Avg rating ${entry.avgRating.toFixed(1)}`}
            </p>
            <StarRating value={Math.round(entry.avgRating ?? 0)} size="sm" />
          </div>
        </div>
      )}
    </Section>
  );
}

function ClubStatValue({ icon, text }: { readonly icon: ReactNode; readonly text: string }) {
  return (
    <span className="flex items-center gap-1 font-sans text-sm">
      {icon}
      {text}
    </span>
  );
}

function ClubStatsGrid({
  entry,
  discoverer,
  champion,
}: {
  readonly entry: ClubDexEntry;
  readonly discoverer: Member | undefined;
  readonly champion: Member | undefined;
}) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <Stat label="Club cans" value={entry.count} />
      <Stat
        label="First found"
        value={
          <ClubStatValue
            icon={<Sparkles className="h-3.5 w-3.5 text-volt" />}
            text={discoverer?.displayName ?? ""}
          />
        }
      />
      <Stat
        label="Champion"
        value={
          <ClubStatValue
            icon={<Crown className="h-3.5 w-3.5 fill-series-rehab text-series-rehab" />}
            text={`${champion?.displayName ?? ""} (${entry.championCount})`}
          />
        }
      />
    </div>
  );
}

export function ClubSection({
  club,
  entry,
  discoverer,
  champion,
}: {
  readonly club: Club | undefined;
  readonly entry: ClubDexEntry | undefined;
  readonly discoverer: Member | undefined;
  readonly champion: Member | undefined;
}) {
  return (
    <Section icon={<Users className="h-3.5 w-3.5" />} title={club?.name ?? "Club"}>
      {entry === undefined ? (
        <p className="text-sm text-ink-muted">
          Nobody in this Club has found it yet. Be the first discoverer.
        </p>
      ) : (
        <ClubStatsGrid entry={entry} discoverer={discoverer} champion={champion} />
      )}
    </Section>
  );
}

function resolveGlobalDisplay(input: {
  readonly flavor: Flavor;
  readonly window: TimeWindow;
  readonly globalState: AnalyticsLoadState<GlobalFlavorCountsResponse>;
  readonly state: AppState;
}): { readonly count: number; readonly rankLabel: string } | null {
  if (input.globalState.mode === "preview") {
    const rank = globalRank(FLAVORS, input.flavor.id, {
      window: input.window,
      checkIns: input.state.checkIns,
      baselineIds: input.state.baselineIds,
      nowIso: input.state.nowIso,
    });
    return rank === null ? null : { count: rank.count, rankLabel: `#${rank.rank}` };
  }
  return pickGlobalFlavorEntry({ loadState: input.globalState, flavorId: input.flavor.id });
}

export function GlobalSection({
  flavor,
  window,
  onWindow,
}: {
  readonly flavor: Flavor;
  readonly window: TimeWindow;
  readonly onWindow: (w: TimeWindow) => void;
}) {
  const { state } = useAppState();
  const globalState = useGlobalFlavorCounts({
    window,
    offBrand: flavor.brand !== "monster",
    enabled: true,
  });
  const display = resolveGlobalDisplay({ flavor, window, globalState, state });
  return (
    <Section icon={<Globe2 className="h-3.5 w-3.5" />} title="Global">
      <Segmented options={WINDOWS} value={window} onChange={onWindow} />
      {globalState.mode === "error" && (
        <p role="alert" className="mt-3 text-xs text-status-dispute">
          {globalState.message}
        </p>
      )}
      {globalState.mode === "loading" && (
        <p className="mt-3 text-xs text-ink-muted">Loading global rank...</p>
      )}
      {display !== null && (
        <div className="mt-4 flex items-end justify-between">
          <Stat label="Global cans" value={display.count.toLocaleString("en-US")} />
          <p className="font-display text-4xl font-extrabold leading-none text-volt">
            {display.rankLabel}
          </p>
        </div>
      )}
    </Section>
  );
}

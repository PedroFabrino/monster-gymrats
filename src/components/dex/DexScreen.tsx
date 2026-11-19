"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import type { Club } from "@/types/domain";
import { TopBar } from "@/components/shell/TopBar";
import { Segmented } from "@/components/ui/Controls";
import { HOME_CLUB_ID } from "@/data/mock-data";
import type { PersonalAnalyticsResponse } from "@/domain/analytics";
import { resolveDexCells, type AnalyticsLoadState } from "@/state/analytics-state";
import { useAppState } from "@/state/AppStateProvider";
import { clubDexCells, myDexCells, type DexCellView } from "@/state/dex-selectors";
import { myClubs } from "@/state/selectors";
import { usePersonalAnalytics } from "@/state/useAnalytics";
import { DexBrowser } from "./DexBrowser";
import { FlavorRequestsList } from "./FlavorRequestsList";

type DexMode = "my" | "club" | "requests";

const MODES: readonly { readonly value: DexMode; readonly label: string }[] = [
  { value: "my", label: "My Dex" },
  { value: "club", label: "Club Dex" },
  { value: "requests", label: "Flavor Requests" },
];

function initialClubId(clubs: readonly Club[]): string {
  return clubs.find((c) => c.id === HOME_CLUB_ID)?.id ?? clubs[0]?.id ?? "";
}

function AnalyticsErrorBanner({ message }: { readonly message: string }) {
  return (
    <p
      role="alert"
      className="rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute"
    >
      {message}
    </p>
  );
}

function ClubPicker({
  clubs,
  clubId,
  onChange,
}: {
  readonly clubs: readonly Club[];
  readonly clubId: string;
  readonly onChange: (id: string) => void;
}) {
  return (
    <label className="relative block">
      <span className="sr-only">Choose Club</span>
      <select
        value={clubId}
        onChange={(e) => onChange(e.target.value)}
        className="input appearance-none pr-10 font-semibold"
      >
        {clubs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
    </label>
  );
}

function DexContent({
  mode,
  club,
  myCells,
  clubCells,
  analyticsState,
}: {
  readonly mode: DexMode;
  readonly club: Club | undefined;
  readonly myCells: ReadonlyMap<string, DexCellView>;
  readonly clubCells: ReadonlyMap<string, DexCellView>;
  readonly analyticsState: AnalyticsLoadState<PersonalAnalyticsResponse>;
}) {
  if (mode === "my") {
    const readyData = analyticsState.mode === "ready" ? analyticsState.data : undefined;
    return (
      <DexBrowser
        key="my"
        cells={myCells}
        clubId={null}
        caption="Your Flavor Dex"
        overrideProgress={readyData?.dexProgress}
        seriesProgress={readyData?.seriesProgress}
      />
    );
  }
  if (mode === "requests") return <FlavorRequestsList />;
  if (club === undefined) {
    return (
      <p className="py-10 text-center text-sm text-ink-muted">
        Join a Club to see a shared Flavor Dex.
      </p>
    );
  }
  return (
    <DexBrowser key={club.id} cells={clubCells} clubId={club.id} caption={`${club.name} Dex`} />
  );
}

function useDexScreenState() {
  const { state } = useAppState();
  const [mode, setMode] = useState<DexMode>("my");
  const analyticsState = usePersonalAnalytics({ window: "all", offBrand: false });
  const clubs = myClubs(state);
  const [clubId, setClubId] = useState(() => initialClubId(clubs));
  const previewMode = analyticsState.mode === "preview";
  const club = previewMode ? clubs.find((c) => c.id === clubId) : undefined;
  const myCells = useMemo(
    () => resolveDexCells({ loadState: analyticsState, previewCells: myDexCells(state) }),
    [analyticsState, state],
  );
  const clubCells = useMemo(
    () => (club === undefined ? new Map() : clubDexCells(state, club.id)),
    [state, club],
  );
  return {
    mode,
    setMode,
    clubs,
    clubId,
    setClubId,
    previewMode,
    club,
    myCells,
    clubCells,
    analyticsState,
  };
}

export function DexScreen() {
  const view = useDexScreenState();
  return (
    <>
      <TopBar title="Flavor Dex">
        <div className="mt-3">
          <Segmented options={MODES} value={view.mode} onChange={view.setMode} />
        </div>
      </TopBar>
      <div className="flex flex-col gap-4 px-4 pt-4">
        {view.mode === "my" && view.analyticsState.mode === "error" && (
          <AnalyticsErrorBanner message={view.analyticsState.message} />
        )}
        {view.mode === "club" && view.clubs.length > 0 && view.previewMode && (
          <ClubPicker clubs={view.clubs} clubId={view.clubId} onChange={view.setClubId} />
        )}
        <DexContent
          mode={view.mode}
          club={view.club}
          myCells={view.myCells}
          clubCells={view.clubCells}
          analyticsState={view.analyticsState}
        />
      </div>
    </>
  );
}

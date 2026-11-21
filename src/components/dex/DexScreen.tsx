"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import type { Club } from "@/types/domain";
import { TopBar } from "@/components/shell/TopBar";
import { Segmented } from "@/components/ui/Controls";
import type { PersonalAnalyticsResponse } from "@/domain/analytics";
import type { ClubDetailView } from "@/domain/club";
import { resolveDexCells, type AnalyticsLoadState } from "@/state/analytics-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { activeMemberId, clubDetailToDexCells } from "@/state/clubs-state";
import { myDexCells, type DexCellView } from "@/state/dex-selectors";
import { usePersonalAnalytics } from "@/state/useAnalytics";
import { useClubDetail, useClubsList } from "@/state/useClubs";
import { DexBrowser } from "./DexBrowser";
import { FlavorRequestsList } from "./FlavorRequestsList";

type DexMode = "my" | "club" | "requests";

const MODES: readonly { readonly value: DexMode; readonly label: string }[] = [
  { value: "my", label: "My Dex" },
  { value: "club", label: "Club Dex" },
  { value: "requests", label: "Flavor Requests" },
];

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

function ClubDexContent({
  club,
  clubDetail,
  meId,
}: {
  readonly club: Club | undefined;
  readonly clubDetail: AnalyticsLoadState<ClubDetailView>;
  readonly meId: string;
}) {
  if (club === undefined) {
    return (
      <p className="py-10 text-center text-sm text-ink-muted">
        Join a Club to see a shared Flavor Dex.
      </p>
    );
  }
  const readyClub = clubDetail.mode === "ready" ? clubDetail.data : undefined;
  const cells =
    readyClub === undefined
      ? new Map<string, DexCellView>()
      : clubDetailToDexCells(readyClub, meId);
  return (
    <DexBrowser
      key={club.id}
      cells={cells}
      clubId={club.id}
      caption={`${club.name} Dex`}
      overrideProgress={readyClub?.dexProgress}
      seriesProgress={readyClub?.seriesProgress}
    />
  );
}

function DexContent({
  mode,
  club,
  myCells,
  clubDetail,
  meId,
  analyticsState,
}: {
  readonly mode: DexMode;
  readonly club: Club | undefined;
  readonly myCells: ReadonlyMap<string, DexCellView>;
  readonly clubDetail: AnalyticsLoadState<ClubDetailView>;
  readonly meId: string;
  readonly analyticsState: AnalyticsLoadState<PersonalAnalyticsResponse>;
}) {
  if (mode === "requests") return <FlavorRequestsList />;
  if (mode === "club") return <ClubDexContent club={club} clubDetail={clubDetail} meId={meId} />;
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

function useDexScreenState() {
  const { state } = useAppState();
  const auth = useAuth();
  const [mode, setMode] = useState<DexMode>("my");
  const [selectedClubId, setSelectedClubId] = useState("");
  const analyticsState = usePersonalAnalytics({ window: "all", offBrand: false });
  const clubsState = useClubsList();
  const clubs = clubsState.mode === "ready" ? clubsState.data : [];
  const club = clubs.find((c) => c.id === selectedClubId) ?? clubs[0];
  const clubDetail = useClubDetail(mode === "club" ? (club?.id ?? null) : null, "all");
  const meId = activeMemberId({
    configured: auth.configured,
    authStatus: auth.status,
    userId: auth.user?.id ?? null,
  });
  const myCells = useMemo(
    () => resolveDexCells({ loadState: analyticsState, previewCells: myDexCells(state) }),
    [analyticsState, state],
  );
  return {
    mode,
    setMode,
    clubs,
    club,
    clubId: club?.id ?? "",
    setSelectedClubId,
    clubDetail,
    meId,
    myCells,
    analyticsState,
  };
}

export function DexScreen() {
  const view = useDexScreenState();
  const clubError =
    view.mode === "club" && view.clubDetail.mode === "error" ? view.clubDetail.message : null;
  const myError =
    view.mode === "my" && view.analyticsState.mode === "error" ? view.analyticsState.message : null;
  const err = myError ?? clubError;
  return (
    <>
      <TopBar title="Flavor Dex">
        <div className="mt-3">
          <Segmented options={MODES} value={view.mode} onChange={view.setMode} />
        </div>
      </TopBar>
      <div className="flex flex-col gap-4 px-4 pt-4">
        {err !== null && <AnalyticsErrorBanner message={err} />}
        {view.mode === "club" && view.clubs.length > 0 && (
          <ClubPicker clubs={view.clubs} clubId={view.clubId} onChange={view.setSelectedClubId} />
        )}
        <DexContent
          mode={view.mode}
          club={view.club}
          myCells={view.myCells}
          clubDetail={view.clubDetail}
          meId={view.meId}
          analyticsState={view.analyticsState}
        />
      </div>
    </>
  );
}

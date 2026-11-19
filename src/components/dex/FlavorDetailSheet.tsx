"use client";

import { useMemo, useState } from "react";
import type { Club, Flavor, TimeWindow } from "@/types/domain";
import { Sheet } from "@/components/ui/Sheet";
import { SERIES_ACCENT } from "@/data/flavors";
import { ME_ID } from "@/data/mock-data";
import { clubDex, personalDex, type ClubDexEntry, type PersonalDexEntry } from "@/domain/dex";
import {
  pickPersonalDexEntry,
  resolveDetailClub,
  type AnalyticsLoadState,
} from "@/state/analytics-state";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { CANONICAL_MONSTER_IDS } from "@/state/dex-selectors";
import { clubCheckIns, flavorById, memberById } from "@/state/selectors";
import { usePersonalAnalytics } from "@/state/useAnalytics";
import type { PersonalAnalyticsResponse } from "@/domain/analytics";
import { ClubSection, GlobalSection, HeroSpecs, PersonalSection } from "./FlavorDetailSections";

function SheetErrorBanner({ error }: { readonly error: string | null }) {
  if (error === null) return null;
  return (
    <p
      role="alert"
      className="rounded-xl border border-status-dispute/40 bg-status-dispute/10 px-3 py-2 text-xs text-status-dispute"
    >
      {error}
    </p>
  );
}

function resolveSheetTimezone(input: {
  readonly analyticsState: AnalyticsLoadState<PersonalAnalyticsResponse>;
  readonly configured: boolean;
  readonly profileTz: string | undefined;
  readonly state: AppState;
}): string {
  if (input.analyticsState.mode === "ready") return input.analyticsState.data.timezone;
  const fallback = input.configured ? input.profileTz : memberById(input.state, ME_ID)?.timezone;
  return fallback ?? "UTC";
}

function FlavorDetailBody({
  flavor,
  club,
  mine,
  clubEntry,
  timezone,
  error,
}: {
  readonly flavor: Flavor;
  readonly club: Club | undefined;
  readonly mine: PersonalDexEntry | undefined;
  readonly clubEntry: ClubDexEntry | undefined;
  readonly timezone: string;
  readonly error: string | null;
}) {
  const { state } = useAppState();
  const [window, setWindow] = useState<TimeWindow>("all");
  const accent = SERIES_ACCENT[flavor.series];
  return (
    <div className="flex flex-col gap-4">
      <SheetErrorBanner error={error} />
      <HeroSpecs
        flavor={flavor}
        accent={accent}
        unlocked={mine !== undefined || clubEntry !== undefined}
      />
      <PersonalSection entry={mine} timezone={timezone} />
      {club !== undefined && (
        <ClubSection
          club={club}
          entry={clubEntry}
          discoverer={clubEntry && memberById(state, clubEntry.firstDiscovererId)}
          champion={clubEntry && memberById(state, clubEntry.championId)}
        />
      )}
      <GlobalSection flavor={flavor} window={window} onWindow={setWindow} />
    </div>
  );
}

function useFlavorDetailData(flavorId: string, clubId: string | null) {
  const { state } = useAppState();
  const auth = useAuth();
  const analyticsState = usePersonalAnalytics({ window: "all", offBrand: false });
  const flavor = flavorById(flavorId);
  const timezone = resolveSheetTimezone({
    analyticsState,
    configured: auth.configured,
    profileTz: auth.profile?.timezone,
    state,
  });
  const club = resolveDetailClub({ configured: auth.configured, clubId, clubs: state.clubs });
  const localMine = useMemo(
    () => personalDex(state.checkIns, ME_ID, CANONICAL_MONSTER_IDS).get(flavorId),
    [state.checkIns, flavorId],
  );
  const mine = pickPersonalDexEntry({ loadState: analyticsState, flavorId, localEntry: localMine });
  const clubEntry = useMemo(
    () =>
      club === undefined
        ? undefined
        : clubDex(clubCheckIns(state, club.id), CANONICAL_MONSTER_IDS).get(flavorId),
    [state, club, flavorId],
  );
  const error = analyticsState.mode === "error" ? analyticsState.message : null;
  return { flavor, club, mine, clubEntry, timezone, error };
}

export function FlavorDetailSheet({
  flavorId,
  clubId,
  onClose,
}: {
  readonly flavorId: string;
  readonly clubId: string | null;
  readonly onClose: () => void;
}) {
  const data = useFlavorDetailData(flavorId, clubId);
  if (data.flavor === undefined) return null;
  const unlocked = data.mine !== undefined || data.clubEntry !== undefined;
  return (
    <Sheet
      title={unlocked ? data.flavor.name : "Locked Flavor"}
      subtitle={`${data.flavor.series} Series`}
      onClose={onClose}
      tall
    >
      <FlavorDetailBody
        flavor={data.flavor}
        club={data.club}
        mine={data.mine}
        clubEntry={data.clubEntry}
        timezone={data.timezone}
        error={data.error}
      />
    </Sheet>
  );
}

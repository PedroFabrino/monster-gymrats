"use client";

import { useMemo, useState } from "react";
import type { Club, Flavor, Member, TimeWindow } from "@/types/domain";
import { Sheet } from "@/components/ui/Sheet";
import { SERIES_ACCENT } from "@/data/flavors";
import { HOME_CLUB_ID, ME_ID } from "@/data/mock-data";
import type { PersonalAnalyticsResponse } from "@/domain/analytics";
import type { ClubDetailView } from "@/domain/club";
import { personalDex, type ClubDexEntry, type PersonalDexEntry } from "@/domain/dex";
import { pickPersonalDexEntry, type AnalyticsLoadState } from "@/state/analytics-state";
import type { AppState } from "@/state/app-state";
import { useAppState } from "@/state/AppStateProvider";
import { useAuth } from "@/state/AuthProvider";
import { CANONICAL_MONSTER_IDS } from "@/state/dex-selectors";
import { flavorById, memberById } from "@/state/selectors";
import { usePersonalAnalytics } from "@/state/useAnalytics";
import { useClubDetail } from "@/state/useClubs";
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
  discoverer,
  champion,
  timezone,
  error,
}: {
  readonly flavor: Flavor;
  readonly club: Club | undefined;
  readonly mine: PersonalDexEntry | undefined;
  readonly clubEntry: ClubDexEntry | undefined;
  readonly discoverer: Member | undefined;
  readonly champion: Member | undefined;
  readonly timezone: string;
  readonly error: string | null;
}) {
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
        <ClubSection club={club} entry={clubEntry} discoverer={discoverer} champion={champion} />
      )}
      <GlobalSection flavor={flavor} window={window} onWindow={setWindow} />
    </div>
  );
}

function extractAttribution(detail: ClubDetailView | undefined, flavorId: string) {
  if (detail === undefined) {
    return { club: undefined, clubEntry: undefined, discoverer: undefined, champion: undefined };
  }
  const rawEntry = detail.dexItems.find((i) => i.flavorId === flavorId);
  const clubEntry: ClubDexEntry | undefined =
    rawEntry === undefined
      ? undefined
      : {
          count: rawEntry.count,
          firstDiscovererId: rawEntry.firstDiscovererId,
          firstAt: rawEntry.firstAt,
          championId: rawEntry.championId,
          championCount: rawEntry.championCount,
        };
  const discoverer =
    clubEntry === undefined
      ? undefined
      : detail.members.find((m) => m.id === clubEntry.firstDiscovererId);
  const champion =
    clubEntry === undefined ? undefined : detail.members.find((m) => m.id === clubEntry.championId);
  return { club: detail.club, clubEntry, discoverer, champion };
}

function useFlavorSheetModel(flavorId: string, clubId: string | null) {
  const { state } = useAppState();
  const auth = useAuth();
  const analyticsState = usePersonalAnalytics({ window: "all", offBrand: false });
  const clubDetailState = useClubDetail(auth.configured ? clubId : (clubId ?? HOME_CLUB_ID), "all");
  const flavor = flavorById(flavorId);
  const clubData = extractAttribution(
    clubDetailState.mode === "ready" ? clubDetailState.data : undefined,
    flavorId,
  );
  const timezone = resolveSheetTimezone({
    analyticsState,
    configured: auth.configured,
    profileTz: auth.profile?.timezone,
    state,
  });
  const localMine = useMemo(
    () => personalDex(state.checkIns, ME_ID, CANONICAL_MONSTER_IDS).get(flavorId),
    [state.checkIns, flavorId],
  );
  const mine = pickPersonalDexEntry({ loadState: analyticsState, flavorId, localEntry: localMine });
  const error = analyticsState.mode === "error" ? analyticsState.message : null;
  return { flavor, clubData, timezone, mine, error };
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
  const model = useFlavorSheetModel(flavorId, clubId);
  if (model.flavor === undefined) return null;
  const unlocked = model.mine !== undefined || model.clubData.clubEntry !== undefined;
  return (
    <Sheet
      title={unlocked ? model.flavor.name : "Locked Flavor"}
      subtitle={`${model.flavor.series} Series`}
      onClose={onClose}
      tall
    >
      <FlavorDetailBody
        flavor={model.flavor}
        club={model.clubData.club}
        mine={model.mine}
        clubEntry={model.clubData.clubEntry}
        discoverer={model.clubData.discoverer}
        champion={model.clubData.champion}
        timezone={model.timezone}
        error={model.error}
      />
    </Sheet>
  );
}

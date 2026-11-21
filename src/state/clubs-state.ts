import { FLAVORS } from "@/data/flavors";
import { ME_ID } from "@/data/mock-data";
import {
  assembleClubDetailProjection,
  buildClubInvitePreviewProjection,
  type ClubDetailView,
  type ClubInvitePreview,
} from "@/domain/club";
import type { Club, StoredCheckIn, TimeWindow } from "@/types/domain";
import type { AppState } from "./app-state";
import type { AuthStatus } from "./AuthProvider";
import type { DexCellView } from "./dex-selectors";
import { clubCheckIns } from "./selectors";

export function activeMemberId(input: {
  readonly configured: boolean;
  readonly authStatus: AuthStatus;
  readonly userId: string | null;
}): string {
  if (!input.configured) return ME_ID;
  return input.authStatus === "authenticated" && input.userId !== null ? input.userId : "";
}

export function activeMemberIdOrDemo(input: {
  readonly configured: boolean;
  readonly authStatus: AuthStatus;
  readonly userId: string | null;
}): string {
  return activeMemberId(input) || ME_ID;
}

function checkInToStored(c: AppState["checkIns"][number]): StoredCheckIn {
  return {
    id: c.id,
    memberId: c.memberId,
    brand: c.brand,
    flavorId: c.flavorId ?? "",
    requestedFlavorName: c.requestedFlavorName,
    volumeMl: c.volumeMl,
    rating: c.rating,
    priceCents: c.priceCents,
    caption: c.caption,
    photoPath: null,
    photoSha256: "",
    photoPhash: "",
    exifCapturedAt: c.exifCapturedAt ?? null,
    consumedAt: c.consumedAt,
    postedAt: c.postedAt,
    retroactive: c.retroactive,
    unverified: c.unverified,
    offBrand: c.brand !== "monster",
    status: c.status,
  };
}

export function previewClubDetail(state: AppState, club: Club, window: TimeWindow): ClubDetailView {
  const memberSet = new Set(club.memberIds);
  return assembleClubDetailProjection({
    club,
    members: state.members.filter((m) => memberSet.has(m.id)),
    flavors: FLAVORS,
    checkIns: clubCheckIns(state, club.id).map(checkInToStored),
    window,
    nowIso: state.nowIso,
  });
}

export function previewInviteFromState(state: AppState, code: string): ClubInvitePreview | null {
  const needle = code.trim().toLowerCase();
  const club = state.clubs.find((c) => c.inviteCode.toLowerCase() === needle);
  if (club === undefined) return null;
  const owner = state.members.find((m) => m.id === club.adminIds[0]) ?? null;
  return buildClubInvitePreviewProjection({
    club,
    checkIns: clubCheckIns(state, club.id),
    flavors: FLAVORS,
    owner,
  });
}

export function clubDetailToDexCells(
  detail: ClubDetailView,
  memberId: string,
): ReadonlyMap<string, DexCellView> {
  return new Map(
    detail.dexItems.map((item) => [
      item.flavorId,
      { count: item.count, crowned: item.championId === memberId },
    ]),
  );
}

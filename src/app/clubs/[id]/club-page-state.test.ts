import { describe, expect, it } from "vitest";
import type { Club } from "@/types/domain";
import type { ClubDetailView } from "@/domain/club";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import { resolveClubPage, SIGN_IN_NEEDED_MESSAGE } from "./club-page-state";

const listed = { id: "listed" } as Club;
const fromDetail = { id: "detail" } as Club;
const ready: AnalyticsLoadState<ClubDetailView> = {
  mode: "ready",
  data: { club: fromDetail } as ClubDetailView,
};

describe("resolveClubPage", () => {
  it("shows a listed Club while detail is loading", () => {
    expect(resolveClubPage({ listed, detailState: { mode: "loading" } })).toEqual({
      kind: "view",
      club: listed,
    });
  });
  it("shows a listed Club even when detail errored", () => {
    const detailState: AnalyticsLoadState<ClubDetailView> = { mode: "error", message: "boom" };
    expect(resolveClubPage({ listed, detailState })).toEqual({ kind: "view", club: listed });
  });
  it("uses the detail Club when not listed and detail is ready", () => {
    expect(resolveClubPage({ listed: undefined, detailState: ready })).toEqual({
      kind: "view",
      club: fromDetail,
    });
  });
  it("is loading when not listed and detail is loading", () => {
    expect(resolveClubPage({ listed: undefined, detailState: { mode: "loading" } })).toEqual({
      kind: "loading",
    });
  });
  it("is not found with the message when not listed and detail errored", () => {
    const detailState: AnalyticsLoadState<ClubDetailView> = { mode: "error", message: "boom" };
    expect(resolveClubPage({ listed: undefined, detailState })).toEqual({
      kind: "not_found",
      message: "boom",
    });
  });
  it("asks to sign in when unauthenticated", () => {
    expect(
      resolveClubPage({ listed: undefined, detailState: { mode: "unauthenticated" } }),
    ).toEqual({ kind: "not_found", message: SIGN_IN_NEEDED_MESSAGE });
  });
});

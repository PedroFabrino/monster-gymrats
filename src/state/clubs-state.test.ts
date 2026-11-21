import { describe, expect, it } from "vitest";
import { ME_ID } from "@/data/mock-data";
import { createInitialState } from "./app-state";
import {
  activeMemberId,
  clubDetailToDexCells,
  previewClubDetail,
  previewInviteFromState,
} from "./clubs-state";

const INITIAL = createInitialState();

describe("clubs state helpers", () => {
  it("resolves active Member ID without mixing preview/live state", () => {
    expect(activeMemberId({ configured: false, authStatus: "unconfigured", userId: null })).toBe(
      ME_ID,
    );
    expect(activeMemberId({ configured: true, authStatus: "unauthenticated", userId: null })).toBe(
      "",
    );
    expect(
      activeMemberId({ configured: true, authStatus: "authenticated", userId: "uuid-99" }),
    ).toBe("uuid-99");
  });

  it("computes preview Club detail rankings, Flavor Champion crowns, discoverers, and invite card", () => {
    const club = INITIAL.clubs[0];
    if (club === undefined) throw new Error("Missing seed club");
    const detail = previewClubDetail(INITIAL, club, "month");
    expect(detail.flavorCounts[0]?.championMemberId).not.toBeNull();
    expect(detail.dexItems.length).toBeGreaterThan(0);
    expect(detail.leaderboard.some((m) => m.crowns > 0)).toBe(true);

    const cells = clubDetailToDexCells(detail, ME_ID);
    expect(cells.size).toBe(detail.dexItems.length);

    const preview = previewInviteFromState(INITIAL, club.inviteCode.toLowerCase());
    expect(preview).toMatchObject({
      id: club.id,
      name: club.name,
      memberCount: club.memberIds.length,
      photoMandatory: true,
    });
    expect(previewInviteFromState(INITIAL, "DOES-NOT-EXIST")).toBeNull();
  });
});

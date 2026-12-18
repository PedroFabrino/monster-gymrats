import type { Club } from "@/types/domain";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import type { ClubDetailView } from "@/domain/club";

export type ClubPageState =
  | { readonly kind: "view"; readonly club: Club }
  | { readonly kind: "loading" }
  | { readonly kind: "not_found"; readonly message: string };

export const SIGN_IN_NEEDED_MESSAGE = "Sign in to view this Club or check your invite link.";

/** A listed Club proves membership, so a slow or failed detail fetch never hides it. */
export function resolveClubPage(input: {
  readonly listed: Club | undefined;
  readonly detailState: AnalyticsLoadState<ClubDetailView>;
}): ClubPageState {
  const { listed, detailState } = input;
  if (listed !== undefined) return { kind: "view", club: listed };
  if (detailState.mode === "ready") return { kind: "view", club: detailState.data.club };
  if (detailState.mode === "loading") return { kind: "loading" };
  if (detailState.mode === "error") return { kind: "not_found", message: detailState.message };
  return { kind: "not_found", message: SIGN_IN_NEEDED_MESSAGE };
}

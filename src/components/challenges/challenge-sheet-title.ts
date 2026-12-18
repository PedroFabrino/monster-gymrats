import type { Challenge } from "@/types/domain";

export interface SheetTitleInput {
  readonly mode: string;
  /** Challenge from the loaded detail, when ready. */
  readonly challenge: Challenge | null;
  /** Challenge the opener already knew, used while loading. */
  readonly preview: Challenge | undefined;
  readonly clubs: readonly { readonly id: string; readonly name: string }[];
}

export function buildSheetTitle(input: SheetTitleInput): {
  readonly title: string;
  readonly subtitle: string;
} {
  const known = input.mode === "ready" ? input.challenge : (input.preview ?? null);
  if (known === null || (input.mode !== "ready" && input.mode !== "loading")) {
    return {
      title: "Challenge",
      subtitle: input.mode === "loading" ? "Loading..." : "Unavailable",
    };
  }
  if (known.scope === "community") {
    return { title: known.name, subtitle: "Community Challenge" };
  }
  const club = input.clubs.find((c) => c.id === known.clubId);
  return { title: known.name, subtitle: `${club?.name ?? "Club"} Challenge` };
}

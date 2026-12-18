export const TAB_HREFS: readonly string[] = ["/clubs", "/challenges", "/dex", "/stats"];

export type WipeDirection = "right" | "left" | "none";
export type WipeRole = "leaving" | "entering";

export interface WipeSpec {
  readonly role: WipeRole;
  readonly direction: WipeDirection;
}

export interface WipeKeyframes {
  readonly from: string;
  readonly to: string;
}

export const WIPE_EASING = "cubic-bezier(0.22,1,0.36,1)";
export const LEAVING_MS = 220;
export const ENTERING_MS = 240;
export const ENTERING_DELAY_MS = 110;

const VISIBLE = "inset(0 0 0 0)";
/** Fully clipped resting state of an inactive tab's volt layer. */
export const HIDDEN_CLIP = "inset(0 100% 0 0)";

export function tabIndexForPath(pathname: string): number | null {
  const idx = TAB_HREFS.findIndex((href) => pathname.startsWith(href));
  return idx === -1 ? null : idx;
}

export function wipeDirection(prevIdx: number | null, nextIdx: number | null): WipeDirection {
  if (prevIdx === null || nextIdx === null || prevIdx === nextIdx) return "none";
  return nextIdx > prevIdx ? "right" : "left";
}

export function restingClip(active: boolean): string {
  return active ? VISIBLE : HIDDEN_CLIP;
}

export function wipeKeyframes(spec: WipeSpec): WipeKeyframes | null {
  const { role, direction } = spec;
  if (direction === "none") return null;
  if (role === "leaving") {
    return {
      from: VISIBLE,
      to: direction === "right" ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)",
    };
  }
  return {
    from: direction === "right" ? "inset(0 100% 0 0)" : "inset(0 0 0 100%)",
    to: VISIBLE,
  };
}

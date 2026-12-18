import { animateElement, prefersReducedMotion } from "@/components/ui/motion";
import {
  CARD_RADIUS_PX,
  COLLAPSE_MS,
  VOID_COLOR,
  clipInset,
  overlayScrollTop,
  collapseKeyframes,
} from "./club-transition";
import type { ClubTransitionRecord } from "./ClubTransitionProvider";

const SAFETY_MS = 1000;
const OVERLAY_Z = 25;

function buildOverlay(root: HTMLElement, main: HTMLElement): HTMLElement | null {
  const clone = root.cloneNode(true);
  const host = main.parentElement;
  if (!(clone instanceof HTMLElement) || host === null) return null;
  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("inert", "");
  overlay.dataset.clubCollapseOverlay = "";
  Object.assign(overlay.style, {
    position: "absolute",
    inset: "0",
    overflow: "hidden",
    background: VOID_COLOR,
    pointerEvents: "none",
    zIndex: String(OVERLAY_Z),
  });
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  overlay.appendChild(clone);
  host.appendChild(overlay);
  overlay.style.paddingBottom = getComputedStyle(main).paddingBottom;
  overlay.scrollTop = overlayScrollTop({
    mainScrollTop: main.scrollTop,
    rootOffsetTop: root.offsetTop,
  });
  return overlay;
}

/**
 * Starts the collapse-into-card overlay. Returns false (caller navigates normally) when the
 * overlay cannot be built or motion is disabled; the caller must then not preventDefault.
 */
export function startCollapse(root: HTMLElement, record: ClubTransitionRecord): boolean {
  const main = root.closest("main");
  if (main === null || main.parentElement === null || prefersReducedMotion()) return false;
  if (typeof root.animate !== "function") return false;
  const overlay = buildOverlay(root, main);
  if (overlay === null) return false;
  const frame = { x: 0, y: 0, width: main.clientWidth, height: main.clientHeight };
  const clip = clipInset(record.cardRect, frame, CARD_RADIUS_PX);
  const prevVisibility = root.style.visibility;
  root.style.visibility = "hidden";
  const remove = () => {
    overlay.remove();
    if (root.isConnected) root.style.visibility = prevVisibility;
  };
  const animation = animateElement(overlay, collapseKeyframes(clip), {
    duration: COLLAPSE_MS,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: "forwards",
  });
  if (animation === null) {
    remove();
    return false;
  }
  animation.addEventListener("finish", remove);
  animation.addEventListener("cancel", remove);
  window.setTimeout(remove, SAFETY_MS);
  return true;
}

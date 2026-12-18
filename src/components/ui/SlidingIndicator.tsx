import { SLIDE_EASING, slotIndicatorStyle } from "./sliding-indicator";

/** Equal-slot highlight that slides under the buttons of a padded (p-1) relative container. */
export function SlidingIndicator({
  index,
  count,
}: {
  readonly index: number;
  readonly count: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ ...slotIndicatorStyle(index, count), transitionTimingFunction: SLIDE_EASING }}
      className="pointer-events-none absolute inset-y-1 left-1 rounded-lg bg-graphite shadow transition-[transform,opacity] duration-[260ms] motion-reduce:transition-none"
    />
  );
}

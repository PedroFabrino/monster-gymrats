"use client";

import { Crown, Flame, Sparkles } from "lucide-react";
import { Wordmark } from "@/components/shell/TopBar";
import { CanArt } from "@/components/ui/CanArt";
import type { RecapCrownHighlight, RecapFlavorHighlight, WrappedRecapCard } from "@/domain/recap";

function TopFlavorsSection({ top }: { readonly top: readonly RecapFlavorHighlight[] }) {
  if (top.length === 0) {
    return (
      <p className="mt-4 text-xs text-ink-faint">No canonical Monster cans logged in window.</p>
    );
  }
  return (
    <ol className="mt-4 flex flex-col gap-2">
      {top.map((item, idx) => (
        <li key={item.flavorId} className="flex items-center gap-3">
          <span className="metric w-4 text-sm font-bold text-ink-faint">{idx + 1}</span>
          <CanArt color={item.color} accent={item.accent} className="h-8" />
          <span className="flex-1 truncate text-sm font-semibold">{item.name}</span>
          <span className="metric text-xs text-ink-muted">x{item.count}</span>
        </li>
      ))}
    </ol>
  );
}

function WrappedMetricsGrid({ card }: { readonly card: WrappedRecapCard }) {
  return (
    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric text-lg font-bold">{card.dexProgress.pct}%</p>
        <p className="text-[10px] uppercase text-ink-faint">Flavor Dex</p>
      </div>
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric flex items-center justify-center gap-1 text-lg font-bold">
          <Flame className="h-4 w-4 text-volt" />
          {card.streakLongest}d
        </p>
        <p className="text-[10px] uppercase text-ink-faint">Best Streak</p>
      </div>
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric flex items-center justify-center gap-1 text-lg font-bold">
          <Crown className="h-4 w-4 fill-series-rehab text-series-rehab" />
          {card.crownsCount}
        </p>
        <p className="text-[10px] uppercase text-ink-faint">Crowns</p>
      </div>
    </div>
  );
}

function UnlockAndCrownHighlights({
  newCount,
  unlockNames,
  crowns,
}: {
  readonly newCount: number;
  readonly unlockNames: readonly string[];
  readonly crowns: readonly RecapCrownHighlight[];
}) {
  if (newCount === 0 && crowns.length === 0) return null;
  return (
    <div className="mt-4 flex flex-col gap-1.5 border-t border-white/10 pt-3 text-xs">
      {newCount > 0 && (
        <p className="flex items-center gap-1.5 text-volt">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            +{newCount} new Flavor Dex unlock{newCount === 1 ? "" : "s"}:{" "}
            {unlockNames.slice(0, 3).join(", ")}
          </span>
        </p>
      )}
      {crowns.slice(0, 2).map((c, idx) => (
        <p
          key={`${c.clubName}-${c.flavorId}-${idx}`}
          className="flex items-center gap-1.5 text-series-rehab"
        >
          <Crown className="h-3.5 w-3.5 shrink-0 fill-current" />
          <span className="truncate">
            {c.flavorName} Champion ({c.holderName} • x{c.count})
          </span>
        </p>
      ))}
    </div>
  );
}

/** Renders the visual Personal or Club Wrapped summary poster card. */
export function WrappedPosterCard({ card }: { readonly card: WrappedRecapCard }) {
  return (
    <div className="claw-bg relative overflow-hidden rounded-3xl border border-volt/40 bg-gradient-to-br from-[#16220A] via-carbon to-void p-5">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-volt/20 blur-3xl" />
      <div className="flex items-center justify-between gap-2">
        <Wordmark />
        <span className="rounded-full border border-volt/30 bg-volt/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-volt">
          {card.periodLabel}
        </span>
      </div>
      <p className="mt-4 text-sm text-ink-muted">
        {card.subjectName} <span className="text-ink-faint">• {card.subtitle}</span>
      </p>
      <p className="metric font-display text-6xl font-extrabold leading-none text-volt">
        {card.totalCans}
      </p>
      <p className="text-sm text-ink-muted">
        cans logged ({card.monsterCans} Monster
        {card.streakLeaderName !== null && card.scope === "club"
          ? ` • Top streak: ${card.streakLeaderName}`
          : ""}
        )
      </p>
      <TopFlavorsSection top={card.topFlavors} />
      <WrappedMetricsGrid card={card} />
      <UnlockAndCrownHighlights
        newCount={card.newDexUnlocksCount}
        unlockNames={card.newDexUnlockNames}
        crowns={card.crowns}
      />
    </div>
  );
}

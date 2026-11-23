"use client";

import { Crown, Download, Flame, Share2, Sparkles, Trophy } from "lucide-react";
import { renderChallengeRecapCardPng } from "@/components/recaps/recap-card-canvas";
import { useRecapExporter, type RecapExportConfig } from "@/components/recaps/useRecapExporter";
import { CanArt } from "@/components/ui/CanArt";
import { Sheet } from "@/components/ui/Sheet";
import type { ChallengeRecapCard } from "@/domain/challenge-recap";
import { formatDateRange } from "@/domain/time";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import { useChallengeRecap } from "@/state/useRecaps";
import { useChallengeCompletionDispatch } from "./useChallengeCompletionDispatch";

function ChallengeRecapPoster({ card }: { readonly card: ChallengeRecapCard }) {
  return (
    <div className="claw-bg relative overflow-hidden rounded-3xl border border-volt/40 bg-gradient-to-br from-[#16220A] via-carbon to-void p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow text-volt">
          {card.completed ? "Challenge Completed" : "Challenge Live Recap"}
        </span>
        <span className="metric text-[11px] text-ink-faint">
          {formatDateRange(card.challenge.startsAt, card.challenge.endsAt)}
        </span>
      </div>
      <h3 className="mt-2 font-display text-3xl font-extrabold uppercase leading-tight">
        {card.challenge.name}
      </h3>
      {card.winner !== null ? (
        <div className="mt-3 flex items-center gap-2 rounded-2xl border border-series-rehab/30 bg-series-rehab/10 px-3 py-2.5">
          <Trophy className="h-5 w-5 shrink-0 text-series-rehab" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-series-rehab">
              #1 {card.winner.displayName} • {card.winner.points} pts
            </p>
            <p className="text-[11px] text-ink-muted">
              {card.winner.cans} cans • {card.winner.unlockedFlavors} Flavors
              {card.topClubWinner !== null ? ` • Top Club: ${card.topClubWinner.name}` : ""}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">No Check-Ins logged in this Challenge yet.</p>
      )}
      <RecapMetricsRow card={card} />
      <RecapFlavorsAndCrowns card={card} />
    </div>
  );
}

function RecapMetricsRow({ card }: { readonly card: ChallengeRecapCard }) {
  return (
    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric text-lg font-bold text-volt">{card.totalCans}</p>
        <p className="text-[10px] uppercase text-ink-faint">Total Cans</p>
      </div>
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric flex items-center justify-center gap-1 text-lg font-bold">
          <Sparkles className="h-4 w-4 text-series-ultra" />
          {card.newDexUnlocksCount}
        </p>
        <p className="text-[10px] uppercase text-ink-faint">Dex Unlocks</p>
      </div>
      <div className="rounded-xl bg-void/60 p-2">
        <p className="metric flex items-center justify-center gap-1 text-lg font-bold">
          <Flame className="h-4 w-4 text-volt" />
          {card.bestStreakDays}d
        </p>
        <p className="text-[10px] uppercase text-ink-faint">Top Streak</p>
      </div>
    </div>
  );
}

function RecapFlavorsAndCrowns({ card }: { readonly card: ChallengeRecapCard }) {
  return (
    <div className="mt-4 flex flex-col gap-3">
      {card.topFlavors.length > 0 && (
        <ol className="flex flex-col gap-1.5">
          {card.topFlavors.map((f, idx) => (
            <li key={f.flavorId} className="flex items-center gap-2.5 text-sm">
              <span className="metric w-4 text-xs font-bold text-ink-faint">{idx + 1}</span>
              <CanArt color={f.color} accent={f.accent} className="h-7" />
              <span className="flex-1 truncate font-semibold">{f.name}</span>
              <span className="metric text-xs text-ink-muted">x{f.count}</span>
            </li>
          ))}
        </ol>
      )}
      {card.flavorChampions.length > 0 && (
        <div className="border-t border-white/10 pt-2.5 text-xs">
          {card.flavorChampions.slice(0, 3).map((ch) => (
            <p key={ch.flavorId} className="flex items-center gap-1.5 text-series-rehab">
              <Crown className="h-3.5 w-3.5 shrink-0 fill-current" />
              <span className="truncate">
                {ch.flavorName}: {ch.displayName} (x{ch.count})
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function toChallengeExportConfig(card: ChallengeRecapCard | null): RecapExportConfig | null {
  if (card === null) return null;
  return {
    renderBlob: () => renderChallengeRecapCardPng(card),
    filename: `challenge-recap-${card.challenge.id}.png`,
    title: `${card.challenge.name} Recap`,
    text: card.shareText,
    shareToast: "Shared Challenge recap!",
    copyToast: "Challenge recap copied to clipboard",
    downloadToast: "Challenge recap PNG downloaded",
  };
}

function ChallengeRecapFooter(input: {
  readonly disabled: boolean;
  readonly busy: boolean;
  readonly onShare: () => void;
  readonly onDownload: () => void;
}) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className="btn-primary flex-1"
        disabled={input.disabled}
        onClick={input.onShare}
      >
        <Share2 className="h-4 w-4" /> {input.busy ? "Preparing..." : "Share Recap Card"}
      </button>
      <button
        type="button"
        aria-label="Save Challenge Recap PNG"
        className="btn-ghost shrink-0 px-3"
        disabled={input.disabled}
        onClick={input.onDownload}
      >
        <Download className="h-4 w-4" />
      </button>
    </div>
  );
}

function ChallengeRecapBody(input: {
  readonly mode: AnalyticsLoadState<unknown>["mode"];
  readonly errorMessage: string | null;
  readonly card: ChallengeRecapCard | null;
}) {
  if (input.mode === "unauthenticated") {
    return (
      <p className="py-10 text-center text-sm text-ink-muted">
        Sign in to view this Challenge Recap card.
      </p>
    );
  }
  if (input.mode === "loading") {
    return <p className="py-10 text-center text-sm text-ink-muted">Loading Challenge recap...</p>;
  }
  if (input.mode === "error") {
    return (
      <p role="alert" className="py-6 text-center text-xs text-status-dispute">
        {input.errorMessage ?? "Failed to load Challenge recap"}
      </p>
    );
  }
  return input.card === null ? null : <ChallengeRecapPoster card={input.card} />;
}

/** Displays a shareable visual Challenge Recap card with podium, unlocks, streak, and crowns. */
export function ChallengeRecapSheet({
  challengeId,
  onClose,
}: {
  readonly challengeId: string;
  readonly onClose: () => void;
}) {
  const recapState = useChallengeRecap(challengeId);
  const card = recapState.mode === "ready" ? recapState.data : null;
  useChallengeCompletionDispatch({
    challengeId,
    completed: card?.completed === true,
    showErrorToast: card?.challenge.joined === true,
  });
  const exporter = useRecapExporter(toChallengeExportConfig(card));
  const footer = (
    <ChallengeRecapFooter
      disabled={card === null || exporter.busy}
      busy={exporter.busy}
      onShare={() => void exporter.share()}
      onDownload={() => void exporter.download()}
    />
  );
  return (
    <Sheet
      title="Challenge Recap"
      subtitle={card?.challenge.name ?? "Summary card"}
      onClose={onClose}
      footer={footer}
      tall
    >
      <ChallengeRecapBody
        mode={recapState.mode}
        errorMessage={recapState.mode === "error" ? recapState.message : null}
        card={card}
      />
    </Sheet>
  );
}

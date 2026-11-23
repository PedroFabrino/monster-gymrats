"use client";

import { Download, Share2 } from "lucide-react";
import { useState } from "react";
import { renderWrappedCardPng } from "@/components/recaps/recap-card-canvas";
import { useRecapExporter, type RecapExportConfig } from "@/components/recaps/useRecapExporter";
import { WrappedPosterCard } from "@/components/recaps/WrappedPosterCard";
import { Segmented } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Sheet";
import type { WrappedPeriod, WrappedRecapCard, WrappedScope } from "@/domain/recap";
import type { AnalyticsLoadState } from "@/state/analytics-state";
import { useClubsList } from "@/state/useClubs";
import { useWrappedRecap } from "@/state/useRecaps";
import type { Club } from "@/types/domain";

const PERIODS: readonly { readonly value: WrappedPeriod; readonly label: string }[] = [
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "all", label: "All-Time" },
];

function ScopeSelector({
  scope,
  clubs,
  clubId,
  onSelectPersonal,
  onSelectClub,
}: {
  readonly scope: WrappedScope;
  readonly clubs: readonly Club[];
  readonly clubId: string | null;
  readonly onSelectPersonal: () => void;
  readonly onSelectClub: (id: string) => void;
}) {
  if (clubs.length === 0) return null;
  return (
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
      <button
        type="button"
        onClick={onSelectPersonal}
        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${scope === "personal" ? "bg-volt text-void" : "bg-carbon text-ink-muted"}`}
      >
        Personal
      </button>
      {clubs.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onSelectClub(c.id)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${scope === "club" && clubId === c.id ? "bg-volt text-void" : "bg-carbon text-ink-muted"}`}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}

function WrappedShareFooter({
  card,
  busy,
  onShare,
  onDownload,
}: {
  readonly card: WrappedRecapCard | null;
  readonly busy: boolean;
  readonly onShare: () => void;
  readonly onDownload: () => void;
}) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className="btn-primary flex-1"
        disabled={card === null || busy}
        onClick={onShare}
      >
        <Share2 className="h-4 w-4" /> {busy ? "Preparing..." : "Share Recap Card"}
      </button>
      <button
        type="button"
        aria-label="Save PNG"
        className="btn-ghost shrink-0 px-3"
        disabled={card === null || busy}
        onClick={onDownload}
      >
        <Download className="h-4 w-4" />
      </button>
    </div>
  );
}

function toWrappedExportConfig(card: WrappedRecapCard | null): RecapExportConfig | null {
  if (card === null) return null;
  return {
    renderBlob: () => renderWrappedCardPng(card),
    filename: `monster-rats-wrapped-${card.scope}-${card.period}.png`,
    title: `${card.subjectName} — Monster Rats ${card.periodLabel} Wrapped`,
    text: card.shareText,
    shareToast: "Shared recap card!",
    copyToast: "Recap summary copied to clipboard",
    downloadToast: "Wrapped card PNG downloaded",
  };
}

function WrappedSheetBody(input: {
  readonly mode: AnalyticsLoadState<unknown>["mode"];
  readonly errorMessage: string | null;
  readonly card: WrappedRecapCard | null;
}) {
  if (input.mode === "unauthenticated") {
    return (
      <p className="py-10 text-center text-sm text-ink-muted">
        Sign in to view your Wrapped summary card.
      </p>
    );
  }
  if (input.mode === "loading") {
    return <p className="py-10 text-center text-sm text-ink-muted">Building Wrapped card...</p>;
  }
  if (input.mode === "error") {
    return (
      <p role="alert" className="text-xs text-status-dispute">
        {input.errorMessage ?? "Failed to load Wrapped recap"}
      </p>
    );
  }
  return input.card === null ? null : <WrappedPosterCard card={input.card} />;
}

function useWrappedSheetModel(initialClubId: string | null, initialPeriod: WrappedPeriod) {
  const [period, setPeriod] = useState<WrappedPeriod>(initialPeriod);
  const [scope, setScope] = useState<WrappedScope>(initialClubId !== null ? "club" : "personal");
  const [clubId, setClubId] = useState<string | null>(initialClubId);
  const clubsState = useClubsList();
  const clubs = clubsState.mode === "ready" ? clubsState.data : [];
  const recapState = useWrappedRecap({ scope, period, clubId });
  const card = recapState.mode === "ready" ? recapState.data : null;
  const exporter = useRecapExporter(toWrappedExportConfig(card));
  return {
    period,
    setPeriod,
    scope,
    setScope,
    clubId,
    setClubId,
    clubs,
    recapState,
    card,
    exporter,
  };
}

function WrappedSheetContent({
  model,
}: {
  readonly model: ReturnType<typeof useWrappedSheetModel>;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Segmented options={PERIODS} value={model.period} onChange={model.setPeriod} />
      <ScopeSelector
        scope={model.scope}
        clubs={model.clubs}
        clubId={model.clubId}
        onSelectPersonal={() => model.setScope("personal")}
        onSelectClub={(id) => {
          model.setClubId(id);
          model.setScope("club");
        }}
      />
      <WrappedSheetBody
        mode={model.recapState.mode}
        errorMessage={model.recapState.mode === "error" ? model.recapState.message : null}
        card={model.card}
      />
    </div>
  );
}

/** Displays Personal and Club Monthly/Yearly/All-Time Wrapped summary cards with PNG export. */
export function WrappedSheet({
  initialClubId = null,
  initialPeriod = "month",
  onClose,
}: {
  readonly initialClubId?: string | null | undefined;
  readonly initialPeriod?: WrappedPeriod | undefined;
  readonly onClose: () => void;
}) {
  const m = useWrappedSheetModel(initialClubId, initialPeriod);
  const footer = (
    <WrappedShareFooter
      card={m.card}
      busy={m.exporter.busy}
      onShare={() => void m.exporter.share()}
      onDownload={() => void m.exporter.download()}
    />
  );

  return (
    <Sheet
      title="Wrapped"
      subtitle={m.scope === "club" ? "Club summary recap card" : "Personal summary recap card"}
      onClose={onClose}
      footer={footer}
      tall
    >
      <WrappedSheetContent model={m} />
    </Sheet>
  );
}

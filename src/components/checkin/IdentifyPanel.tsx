"use client";

import { CheckCircle2, HelpCircle } from "lucide-react";
import { useState } from "react";
import type { Flavor } from "@/types/domain";
import { BadgeChip } from "@/components/ui/BadgeChip";
import { CanArt } from "@/components/ui/CanArt";
import { lookupBarcode, type VisionCandidate } from "@/domain/vision";
import { BarcodeScanner } from "./BarcodeScanner";
import { CatalogSearch, RequestForm } from "./IdentifyExtras";
import { withFlavor, type CheckInDraft } from "./draft";

interface PanelProps {
  readonly draft: CheckInDraft;
  readonly catalog: readonly Flavor[];
  readonly onChange: (draft: CheckInDraft) => void;
}

function findFlavorIn(catalog: readonly Flavor[], id: string | null): Flavor | undefined {
  return id === null ? undefined : catalog.find((f) => f.id === id);
}

function MatchStatusText({
  draft,
  flavor,
  barcodeFound,
}: {
  readonly draft: CheckInDraft;
  readonly flavor: Flavor | undefined;
  readonly barcodeFound: boolean;
}) {
  const { result } = draft;
  if (barcodeFound) {
    return <p className="text-sm font-bold text-status-verified">Barcode matched</p>;
  }
  if (result.kind === "match" && flavor?.id === result.flavorId) {
    return (
      <p className="metric flex items-center gap-1 text-sm font-bold text-status-verified">
        <CheckCircle2 className="h-4 w-4" />
        {Math.round(result.confidence * 100)}% Match
      </p>
    );
  }
  if (result.kind === "low_confidence") {
    return (
      <p className="text-sm font-bold text-status-unverified">
        Low confidence. Confirm flavor or scan barcode.
      </p>
    );
  }
  if (result.kind === "invalid" && draft.flavorId === null) {
    return (
      <p className="text-sm font-bold text-status-unverified">
        Couldn&apos;t read this can. Pick the flavor or enter it below.
      </p>
    );
  }
  if (result.kind === "not_in_catalog" && draft.flavorId === null) {
    return <p className="text-sm font-bold text-series-reserve">Not in the catalog yet</p>;
  }
  return null;
}

function CandidateChips({
  candidates,
  catalog,
  selectedId,
  onSelect,
}: {
  readonly candidates: readonly VisionCandidate[];
  readonly catalog: readonly Flavor[];
  readonly selectedId: string | null;
  readonly onSelect: (flavor: Flavor) => void;
}) {
  if (candidates.length === 0) return null;
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto">
      {candidates.map((c) => {
        const f = findFlavorIn(catalog, c.flavorId);
        if (f === undefined) return null;
        const active = selectedId === f.id;
        return (
          <button
            key={c.flavorId}
            type="button"
            onClick={() => onSelect(f)}
            className={`press shrink-0 rounded-full border px-3 py-1.5 text-xs ${active ? "border-volt bg-volt/10 text-volt" : "border-hairline text-ink-muted"}`}
          >
            {f.name}{" "}
            <span className="metric text-ink-faint">{Math.round(c.confidence * 100)}%</span>
          </button>
        );
      })}
    </div>
  );
}

function ResultHeader({
  draft,
  flavor,
  barcodeFound,
}: {
  readonly draft: CheckInDraft;
  readonly flavor: Flavor | undefined;
  readonly barcodeFound: boolean;
}) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-hairline bg-carbon p-3">
      {flavor !== undefined ? (
        <CanArt color={flavor.color} accent={flavor.accent} className="h-20 shrink-0" />
      ) : (
        <HelpCircle className="h-12 w-12 shrink-0 text-ink-faint" />
      )}
      <div className="min-w-0 flex-1">
        <MatchStatusText draft={draft} flavor={flavor} barcodeFound={barcodeFound} />
        <p className="truncate font-display text-xl font-bold uppercase">
          {flavor?.name ?? draft.request?.name ?? "Pick a flavor"}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {draft.brand !== "monster" && <BadgeChip kind="offbrand">Off-Brand</BadgeChip>}
          {draft.unverified && <BadgeChip kind="unverified">⚠️ Unverified Can</BadgeChip>}
        </div>
      </div>
    </div>
  );
}

function ResultCard({ draft, catalog, onChange }: PanelProps) {
  const [barcodeStatus, setBarcodeStatus] = useState<"idle" | "found" | "missing">("idle");
  const { result } = draft;
  const flavor = findFlavorIn(catalog, draft.flavorId);
  const candidates =
    result.kind === "match"
      ? result.runnersUp
      : result.kind === "low_confidence"
        ? result.candidates
        : [];
  const presetBarcode = draft.preset.barcode;
  const tryPresetBarcode =
    draft.uploadedPhoto === null && presetBarcode !== null && barcodeStatus === "idle"
      ? () => {
          const found = lookupBarcode(presetBarcode, catalog);
          setBarcodeStatus(found === null ? "missing" : "found");
          if (found !== null) onChange({ ...withFlavor(draft, found), unverified: false });
        }
      : null;

  return (
    <div className="flex flex-col gap-3">
      <ResultHeader draft={draft} flavor={flavor} barcodeFound={barcodeStatus === "found"} />
      <CandidateChips
        candidates={candidates}
        catalog={catalog}
        selectedId={draft.flavorId}
        onSelect={(f) => onChange(withFlavor(draft, f))}
      />
      {barcodeStatus !== "found" && (
        <BarcodeScanner
          onFlavorResolved={(found) => onChange({ ...withFlavor(draft, found), unverified: false })}
          onStatusChange={setBarcodeStatus}
          onTryPresetBarcode={tryPresetBarcode}
        />
      )}
    </div>
  );
}

export function IdentifyPanel({ draft, catalog, onChange }: PanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <ResultCard draft={draft} catalog={catalog} onChange={onChange} />
      <CatalogSearch draft={draft} catalog={catalog} onChange={onChange} />
      <RequestForm draft={draft} onChange={onChange} />
    </div>
  );
}

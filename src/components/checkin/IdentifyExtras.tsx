"use client";

import { PackagePlus, Search } from "lucide-react";
import { useState } from "react";
import { CANONICAL_BRANDS } from "@/data/flavors";
import type { BrandId, Flavor, FlavorSeries } from "@/types/domain";
import { withFlavor, type CheckInDraft } from "./draft";

const REQUEST_SERIES: readonly FlavorSeries[] = [
  "Ultra",
  "Original",
  "Juice",
  "Rehab",
  "Java",
  "Reserve",
  "Nitro",
  "Off-Brand",
];

interface PanelProps {
  readonly draft: CheckInDraft;
  readonly catalog: readonly Flavor[];
  readonly onChange: (draft: CheckInDraft) => void;
}

export function CatalogSearch({ draft, catalog, onChange }: PanelProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches: readonly Flavor[] =
    q === "" ? [] : catalog.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 6);
  return (
    <div>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Wrong flavor? Search the catalog"
          aria-label="Search catalog"
          className="input !pl-9"
        />
      </label>
      {matches.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-xl border border-hairline">
          {matches.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(withFlavor(draft, f));
                  setQuery("");
                }}
                className="flex w-full items-center gap-2 border-b border-hairline bg-carbon px-3 py-2 text-left text-sm last:border-0 hover:bg-graphite"
              >
                <span className="h-3 w-3 rounded-full" style={{ background: f.color }} />
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BrandSelect({
  brand,
  onBrand,
}: {
  readonly brand: BrandId;
  readonly onBrand: (brand: BrandId) => void;
}) {
  return (
    <select
      className="input"
      value={brand}
      onChange={(e) => {
        const matched = CANONICAL_BRANDS.find((b) => b.slug === e.target.value)?.slug;
        if (matched !== undefined) onBrand(matched);
      }}
      aria-label="Brand"
    >
      {CANONICAL_BRANDS.map((b) => (
        <option key={b.slug} value={b.slug}>
          {b.name}
        </option>
      ))}
    </select>
  );
}

function SeriesSelect({
  series,
  onSeries,
}: {
  readonly series: FlavorSeries;
  readonly onSeries: (series: FlavorSeries) => void;
}) {
  return (
    <select
      className="input"
      value={series}
      onChange={(e) => onSeries(REQUEST_SERIES.find((s) => s === e.target.value) ?? "Ultra")}
      aria-label="Series"
    >
      {REQUEST_SERIES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

function RequestFormBody(input: {
  readonly brand: BrandId;
  readonly name: string;
  readonly series: FlavorSeries;
  readonly onBrand: (brand: BrandId) => void;
  readonly onName: (name: string) => void;
  readonly onSeries: (series: FlavorSeries) => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-series-reserve/40 bg-series-reserve/[0.06] p-3">
      <p className="eyebrow !text-series-reserve">Flavor Request</p>
      <div className="grid grid-cols-2 gap-2">
        <BrandSelect brand={input.brand} onBrand={input.onBrand} />
        <SeriesSelect series={input.series} onSeries={input.onSeries} />
      </div>
      <input
        className="input"
        value={input.name}
        onChange={(e) => input.onName(e.target.value)}
        placeholder="Flavor name"
        aria-label="Requested flavor name"
        maxLength={60}
      />
      <p className="text-[11px] text-ink-muted">
        Your Check-In posts as Pending Flavor and joins the Dex once the request is approved.
      </p>
    </div>
  );
}

function nextSeriesForBrand(brand: BrandId, current: FlavorSeries): FlavorSeries {
  if (brand !== "monster") return "Off-Brand";
  return current === "Off-Brand" ? "Ultra" : current;
}

interface RequestFormProps {
  readonly draft: CheckInDraft;
  readonly onChange: (draft: CheckInDraft) => void;
}

export function RequestForm({ draft, onChange }: RequestFormProps) {
  const request = draft.request;
  if (request === null) {
    return (
      <button
        type="button"
        onClick={() =>
          onChange({
            ...draft,
            flavorId: null,
            request: { name: "", series: nextSeriesForBrand(draft.brand, "Ultra") },
          })
        }
        className="flex items-center gap-1.5 self-start text-xs font-semibold text-series-reserve"
      >
        <PackagePlus className="h-4 w-4" /> Missing flavor? Submit Flavor Request
      </button>
    );
  }
  const setBrand = (brand: BrandId) =>
    onChange({
      ...draft,
      brand,
      request: { ...request, series: nextSeriesForBrand(brand, request.series) },
    });
  return (
    <RequestFormBody
      brand={draft.brand}
      name={request.name}
      series={request.series}
      onBrand={setBrand}
      onName={(name) => onChange({ ...draft, request: { ...request, name } })}
      onSeries={(series) => onChange({ ...draft, request: { ...request, series } })}
    />
  );
}

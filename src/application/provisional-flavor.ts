import { SERIES_ACCENT } from "@/data/flavors";
import type { BrandId, CatalogFlavorRequest, Flavor, FlavorSeries } from "@/types/domain";
import type { CatalogRepository, Clock, IdGenerator } from "./ports";

export interface ProvisionalFlavorInput {
  readonly catalog: CatalogRepository;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly memberId: string;
  readonly brand: BrandId;
  readonly name: string;
  readonly series: FlavorSeries;
  readonly barcode: string | null;
}

export interface ProvisionalFlavorOutcome {
  readonly provisionalFlavor: Flavor;
  readonly request: CatalogFlavorRequest;
}

function buildProvisionalFlavorId(name: string, ids: IdGenerator): string {
  const slugBase =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "flavor";
  const shortId = ids
    .nextId()
    .replace(/[^a-z0-9]/gi, "")
    .slice(-6);
  return `prov-${slugBase}-${shortId}`;
}

/** Creates a provisional Flavor alongside its pending FlavorRequest atomically. */
export async function createProvisionalCatalogEntry(
  input: ProvisionalFlavorInput,
): Promise<ProvisionalFlavorOutcome> {
  const cleanBarcode = input.barcode ?? "";
  const provisionalFlavor: Flavor = {
    id: buildProvisionalFlavorId(input.name, input.ids),
    brand: input.brand,
    name: input.name,
    series: input.series,
    volumeMl: 473,
    caffeineMg: 150,
    sugarG: 0,
    color: "#A3E635",
    accent: SERIES_ACCENT[input.series],
    barcode: cleanBarcode,
    barcodes: cleanBarcode.length > 0 ? [cleanBarcode] : [],
    visualCues: `Provisional flavor request for ${input.name}`,
    catalogStatus: "provisional",
    globalCount: 0,
  };

  const request: CatalogFlavorRequest = {
    id: input.ids.nextId(),
    provisionalFlavorId: provisionalFlavor.id,
    submittedBy: input.memberId,
    brand: input.brand,
    requestedName: input.name,
    series: input.series,
    barcode: input.barcode,
    status: "pending",
    mergedIntoFlavorId: null,
    createdAt: input.clock.nowIso(),
  };

  return input.catalog.createProvisionalEntry({ flavor: provisionalFlavor, request });
}

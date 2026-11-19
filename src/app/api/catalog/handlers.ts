import type { CatalogService } from "@/application/catalog-service";
import { jsonError, mapDomainError, parseRequestJson } from "@/app/api/http-helpers";

/** Handles GET /api/catalog returning brands and active canonical/provisional flavors. */
export async function handleGetCatalog(service: CatalogService): Promise<Response> {
  try {
    const catalog = await service.listCatalog();
    return Response.json(catalog, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to load catalog");
  }
}

/** Handles POST /api/catalog/requests creating a provisional flavor & pending request. */
export async function handlePostFlavorRequest(
  request: Request,
  service: CatalogService | null,
): Promise<Response> {
  if (service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Catalog service is not configured",
    });
  }
  const parsed = await parseRequestJson(request);
  if (!parsed.ok) {
    return jsonError({
      status: 400,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON",
    });
  }
  try {
    const outcome = await service.submitFlavorRequest(parsed.data);
    return Response.json(outcome, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to submit Flavor Request");
  }
}

/** Handles POST /api/catalog/requests/[id]/merge promoting pending Check-Ins to canonical Flavor. */
export async function handleMergeFlavorRequest(
  request: Request,
  ctx: { readonly requestId: string; readonly service: CatalogService | null },
): Promise<Response> {
  if (ctx.service === null) {
    return jsonError({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Catalog service is not configured",
    });
  }
  const parsed = await parseRequestJson(request);
  if (!parsed.ok) {
    return jsonError({
      status: 400,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON",
    });
  }
  const targetFlavorId =
    typeof parsed.data === "object" && parsed.data !== null && "targetFlavorId" in parsed.data
      ? parsed.data.targetFlavorId
      : undefined;
  try {
    const outcome = await ctx.service.mergeFlavorRequest({
      requestId: ctx.requestId,
      targetFlavorId,
    });
    return Response.json(outcome, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to merge Flavor Request");
  }
}

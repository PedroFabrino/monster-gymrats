import type { CatalogService } from "@/application/catalog-service";
import { collectFieldErrors } from "@/application/errors";
import { jsonError, mapDomainError, parseRequestJson } from "@/app/api/http-helpers";
import { IdentifyRequestSchema } from "@/domain/check-in";

/** Handles POST /api/check-ins/identify for Vision LLM matching and barcode lookup. */
export async function handleIdentifyCan(
  request: Request,
  ctx: { readonly service: CatalogService; readonly requireAuth: boolean },
): Promise<Response> {
  const body = await parseRequestJson(request);
  if (!body.ok) {
    return jsonError({
      status: 400,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON",
    });
  }
  const parsed = IdentifyRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid identification payload",
      fieldErrors: collectFieldErrors(parsed.error),
    });
  }
  try {
    if (parsed.data.mode === "barcode") {
      const flavor = await ctx.service.lookupByBarcode(parsed.data.barcode);
      return Response.json({ mode: "barcode", flavor }, { status: 200 });
    }
    const outcome = await ctx.service.identifyCanPhoto(
      { requireAuth: ctx.requireAuth, photoDataUrl: parsed.data.photoDataUrl },
      request.signal,
    );
    return Response.json({ mode: "vision", ...outcome }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to identify can");
  }
}

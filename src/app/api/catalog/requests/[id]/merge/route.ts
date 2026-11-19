import { createCatalogServiceFromRequest } from "@/infrastructure/supabase/catalog-composition";
import { handleMergeFlavorRequest } from "../../../handlers";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const [{ id }, service] = await Promise.all([context.params, createCatalogServiceFromRequest()]);
  return handleMergeFlavorRequest(request, { requestId: id, service });
}

import { createCatalogServiceFromRequest } from "@/infrastructure/supabase/catalog-composition";
import { handlePostFlavorRequest } from "../handlers";

export async function POST(request: Request) {
  const service = await createCatalogServiceFromRequest();
  return handlePostFlavorRequest(request, service);
}

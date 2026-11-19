import { createPublicCatalogService } from "@/infrastructure/supabase/catalog-composition";
import { handleIdentifyCan } from "./handlers";

export async function POST(request: Request) {
  const { configured, service } = await createPublicCatalogService();
  return handleIdentifyCan(request, { service, requireAuth: configured });
}

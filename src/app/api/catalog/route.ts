import { createPublicCatalogService } from "@/infrastructure/supabase/catalog-composition";
import { handleGetCatalog } from "./handlers";

export async function GET() {
  const { service } = await createPublicCatalogService();
  return handleGetCatalog(service);
}

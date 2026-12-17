import { guardConfiguration } from "@/app/api/http-helpers";
import { createPublicCatalogService } from "@/infrastructure/supabase/catalog-composition";
import { handleGetCatalog } from "./handlers";

export async function GET() {
  return guardConfiguration(async () => {
    const { service } = await createPublicCatalogService();
    return handleGetCatalog(service);
  });
}

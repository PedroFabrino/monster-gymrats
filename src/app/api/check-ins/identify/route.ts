import { guardConfiguration } from "@/app/api/http-helpers";
import { createPublicCatalogService } from "@/infrastructure/supabase/catalog-composition";
import { handleIdentifyCan } from "./handlers";

export async function POST(request: Request) {
  return guardConfiguration(async () => {
    const { configured, service } = await createPublicCatalogService();
    return handleIdentifyCan(request, { service, requireAuth: configured });
  });
}

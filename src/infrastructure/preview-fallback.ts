import { ConfigurationError } from "@/application/errors";
import { isPreviewFallbackAllowed } from "@/domain/preview-fallback";

/** Throws ConfigurationError in production so missing env never serves seeded preview data. */
export function assertPreviewFallbackAllowed(nodeEnv: string | undefined, surface: string): void {
  if (isPreviewFallbackAllowed(nodeEnv)) return;
  throw new ConfigurationError(
    `${surface} is unavailable: Supabase environment variables are not configured`,
  );
}

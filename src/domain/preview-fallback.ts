/** Seeded and in-memory preview data is allowed only outside production builds. */
export function isPreviewFallbackAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv !== "production";
}

export const SERVICE_NOT_CONFIGURED_MESSAGE = "Service is not configured";

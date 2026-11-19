import { z } from "zod";
import { isHttpUrl } from "@/domain/url";
import { emptyToUndefined } from "./env";

export interface ServerEnv {
  readonly aiBaseUrl: string;
  readonly aiApiKey: string | null;
  readonly aiVisionModel: string;
  readonly aiVisionTimeoutMs: number;
  readonly supabaseServiceRoleKey: string | null;
}

const DEFAULT_AI_BASE_URL = "http://localhost:20128/v1";
const DEFAULT_AI_VISION_MODEL = "gemini-2.5-flash";
const DEFAULT_AI_VISION_TIMEOUT_MS = 15_000;

const ServerEnvSchema = z.object({
  AI_BASE_URL: z
    .string()
    .refine(isHttpUrl, "AI_BASE_URL must be an http:// or https:// URL")
    .default(DEFAULT_AI_BASE_URL),
  AI_API_KEY: z.string().min(1).optional(),
  AI_VISION_MODEL: z.string().min(1).default(DEFAULT_AI_VISION_MODEL),
  AI_VISION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60_000)
    .default(DEFAULT_AI_VISION_TIMEOUT_MS),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
});

/** Parses and validates server-only Vision LLM gateway and admin credentials. */
export function parseServerEnv(raw: Readonly<Record<string, string | undefined>>): ServerEnv {
  const parsed = ServerEnvSchema.parse({
    AI_BASE_URL: emptyToUndefined(raw["AI_BASE_URL"]),
    AI_API_KEY: emptyToUndefined(raw["AI_API_KEY"]),
    AI_VISION_MODEL: emptyToUndefined(raw["AI_VISION_MODEL"]),
    AI_VISION_TIMEOUT_MS: emptyToUndefined(raw["AI_VISION_TIMEOUT_MS"]),
    SUPABASE_SERVICE_ROLE_KEY: emptyToUndefined(raw["SUPABASE_SERVICE_ROLE_KEY"]),
  });
  return {
    aiBaseUrl: parsed.AI_BASE_URL.replace(/\/+$/, ""),
    aiApiKey: parsed.AI_API_KEY ?? null,
    aiVisionModel: parsed.AI_VISION_MODEL,
    aiVisionTimeoutMs: parsed.AI_VISION_TIMEOUT_MS,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY ?? null,
  };
}

/** Reads server-only environment variables (never import into client components). */
export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}

import { z } from "zod";
import { isHttpUrl } from "@/domain/url";

export interface PublicEnv {
  readonly supabaseUrl: string | null;
  readonly supabaseAnonKey: string | null;
  readonly vapidPublicKey: string | null;
}

/** Normalizes blank env strings to undefined so Zod defaults and optional checks apply cleanly. */
export function emptyToUndefined(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

const RawPublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .refine(isHttpUrl, "Expected a valid http:// or https:// URL")
    .optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(20).max(256).optional(),
});

/** Validates and normalizes public client/server environment variables. */
export function parsePublicEnv(raw: Readonly<Record<string, string | undefined>>): PublicEnv {
  const normalized = {
    NEXT_PUBLIC_SUPABASE_URL: emptyToUndefined(raw["NEXT_PUBLIC_SUPABASE_URL"]),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: emptyToUndefined(raw["NEXT_PUBLIC_SUPABASE_ANON_KEY"]),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: emptyToUndefined(raw["NEXT_PUBLIC_VAPID_PUBLIC_KEY"]),
  };
  const parsed = RawPublicEnvSchema.parse(normalized);
  return {
    supabaseUrl: parsed.NEXT_PUBLIC_SUPABASE_URL ?? null,
    supabaseAnonKey: parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? null,
    vapidPublicKey: parsed.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
  };
}

/** Reads public Next.js environment variables using literal static property access. */
export function getPublicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  });
}

/** Reports whether Supabase URL and anon key are both present. */
export function isSupabaseConfigured(env: PublicEnv): env is PublicEnv & {
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
} {
  return env.supabaseUrl !== null && env.supabaseAnonKey !== null;
}

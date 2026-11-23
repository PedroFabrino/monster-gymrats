import { describe, expect, it } from "vitest";
import { isSupabaseConfigured, parsePublicEnv } from "./env";

describe("parsePublicEnv", () => {
  it("returns null Supabase values when environment variables are absent or blank", () => {
    const empty = parsePublicEnv({});
    expect(empty).toEqual({
      supabaseUrl: null,
      supabaseAnonKey: null,
      vapidPublicKey: null,
    });
    expect(isSupabaseConfigured(empty)).toBe(false);

    const blanks = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "   ",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "   ",
    });
    expect(isSupabaseConfigured(blanks)).toBe(false);
    expect(blanks.vapidPublicKey).toBeNull();
  });

  it("reports configured only when both Supabase URL and anon key are valid", () => {
    const onlyUrl = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
    });
    expect(isSupabaseConfigured(onlyUrl)).toBe(false);

    const ready = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg",
    });
    expect(ready).toEqual({
      supabaseUrl: "https://proj.supabase.co",
      supabaseAnonKey: "anon-key-123",
      vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg",
    });
    expect(isSupabaseConfigured(ready)).toBe(true);
  });

  it("throws a validation error on malformed URLs", () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
      }),
    ).toThrow();
  });
});

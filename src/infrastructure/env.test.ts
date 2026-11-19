import { describe, expect, it } from "vitest";
import { isSupabaseConfigured, parsePublicEnv } from "./env";

describe("parsePublicEnv", () => {
  it("returns null Supabase values when environment variables are absent or blank", () => {
    const empty = parsePublicEnv({});
    expect(empty).toEqual({
      supabaseUrl: null,
      supabaseAnonKey: null,
    });
    expect(isSupabaseConfigured(empty)).toBe(false);

    const blanks = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "   ",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
    });
    expect(isSupabaseConfigured(blanks)).toBe(false);
  });

  it("reports configured only when both Supabase URL and anon key are valid", () => {
    const onlyUrl = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
    });
    expect(isSupabaseConfigured(onlyUrl)).toBe(false);

    const ready = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
    });
    expect(ready).toEqual({
      supabaseUrl: "https://proj.supabase.co",
      supabaseAnonKey: "anon-key-123",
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

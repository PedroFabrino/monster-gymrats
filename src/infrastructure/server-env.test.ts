import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./server-env";

describe("parseServerEnv", () => {
  it("provides OmniRoute defaults when optional AI env variables are absent", () => {
    expect(parseServerEnv({})).toEqual({
      aiBaseUrl: "http://localhost:20128/v1",
      aiApiKey: null,
      aiVisionModel: "gemini-2.5-flash",
      aiVisionTimeoutMs: 15_000,
      supabaseServiceRoleKey: null,
    });
  });

  it("parses custom OpenAI-compatible Vision settings and normalizes trailing slash", () => {
    expect(
      parseServerEnv({
        AI_BASE_URL: "https://gateway.example.com/v1/",
        AI_API_KEY: "secret-key",
        AI_VISION_MODEL: "gpt-4o-mini",
        AI_VISION_TIMEOUT_MS: "20000",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
      }),
    ).toEqual({
      aiBaseUrl: "https://gateway.example.com/v1",
      aiApiKey: "secret-key",
      aiVisionModel: "gpt-4o-mini",
      aiVisionTimeoutMs: 20_000,
      supabaseServiceRoleKey: "service-role-secret",
    });
  });

  it("rejects malformed URLs and out-of-range timeouts", () => {
    expect(() => parseServerEnv({ AI_BASE_URL: "ftp://bad" })).toThrow();
    expect(() => parseServerEnv({ AI_VISION_TIMEOUT_MS: "100" })).toThrow();
    expect(() => parseServerEnv({ AI_VISION_TIMEOUT_MS: "not-a-number" })).toThrow();
  });
});

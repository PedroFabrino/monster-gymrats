import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./server-env";

describe("parseServerEnv", () => {
  it("provides OmniRoute and Web Push defaults when optional env variables are absent", () => {
    expect(parseServerEnv({})).toEqual({
      aiBaseUrl: "http://localhost:20128/v1",
      aiApiKey: null,
      aiVisionModel: "gemini-2.5-flash",
      aiVisionTimeoutMs: 15_000,
      supabaseServiceRoleKey: null,
      vapidPrivateKey: null,
      vapidSubject: "mailto:alerts@monstergymrats.app",
      pushTimeoutMs: 10_000,
    });
  });

  it("parses custom OpenAI-compatible Vision and Web Push settings", () => {
    expect(
      parseServerEnv({
        AI_BASE_URL: "https://gateway.example.com/v1/",
        AI_API_KEY: "secret-key",
        AI_VISION_MODEL: "gpt-4o-mini",
        AI_VISION_TIMEOUT_MS: "20000",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
        VAPID_PRIVATE_KEY: "a".repeat(32),
        VAPID_SUBJECT: "https://monstergymrats.app/contact",
        PUSH_TIMEOUT_MS: "8000",
      }),
    ).toEqual({
      aiBaseUrl: "https://gateway.example.com/v1",
      aiApiKey: "secret-key",
      aiVisionModel: "gpt-4o-mini",
      aiVisionTimeoutMs: 20_000,
      supabaseServiceRoleKey: "service-role-secret",
      vapidPrivateKey: "a".repeat(32),
      vapidSubject: "https://monstergymrats.app/contact",
      pushTimeoutMs: 8_000,
    });
  });

  it("rejects malformed URLs, VAPID subjects, and out-of-range timeouts", () => {
    expect(() => parseServerEnv({ AI_BASE_URL: "ftp://bad" })).toThrow();
    expect(() => parseServerEnv({ AI_VISION_TIMEOUT_MS: "100" })).toThrow();
    expect(() => parseServerEnv({ AI_VISION_TIMEOUT_MS: "not-a-number" })).toThrow();
    expect(() => parseServerEnv({ VAPID_SUBJECT: "invalid-subject" })).toThrow();
    expect(() => parseServerEnv({ PUSH_TIMEOUT_MS: "200" })).toThrow();
  });
});

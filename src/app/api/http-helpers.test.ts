import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigurationError } from "@/application/errors";
import { guardConfiguration } from "./http-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("guardConfiguration", () => {
  it("maps ConfigurationError to a 503 CONFIGURATION_ERROR response and logs it", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await guardConfiguration(async () => {
      throw new ConfigurationError("Catalog is unavailable");
    });
    expect(response.status).toBe(503);
    const body: unknown = await response.json();
    expect(body).toEqual({
      error: { code: "CONFIGURATION_ERROR", message: "Service is temporarily unavailable" },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = String(spy.mock.calls[0]?.[0]);
    expect(logged).toContain("configuration_error");
    expect(logged).toContain("Catalog is unavailable");
  });

  it("passes through normal responses and rethrows unrelated errors", async () => {
    const ok = await guardConfiguration(async () => new Response("ok"));
    expect(ok.status).toBe(200);
    await expect(
      guardConfiguration(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});

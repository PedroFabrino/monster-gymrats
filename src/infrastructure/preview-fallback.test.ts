import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigurationError } from "@/application/errors";
import { createPublicAnalyticsService } from "./supabase/analytics-composition";
import { isPreviewFallbackAllowed } from "@/domain/preview-fallback";
import {
  createCatalogServiceFromRequest,
  createPublicCatalogService,
} from "./supabase/catalog-composition";
import { createPublicClubService } from "./supabase/club-composition";
import { assertPreviewFallbackAllowed } from "./preview-fallback";

function clearSupabaseEnv(): void {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isPreviewFallbackAllowed", () => {
  it("allows development, test, and unset NODE_ENV but never production", () => {
    expect(isPreviewFallbackAllowed("development")).toBe(true);
    expect(isPreviewFallbackAllowed("test")).toBe(true);
    expect(isPreviewFallbackAllowed(undefined)).toBe(true);
    expect(isPreviewFallbackAllowed("production")).toBe(false);
  });

  it("assert throws ConfigurationError naming the surface in production only", () => {
    expect(() => assertPreviewFallbackAllowed("development", "Catalog")).not.toThrow();
    expect(() => assertPreviewFallbackAllowed("production", "Catalog")).toThrow(ConfigurationError);
    expect(() => assertPreviewFallbackAllowed("production", "Catalog")).toThrow(/Catalog/);
  });
});

describe("public compositions without Supabase env", () => {
  it("serve seeded preview data outside production", async () => {
    clearSupabaseEnv();
    vi.stubEnv("NODE_ENV", "development");
    const catalog = await createPublicCatalogService();
    expect(catalog.configured).toBe(false);
    await expect(createPublicAnalyticsService()).resolves.toBeDefined();
    await expect(createPublicClubService()).resolves.toBeDefined();
  });

  it("refuse to serve seeded data in production", async () => {
    clearSupabaseEnv();
    vi.stubEnv("NODE_ENV", "production");
    await expect(createPublicCatalogService()).rejects.toBeInstanceOf(ConfigurationError);
    await expect(createCatalogServiceFromRequest()).resolves.toBeNull();
    await expect(createPublicAnalyticsService()).rejects.toBeInstanceOf(ConfigurationError);
    await expect(createPublicClubService()).rejects.toBeInstanceOf(ConfigurationError);
  });
});

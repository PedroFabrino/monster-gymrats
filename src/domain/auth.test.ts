import { describe, expect, it } from "vitest";
import {
  EmailMagicLinkSchema,
  EmailPasswordSchema,
  OAuthProviderSchema,
  sanitizeNextPath,
} from "./auth";
import { ProfileInputSchema, deriveMemberHandle, isValidIanaTimezone } from "./profile";

describe("sanitizeNextPath", () => {
  it("keeps valid relative app paths and query strings", () => {
    expect(sanitizeNextPath("/clubs")).toBe("/clubs");
    expect(sanitizeNextPath("/join/night-shift?step=flair")).toBe("/join/night-shift?step=flair");
  });

  it("rejects open-redirect and malformed next targets", () => {
    expect(sanitizeNextPath("//evil.com")).toBe("/clubs");
    expect(sanitizeNextPath("/..//evil.com")).toBe("/clubs");
    expect(sanitizeNextPath("/.//evil.com")).toBe("/clubs");
    expect(sanitizeNextPath("https://evil.com/phish")).toBe("/clubs");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/clubs");
    expect(sanitizeNextPath("clubs")).toBe("/clubs");
    expect(sanitizeNextPath("")).toBe("/clubs");
    expect(sanitizeNextPath(null)).toBe("/clubs");
    expect(sanitizeNextPath("/clubs\nSet-Cookie: a=b")).toBe("/clubs");
  });
});

describe("auth input schemas", () => {
  it("accepts Google and Discord OAuth providers", () => {
    expect(OAuthProviderSchema.parse("google")).toBe("google");
    expect(OAuthProviderSchema.parse("discord")).toBe("discord");
    expect(() => OAuthProviderSchema.parse("github")).toThrow();
  });

  it("validates magic link and email/password inputs", () => {
    expect(EmailMagicLinkSchema.parse({ email: "  User@Example.COM " })).toEqual({
      email: "user@example.com",
    });
    expect(() => EmailMagicLinkSchema.parse({ email: "not-an-email" })).toThrow();

    expect(
      EmailPasswordSchema.parse({ email: "rafa@monster.test", password: "strong-password-1" }),
    ).toEqual({
      email: "rafa@monster.test",
      password: "strong-password-1",
    });
    expect(() =>
      EmailPasswordSchema.parse({ email: "rafa@monster.test", password: "short" }),
    ).toThrow();
  });
});

describe("profile validation and handle derivation", () => {
  it("validates IANA timezones", () => {
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("America/Sao_Paulo")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isValidIanaTimezone("")).toBe(false);
  });

  it("derives safe unique handles matching database constraints", () => {
    expect(deriveMemberHandle("Rafa Silva", "a1b2c3d4-0000-0000-0000-000000000000")).toBe(
      "rafasilva_a1b2",
    );
    expect(deriveMemberHandle("🔥⚡", "9f8e7d6c-0000-0000-0000-000000000000")).toBe("rat_9f8e");
    expect(deriveMemberHandle("Rafa")).toBe("rafa");
    expect(deriveMemberHandle("?")).toBe("rat");
  });

  it("validates profile inputs against canonical Monster flavors and timezone rules", () => {
    const valid = ProfileInputSchema.parse({
      displayName: "  Night Owl  ",
      avatarColor: "#95D600",
      avatarUrl: "https://cdn.example.com/avatar.png",
      timezone: "America/Sao_Paulo",
      signatureFlavorId: "ultra-zero",
    });
    expect(valid).toEqual({
      displayName: "Night Owl",
      avatarColor: "#95D600",
      avatarUrl: "https://cdn.example.com/avatar.png",
      timezone: "America/Sao_Paulo",
      signatureFlavorId: "ultra-zero",
    });

    expect(() =>
      ProfileInputSchema.parse({
        displayName: "   ",
        avatarColor: "#95D600",
        timezone: "UTC",
        signatureFlavorId: "ultra-zero",
      }),
    ).toThrow();

    expect(() =>
      ProfileInputSchema.parse({
        displayName: "Rafa",
        avatarColor: "#95D600",
        timezone: "UTC",
        signatureFlavorId: "redbull-sugarfree",
      }),
    ).toThrow();

    expect(() =>
      ProfileInputSchema.parse({
        displayName: "Rafa",
        avatarColor: "#95D600",
        avatarUrl: "javascript:alert(1)",
        timezone: "UTC",
        signatureFlavorId: "ultra-zero",
      }),
    ).toThrow();
  });
});

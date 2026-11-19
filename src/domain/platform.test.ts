import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { detectInstallPlatform, shouldShowInstallBanner } from "./platform";

const ManifestSchema = z.object({
  name: z.string().min(1),
  short_name: z.string().min(1),
  start_url: z.string().startsWith("/"),
  display: z.literal("standalone"),
  icons: z
    .array(
      z.object({
        src: z.string().startsWith("/"),
        type: z.string().min(1),
      }),
    )
    .min(1),
});

describe("detectInstallPlatform", () => {
  it("prioritizes standalone display mode and iOS navigator.standalone regardless of user agent", () => {
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        isStandalone: true,
      }),
    ).toBe("standalone");
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        isStandalone: false,
        iosStandalone: true,
      }),
    ).toBe("standalone");
  });

  it("detects iOS Safari, iPadOS desktop-class Safari, and Android Chrome user agents", () => {
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        isStandalone: false,
      }),
    ).toBe("ios");
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        isStandalone: false,
        maxTouchPoints: 5,
      }),
    ).toBe("ios");
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130.0.0.0 Mobile",
        isStandalone: false,
      }),
    ).toBe("android");
  });

  it("defaults unknown desktop user agents to iOS guide", () => {
    expect(
      detectInstallPlatform({
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        isStandalone: false,
      }),
    ).toBe("ios");
  });
});

describe("shouldShowInstallBanner", () => {
  it("hides banner when standalone or dismissed, and shows on ios/android when active", () => {
    expect(shouldShowInstallBanner({ platform: "standalone", dismissed: false })).toBe(false);
    expect(shouldShowInstallBanner({ platform: "ios", dismissed: true })).toBe(false);
    expect(shouldShowInstallBanner({ platform: "ios", dismissed: false })).toBe(true);
    expect(shouldShowInstallBanner({ platform: "android", dismissed: false })).toBe(true);
  });
});

describe("PWA web app manifest", () => {
  it("provides valid standalone install metadata", () => {
    const raw = readFileSync(resolve(process.cwd(), "public/manifest.webmanifest"), "utf8");
    const parsed = ManifestSchema.parse(JSON.parse(raw));
    expect(parsed.display).toBe("standalone");
  });
});

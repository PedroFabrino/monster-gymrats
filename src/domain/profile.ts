import { z } from "zod";
import { MONSTER_FLAVORS } from "@/data/flavors";
import { isHttpUrl } from "./url";

export const AVATAR_COLORS: readonly string[] = [
  "#95D600",
  "#00D4FF",
  "#FF9F1C",
  "#FF4D8D",
  "#FFB703",
  "#22C55E",
  "#38BDF8",
  "#E2E8F0",
];

export const COMMON_TIMEZONES: readonly string[] = [
  "UTC",
  "America/Sao_Paulo",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export const VALID_MONSTER_FLAVOR_IDS: ReadonlySet<string> = new Set(
  MONSTER_FLAVORS.map((flavor) => flavor.id),
);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/** Checks whether a string is a recognized canonical IANA timezone identifier. */
export function isValidIanaTimezone(timezone: string): boolean {
  const trimmed = timezone.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/** Reads the browser's active IANA timezone with a safe UTC fallback. */
export function detectBrowserTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidIanaTimezone(resolved) ? resolved : "UTC";
  } catch {
    return "UTC";
  }
}

/** Derives a database-safe lowercase handle from a display name and optional user id. */
export function deriveMemberHandle(displayName: string, userId?: string): string {
  const rawBase = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 27);
  const base = rawBase.length >= 2 ? rawBase : "rat";
  if (userId === undefined) return base;
  const suffix = userId
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 4);
  return suffix.length > 0 ? `${base}_${suffix}` : base;
}

const AvatarUrlInputSchema = z.union([
  z.null(),
  z.literal(""),
  z.string().trim().max(512, "Avatar URL is too long").refine(isHttpUrl, {
    message: "Avatar URL must start with http:// or https://",
  }),
]);

export const ProfileInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required")
    .max(30, "Display name must be 30 characters or fewer"),
  avatarColor: z.string().trim().regex(HEX_COLOR_RE, "Avatar color must be a 6-digit hex color"),
  avatarUrl: AvatarUrlInputSchema.optional(),
  timezone: z
    .string()
    .trim()
    .min(1, "Timezone is required")
    .max(64, "Timezone must be 64 characters or fewer")
    .refine(isValidIanaTimezone, "Timezone must be a valid IANA timezone"),
  signatureFlavorId: z
    .string()
    .trim()
    .refine((id) => VALID_MONSTER_FLAVOR_IDS.has(id), "Select a valid Monster flavor"),
});

export type ProfileInput = z.infer<typeof ProfileInputSchema>;

import type { TimeWindow } from "@/types/domain";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const DAY_FORMATTERS = new Map<string, Intl.DateTimeFormat>();
const DATE_LABEL_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = timeZone.trim() || "UTC";
  const existing = cache.get(key);
  if (existing !== undefined) return existing;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: key });
    cache.set(key, formatter);
    return formatter;
  } catch {
    return getFormatter(cache, "UTC", options);
  }
}

function formatPartsToIsoDay(parts: readonly Intl.DateTimeFormatPart[], ms: number): string {
  const byType = new Map(parts.map((p) => [p.type, p.value]));
  const year = byType.get("year");
  const month = byType.get("month");
  const day = byType.get("day");
  return year !== undefined && month !== undefined && day !== undefined
    ? `${year}-${month}-${day}`
    : new Date(ms).toISOString().slice(0, 10);
}

export function dayKey(iso: string, timeZone: string = "UTC"): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  if (timeZone === "UTC" && iso.endsWith("Z") && iso.length >= 10) return iso.slice(0, 10);
  const formatter = getFormatter(DAY_FORMATTERS, timeZone, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatPartsToIsoDay(formatter.formatToParts(new Date(ms)), ms);
}

/** Formats an ISO timestamp into a short localized calendar date (e.g. "Nov 18, 2026"). */
export function formatCalendarDate(iso: string, timeZone: string = "UTC"): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  const formatter = getFormatter(DATE_LABEL_FORMATTERS, timeZone, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return formatter.format(new Date(ms));
}

export function addHours(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * HOUR_MS).toISOString();
}

export function addDays(iso: string, days: number): string {
  return addHours(iso, days * 24);
}

export function hoursBetween(fromIso: string, toIso: string): number {
  return (Date.parse(toIso) - Date.parse(fromIso)) / HOUR_MS;
}

export function daysUntil(nowIso: string, endIso: string): number {
  return Math.max(0, Math.ceil((Date.parse(endIso) - Date.parse(nowIso)) / DAY_MS));
}

export function formatRelative(iso: string, nowIso: string): string {
  const minutes = Math.round((Date.parse(nowIso) - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateRange(startIso: string, endIso: string): string {
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };
  const start = new Date(startIso).toLocaleDateString("en-US", opts);
  const end = new Date(endIso).toLocaleDateString("en-US", opts);
  return `${start} – ${end}`;
}

const WINDOW_DAYS: Readonly<Record<Exclude<TimeWindow, "all">, number>> = {
  year: 365,
  month: 30,
  week: 7,
};
const MAX_FUTURE_SKEW_MS = 5 * 60_000;

export function windowStart(window: TimeWindow, nowIso: string): string | null {
  if (window === "all") return null;
  return addDays(nowIso, -WINDOW_DAYS[window]);
}

export function isInWindow(iso: string, window: TimeWindow, nowIso: string): boolean {
  const start = windowStart(window, nowIso);
  if (start === null) return true;
  const targetMs = Date.parse(iso);
  const nowMs = Date.parse(nowIso);
  const startMs = Date.parse(start);
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs) || !Number.isFinite(startMs)) {
    return false;
  }
  return targetMs >= startMs && targetMs <= nowMs + MAX_FUTURE_SKEW_MS;
}

export const TIME_WINDOW_LABEL: Readonly<Record<TimeWindow, string>> = {
  all: "All-Time",
  year: "This Year",
  month: "This Month",
  week: "This Week",
};

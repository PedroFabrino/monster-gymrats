/** Validates that a string parses as an HTTP or HTTPS URL. */
export function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Returns raw when it is a safe HTTP(S) URL, or null otherwise. */
export function pickSafeHttpUrl(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw.length === 0) return null;
  return isHttpUrl(raw) ? raw : null;
}

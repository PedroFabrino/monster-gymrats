/** Extracts the first scalar value from a Next.js searchParams field. */
export function firstQueryValue(value: string | string[] | undefined): string | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Single sanctioned structured error log sink for server code. */
export function logError(event: string, meta: Readonly<Record<string, unknown>>): void {
  // eslint-disable-next-line no-console -- the only sanctioned structured log sink; all other code must call logError
  console.error(JSON.stringify({ level: "error", event, ...meta }));
}

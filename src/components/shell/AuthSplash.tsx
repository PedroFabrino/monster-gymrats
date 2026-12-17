/** Neutral screen shown instead of app content until a real session and profile exist. */
export function AuthSplash({
  error = null,
  onRetry,
}: {
  readonly error?: string | null;
  readonly onRetry?: () => void;
}) {
  if (error !== null) {
    return (
      <div
        role="alert"
        className="grid h-full place-items-center px-6 text-center text-sm text-ink-muted"
      >
        <div className="flex flex-col items-center gap-4">
          <p>{error}</p>
          {onRetry !== undefined && (
            <button type="button" className="btn-primary" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid h-full place-items-center text-sm text-ink-muted"
    >
      Loading your Club…
    </div>
  );
}

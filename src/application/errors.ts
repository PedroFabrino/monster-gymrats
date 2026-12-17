import type { z } from "zod";

export type FieldErrorMap = Readonly<Record<string, readonly string[]>>;

/** Flattens Zod validation issues into a per-field error map. */
export function collectFieldErrors(error: z.ZodError): FieldErrorMap {
  const grouped: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    const list = grouped[field] ?? [];
    grouped[field] = [...list, issue.message];
  }
  return grouped;
}

/** Error raised when an operation requires an authenticated Member session. */
export class UnauthorizedError extends Error {
  public readonly code = "UNAUTHORIZED";

  public constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/** Error raised when external input fails domain or schema validation. */
export class ValidationError extends Error {
  public readonly code = "VALIDATION_ERROR";
  public readonly fieldErrors: FieldErrorMap;

  public constructor(message: string, fieldErrors: FieldErrorMap) {
    super(message);
    this.name = "ValidationError";
    this.fieldErrors = fieldErrors;
  }
}

/** Error raised when a derived Member handle collides with an existing record. */
export class HandleConflictError extends Error {
  public readonly code = "HANDLE_CONFLICT";

  public constructor(message = "Member handle is already taken") {
    super(message);
    this.name = "HandleConflictError";
  }
}

/** Error raised when a Check-In photo matches an existing global SHA-256 or pHash fingerprint. */
export class DuplicatePhotoError extends Error {
  public readonly code = "DUPLICATE_PHOTO";
  public readonly matchKind: "exact_sha256" | "perceptual_phash";
  public readonly matchedCheckInId: string;

  public constructor(matchKind: "exact_sha256" | "perceptual_phash", matchedCheckInId: string) {
    super("This photo matches an existing Check-In. Snap a fresh can photo.");
    this.name = "DuplicatePhotoError";
    this.matchKind = matchKind;
    this.matchedCheckInId = matchedCheckInId;
  }
}

/** Error raised when Check-In consumption or EXIF capture time exceeds the 24-hour window. */
export class RetroactiveWindowError extends Error {
  public readonly code = "RETROACTIVE_WINDOW_EXCEEDED";

  public constructor(message = "Retroactive Check-Ins are limited to the past 24 hours") {
    super(message);
    this.name = "RetroactiveWindowError";
  }
}

/** Error raised when a referenced domain entity cannot be found. */
export class NotFoundError extends Error {
  public readonly code = "NOT_FOUND";

  public constructor(message = "Requested resource was not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Error raised when the configured Vision LLM gateway fails or returns invalid data. */
export class VisionGatewayError extends Error {
  public readonly code = "VISION_UNAVAILABLE";

  public constructor(message = "Can recognition service is currently unavailable") {
    super(message);
    this.name = "VisionGatewayError";
  }
}

/** Error raised when required runtime configuration (e.g. Supabase env) is missing in production. */
export class ConfigurationError extends Error {
  public readonly code = "CONFIGURATION_ERROR";

  public constructor(message = "Service is not configured") {
    super(message);
    this.name = "ConfigurationError";
  }
}

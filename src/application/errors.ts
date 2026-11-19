export type FieldErrorMap = Readonly<Record<string, readonly string[]>>;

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

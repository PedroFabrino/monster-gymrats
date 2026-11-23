import type { ZodError } from "zod";
import { collectFieldErrors, ValidationError } from "./errors";

/** Validates an untrusted input payload with a Zod schema or throws ValidationError. */
export function parseValidatedInput<T>(
  schema: {
    readonly safeParse: (v: unknown) => {
      readonly success: boolean;
      readonly data?: T;
      readonly error?: ZodError;
    };
  },
  raw: unknown,
  message: string,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success || parsed.data === undefined) {
    throw new ValidationError(
      message,
      parsed.error === undefined ? {} : collectFieldErrors(parsed.error),
    );
  }
  return parsed.data;
}

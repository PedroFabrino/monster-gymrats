import {
  ConfigurationError,
  DuplicatePhotoError,
  NotFoundError,
  RetroactiveWindowError,
  UnauthorizedError,
  ValidationError,
  VisionGatewayError,
  type FieldErrorMap,
} from "@/application/errors";
import { logError } from "@/infrastructure/logger";

export function pickQueryParams(
  requestUrl: string,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  const { searchParams } = new URL(requestUrl);
  const query: Record<string, string> = {};
  for (const key of keys) {
    const val = searchParams.get(key);
    if (val !== null) query[key] = val;
  }
  return query;
}

export function jsonError(input: {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly fieldErrors?: FieldErrorMap;
  readonly extra?: Readonly<Record<string, unknown>>;
}): Response {
  const payload = {
    error: {
      code: input.code,
      message: input.message,
      ...(input.fieldErrors === undefined ? {} : { fieldErrors: input.fieldErrors }),
      ...(input.extra ?? {}),
    },
  };
  return Response.json(payload, { status: input.status });
}

export async function parseRequestJson(
  request: Request,
): Promise<{ readonly ok: true; readonly data: unknown } | { readonly ok: false }> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      return { ok: false };
    }
    throw error;
  }
}

export function serviceUnavailableError(message: string): Response {
  return jsonError({ status: 503, code: "SERVICE_UNAVAILABLE", message });
}

export async function parseServiceJson<S>(
  request: Request,
  service: S | null,
  unavailableMessage: string,
): Promise<
  | { readonly ok: true; readonly service: S; readonly data: unknown }
  | { readonly ok: false; readonly response: Response }
> {
  if (service === null) {
    return { ok: false, response: serviceUnavailableError(unavailableMessage) };
  }
  const parsed = await parseRequestJson(request);
  if (!parsed.ok) {
    return {
      ok: false,
      response: jsonError({
        status: 400,
        code: "INVALID_JSON",
        message: "Request body must be valid JSON",
      }),
    };
  }
  return { ok: true, service, data: parsed.data };
}

/** Maps domain/application errors to sanitized HTTP JSON responses. */
export function mapDomainError(error: unknown, fallbackMessage: string): Response {
  if (error instanceof UnauthorizedError) {
    return jsonError({ status: 401, code: error.code, message: error.message });
  }
  if (error instanceof ValidationError) {
    return jsonError({
      status: 400,
      code: error.code,
      message: error.message,
      fieldErrors: error.fieldErrors,
    });
  }
  if (error instanceof RetroactiveWindowError) {
    return jsonError({ status: 400, code: error.code, message: error.message });
  }
  if (error instanceof NotFoundError) {
    return jsonError({ status: 404, code: error.code, message: error.message });
  }
  if (error instanceof DuplicatePhotoError) {
    return jsonError({
      status: 409,
      code: error.code,
      message: error.message,
      extra: { matchKind: error.matchKind, matchedCheckInId: error.matchedCheckInId },
    });
  }
  if (error instanceof VisionGatewayError) {
    return jsonError({ status: 502, code: error.code, message: error.message });
  }
  return jsonError({ status: 500, code: "INTERNAL_ERROR", message: fallbackMessage });
}

/** Runs a route body, turning production ConfigurationError into a structured 503. */
export async function guardConfiguration(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      logError("configuration_error", { code: error.code, message: error.message });
      return jsonError({
        status: 503,
        code: error.code,
        message: "Service is temporarily unavailable",
      });
    }
    throw error;
  }
}

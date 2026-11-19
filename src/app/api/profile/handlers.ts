import { UnauthorizedError, ValidationError, type FieldErrorMap } from "@/application/errors";
import type { MemberProfileService } from "@/application/member-profile-service";

function errorResponse(input: {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly fieldErrors?: FieldErrorMap;
}): Response {
  const errorPayload =
    input.fieldErrors === undefined
      ? { code: input.code, message: input.message }
      : { code: input.code, message: input.message, fieldErrors: input.fieldErrors };
  return Response.json({ error: errorPayload }, { status: input.status });
}

function mapProfileError(error: unknown, fallbackMessage: string): Response {
  if (error instanceof UnauthorizedError) {
    return errorResponse({ status: 401, code: error.code, message: error.message });
  }
  if (error instanceof ValidationError) {
    return errorResponse({
      status: 400,
      code: error.code,
      message: error.message,
      fieldErrors: error.fieldErrors,
    });
  }
  return errorResponse({ status: 500, code: "INTERNAL_ERROR", message: fallbackMessage });
}

async function parseJsonBody(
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

/** Handles GET /api/profile by returning the authenticated Member profile view. */
export async function handleGetProfile(service: MemberProfileService | null): Promise<Response> {
  if (service === null) {
    return errorResponse({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Authentication service is not configured",
    });
  }
  try {
    const view = await service.getMyProfile();
    return Response.json(view, { status: 200 });
  } catch (error) {
    return mapProfileError(error, "Failed to load profile");
  }
}

/** Handles PUT /api/profile by validating input and upserting the Member profile. */
export async function handlePutProfile(
  request: Request,
  service: MemberProfileService | null,
): Promise<Response> {
  if (service === null) {
    return errorResponse({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Authentication service is not configured",
    });
  }
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return errorResponse({
      status: 400,
      code: "INVALID_JSON",
      message: "Request body must be valid JSON",
    });
  }
  try {
    const profile = await service.upsertMyProfile(parsed.data);
    return Response.json({ profile }, { status: 200 });
  } catch (error) {
    return mapProfileError(error, "Failed to update profile");
  }
}

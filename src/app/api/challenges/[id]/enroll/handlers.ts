import type { ChallengeService } from "@/application/challenge-service";
import { mapDomainError, parseServiceJson } from "@/app/api/http-helpers";

/** Handles POST /api/challenges/[id]/enroll for Individual or whole-Club enrollment. */
export async function handleEnrollChallenge(
  request: Request,
  challengeId: string,
  service: ChallengeService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Challenge service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const detail = await ready.service.enrollInChallenge(challengeId, ready.data);
    return Response.json(detail, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to update Challenge enrollment");
  }
}

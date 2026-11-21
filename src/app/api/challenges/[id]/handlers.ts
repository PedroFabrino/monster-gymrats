import type { ChallengeService } from "@/application/challenge-service";
import { mapDomainError, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/challenges/[id] returning Individual & Club standings and Dex stats. */
export async function handleGetChallengeDetail(
  challengeId: string,
  service: ChallengeService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Challenge service is not configured");
  try {
    const detail = await service.getChallengeDetail(challengeId);
    return Response.json(detail, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Challenge details");
  }
}

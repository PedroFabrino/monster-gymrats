import type { RecapService } from "@/application/recap-service";
import { mapDomainError, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/recaps/challenges/[id] returning visual Challenge Recap card stats. */
export async function handleGetChallengeRecap(
  challengeId: string,
  service: RecapService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Recap service is not configured");
  try {
    const recap = await service.getChallengeRecap(challengeId);
    return Response.json({ recap }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Challenge recap");
  }
}

/** Handles POST /api/recaps/challenges/[id] dispatching idempotent completion push recaps. */
export async function handleDispatchChallengeRecap(
  challengeId: string,
  service: RecapService | null,
): Promise<Response> {
  if (service === null) return serviceUnavailableError("Recap service is not configured");
  try {
    const result = await service.dispatchChallengeCompletionRecap(challengeId);
    return Response.json({ recap: result.recap, delivery: result.delivery }, { status: 200 });
  } catch (error) {
    return mapDomainError(error, "Failed to dispatch Challenge recap");
  }
}

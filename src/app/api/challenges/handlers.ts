import type { ChallengeService } from "@/application/challenge-service";
import { mapDomainError, parseServiceJson, serviceUnavailableError } from "@/app/api/http-helpers";

/** Handles GET /api/challenges returning visible Club & Community Challenges. */
export async function handleListChallenges(service: ChallengeService | null): Promise<Response> {
  if (service === null) return serviceUnavailableError("Challenge service is not configured");
  try {
    const challenges = await service.listChallenges();
    return Response.json({ challenges }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return mapDomainError(error, "Failed to load Challenges");
  }
}

/** Handles POST /api/challenges creating a private Club or Community Challenge. */
export async function handleCreateChallenge(
  request: Request,
  service: ChallengeService | null,
): Promise<Response> {
  const ready = await parseServiceJson(request, service, "Challenge service is not configured");
  if (!ready.ok) return ready.response;
  try {
    const challenge = await ready.service.createChallenge(ready.data);
    return Response.json({ challenge }, { status: 201 });
  } catch (error) {
    return mapDomainError(error, "Failed to create Challenge");
  }
}

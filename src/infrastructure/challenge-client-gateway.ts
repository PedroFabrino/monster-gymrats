import type {
  BrowserChallengeGateway,
  ChallengeDetailOutcome,
  ChallengeEnrollOutcome,
  ChallengeListOutcome,
  ChallengeMutationOutcome,
} from "@/application/ports";
import { fetchJsonGet, fetchJsonRequest } from "@/infrastructure/http";
import {
  ChallengeDetailSuccessSchema,
  ChallengeListSuccessSchema,
  ChallengeMutationSuccessSchema,
} from "./challenge-api-schemas";

async function listChallenges(signal?: AbortSignal): Promise<ChallengeListOutcome> {
  const res = await fetchJsonGet("/api/challenges", "Failed to load Challenges", signal);
  if (!res.ok) return res;
  const parsed = ChallengeListSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, challenges: parsed.data.challenges }
    : { ok: false, message: "Unexpected Challenges response" };
}

async function createChallenge(
  input: unknown,
  signal?: AbortSignal,
): Promise<ChallengeMutationOutcome> {
  const res = await fetchJsonRequest("/api/challenges", {
    method: "POST",
    body: input,
    fallbackMessage: "Failed to create Challenge",
    signal,
  });
  if (!res.ok) return res;
  const parsed = ChallengeMutationSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, challenge: parsed.data.challenge }
    : { ok: false, message: "Unexpected create Challenge response" };
}

async function getChallengeDetail(
  challengeId: string,
  signal?: AbortSignal,
): Promise<ChallengeDetailOutcome> {
  const res = await fetchJsonGet(
    `/api/challenges/${encodeURIComponent(challengeId)}`,
    "Failed to load Challenge details",
    signal,
  );
  if (!res.ok) return res;
  const parsed = ChallengeDetailSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, detail: parsed.data }
    : { ok: false, message: "Unexpected Challenge details response" };
}

async function enrollInChallenge(
  challengeId: string,
  input: { readonly clubId?: string | null; readonly enrolled?: boolean },
  signal?: AbortSignal,
): Promise<ChallengeEnrollOutcome> {
  const res = await fetchJsonRequest(`/api/challenges/${encodeURIComponent(challengeId)}/enroll`, {
    method: "POST",
    body: input,
    fallbackMessage: "Failed to update Challenge enrollment",
    signal,
  });
  if (!res.ok) return res;
  const parsed = ChallengeDetailSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, detail: parsed.data }
    : { ok: false, message: "Unexpected Challenge enrollment response" };
}

/** Creates the production browser Challenge API client backed by Next.js route handlers. */
export function createBrowserChallengeGateway(): BrowserChallengeGateway {
  return {
    listChallenges,
    createChallenge,
    getChallengeDetail,
    enrollInChallenge,
  };
}

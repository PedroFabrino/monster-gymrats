import type {
  BrowserRecapGateway,
  ChallengeRecapOutcome,
  WrappedRecapOutcome,
} from "@/application/ports";
import type { WrappedPeriod, WrappedScope } from "@/domain/recap";
import { fetchJsonGet, fetchJsonRequest } from "@/infrastructure/http";
import { ChallengeRecapSuccessSchema, WrappedRecapSuccessSchema } from "./recap-api-schemas";

async function getWrappedRecap(
  query: {
    readonly scope: WrappedScope;
    readonly period: WrappedPeriod;
    readonly clubId?: string | null;
  },
  signal?: AbortSignal,
): Promise<WrappedRecapOutcome> {
  const params = new URLSearchParams({ scope: query.scope, period: query.period });
  if (query.scope === "club" && query.clubId !== undefined && query.clubId !== null) {
    params.set("clubId", query.clubId);
  }
  const res = await fetchJsonGet(
    `/api/recaps/wrapped?${params.toString()}`,
    "Failed to load Wrapped recap",
    signal,
  );
  if (!res.ok) return res;
  const parsed = WrappedRecapSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, recap: parsed.data.recap }
    : { ok: false, message: "Unexpected Wrapped recap response" };
}

async function getChallengeRecap(
  challengeId: string,
  signal?: AbortSignal,
): Promise<ChallengeRecapOutcome> {
  const res = await fetchJsonGet(
    `/api/recaps/challenges/${encodeURIComponent(challengeId)}`,
    "Failed to load Challenge recap",
    signal,
  );
  if (!res.ok) return res;
  const parsed = ChallengeRecapSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, recap: parsed.data.recap }
    : { ok: false, message: "Unexpected Challenge recap response" };
}

async function dispatchChallengeRecap(
  challengeId: string,
  signal?: AbortSignal,
): Promise<ChallengeRecapOutcome> {
  const res = await fetchJsonRequest(`/api/recaps/challenges/${encodeURIComponent(challengeId)}`, {
    method: "POST",
    body: {},
    fallbackMessage: "Failed to trigger Challenge completion recap",
    signal,
  });
  if (!res.ok) return res;
  const parsed = ChallengeRecapSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, recap: parsed.data.recap }
    : { ok: false, message: "Unexpected Challenge recap dispatch response" };
}

/** Creates the production browser Wrapped and Challenge Recap API client. */
export function createBrowserRecapGateway(): BrowserRecapGateway {
  return { getWrappedRecap, getChallengeRecap, dispatchChallengeRecap };
}

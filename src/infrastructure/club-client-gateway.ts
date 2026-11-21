import type {
  BrowserClubGateway,
  ClubDetailOutcome,
  ClubInvitePreviewOutcome,
  ClubListOutcome,
  ClubMutationOutcome,
} from "@/application/ports";
import { fetchJsonGet, fetchJsonRequest } from "@/infrastructure/http";
import type { TimeWindow } from "@/types/domain";
import {
  ClubDetailSuccessSchema,
  ClubInvitePreviewSuccessSchema,
  ClubListSuccessSchema,
  ClubMutationSuccessSchema,
} from "./club-api-schemas";

function parseClubMutation(raw: unknown, invalidMsg: string): ClubMutationOutcome {
  const parsed = ClubMutationSuccessSchema.safeParse(raw);
  return parsed.success ? { ok: true, club: parsed.data.club } : { ok: false, message: invalidMsg };
}

async function listMyClubs(signal?: AbortSignal): Promise<ClubListOutcome> {
  const res = await fetchJsonGet("/api/clubs", "Failed to load Clubs", signal);
  if (!res.ok) return res;
  const parsed = ClubListSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, clubs: parsed.data.clubs }
    : { ok: false, message: "Unexpected Clubs response" };
}

async function createClub(
  input: { readonly name: string; readonly tagline?: string; readonly photoMandatory?: boolean },
  signal?: AbortSignal,
): Promise<ClubMutationOutcome> {
  const res = await fetchJsonRequest("/api/clubs", {
    method: "POST",
    body: input,
    fallbackMessage: "Failed to create Club",
    signal,
  });
  return res.ok ? parseClubMutation(res.raw, "Unexpected create Club response") : res;
}

async function updateClubSettings(
  clubId: string,
  input: {
    readonly name?: string;
    readonly tagline?: string;
    readonly photoMandatory?: boolean;
    readonly regenerateInviteCode?: boolean;
  },
  signal?: AbortSignal,
): Promise<ClubMutationOutcome> {
  const res = await fetchJsonRequest(`/api/clubs/${encodeURIComponent(clubId)}`, {
    method: "PATCH",
    body: input,
    fallbackMessage: "Failed to update Club settings",
    signal,
  });
  return res.ok ? parseClubMutation(res.raw, "Unexpected Club settings response") : res;
}

async function joinClubByCode(code: string, signal?: AbortSignal): Promise<ClubMutationOutcome> {
  const res = await fetchJsonRequest("/api/clubs/join", {
    method: "POST",
    body: { code },
    fallbackMessage: "Failed to join Club",
    signal,
  });
  return res.ok ? parseClubMutation(res.raw, "Unexpected join Club response") : res;
}

async function getInvitePreview(
  code: string,
  signal?: AbortSignal,
): Promise<ClubInvitePreviewOutcome> {
  const res = await fetchJsonGet(
    `/api/clubs/invite/${encodeURIComponent(code)}`,
    "Failed to load Club invite",
    signal,
  );
  if (!res.ok) return res;
  const parsed = ClubInvitePreviewSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, preview: parsed.data }
    : { ok: false, message: "Unexpected Club invite response" };
}

async function getClubDetail(
  clubId: string,
  window: TimeWindow,
  signal?: AbortSignal,
): Promise<ClubDetailOutcome> {
  const params = new URLSearchParams({ window });
  const res = await fetchJsonGet(
    `/api/clubs/${encodeURIComponent(clubId)}?${params.toString()}`,
    "Failed to load Club details",
    signal,
  );
  if (!res.ok) return res;
  const parsed = ClubDetailSuccessSchema.safeParse(res.raw);
  return parsed.success
    ? { ok: true, detail: parsed.data }
    : { ok: false, message: "Unexpected Club details response" };
}

/** Creates the production browser Club API client backed by Next.js route handlers. */
export function createBrowserClubGateway(): BrowserClubGateway {
  return {
    listMyClubs,
    createClub,
    updateClubSettings,
    joinClubByCode,
    getInvitePreview,
    getClubDetail,
  };
}

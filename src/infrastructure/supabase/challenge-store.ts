import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  BrandRuleSchema,
  ChallengeScopeSchema,
  ScoringModeSchema,
  type ChallengeRecord,
} from "@/domain/challenge";
import { BrandIdSchema } from "@/domain/check-in";
import type { EligibilityCheckIn } from "@/domain/eligibility";
import type { Club } from "@/types/domain";
import { ClubMemberRowSchema, ClubRowSchema, mapClubMemberships } from "./club-store";

export interface ChallengeRowResult {
  readonly data: unknown;
  readonly error: { readonly code?: string; readonly message: string } | null;
}

export const ChallengeRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  scope: ChallengeScopeSchema,
  club_id: z.string().nullable(),
  brand_rule: BrandRuleSchema,
  scoring: ScoringModeSchema,
  daily_point_cap: z.coerce.number().int().min(1),
  starts_at: z.string(),
  ends_at: z.string(),
  created_by: z.string(),
});

export const ChallengeParticipantRowSchema = z.object({
  challenge_id: z.string(),
  member_id: z.string(),
});

export const ChallengeClubRowSchema = z.object({
  challenge_id: z.string(),
  club_id: z.string(),
});

const ChallengeCheckInSummaryRowSchema = z.object({
  id: z.string(),
  member_id: z.string(),
  brand_slug: BrandIdSchema,
  flavor_id: z.string().nullable(),
  consumed_at: z.string(),
  status: z.enum(["verified", "pending_flavor", "voided"]),
});

const CHALLENGE_COLS =
  "id, name, scope, club_id, brand_rule, scoring, daily_point_cap, starts_at, ends_at, created_by";
const CLUB_COLS = "id, name, tagline, invite_code, photo_mandatory";

export interface ChallengeTableStore {
  findPlatformAdminRow(memberId: string): Promise<ChallengeRowResult>;
  listChallengeRows(): Promise<ChallengeRowResult>;
  findChallengeRowById(challengeId: string): Promise<ChallengeRowResult>;
  callCreateChallengeRpc(record: ChallengeRecord): Promise<ChallengeRowResult>;
  listParticipantRows(challengeIds: readonly string[]): Promise<ChallengeRowResult>;
  listEnrolledClubRows(challengeIds: readonly string[]): Promise<ChallengeRowResult>;
  listClubRows(clubIds: readonly string[]): Promise<ChallengeRowResult>;
  listClubMemberRows(clubIds: readonly string[]): Promise<ChallengeRowResult>;
  upsertParticipantRow(challengeId: string, memberId: string): Promise<ChallengeRowResult>;
  deleteParticipantRow(challengeId: string, memberId: string): Promise<ChallengeRowResult>;
  upsertClubEnrollmentRow(input: {
    readonly challengeId: string;
    readonly clubId: string;
    readonly enrolledBy: string;
  }): Promise<ChallengeRowResult>;
  deleteClubEnrollmentRow(challengeId: string, clubId: string): Promise<ChallengeRowResult>;
  callListChallengeCheckInsRpc(challengeId: string): Promise<ChallengeRowResult>;
}

function createChallengeQueryStore(client: SupabaseClient) {
  return {
    findPlatformAdminRow: (memberId: string) =>
      Promise.resolve(
        client.from("platform_admins").select("member_id").eq("member_id", memberId).maybeSingle(),
      ),
    listChallengeRows: () =>
      Promise.resolve(
        client.from("challenges").select(CHALLENGE_COLS).order("ends_at", { ascending: true }),
      ),
    findChallengeRowById: (challengeId: string) =>
      Promise.resolve(
        client.from("challenges").select(CHALLENGE_COLS).eq("id", challengeId).maybeSingle(),
      ),
    listParticipantRows: (challengeIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("challenge_participants")
          .select("challenge_id, member_id")
          .in("challenge_id", challengeIds),
      ),
    listEnrolledClubRows: (challengeIds: readonly string[]) =>
      Promise.resolve(
        client
          .from("challenge_clubs")
          .select("challenge_id, club_id")
          .in("challenge_id", challengeIds),
      ),
  };
}

function createChallengeShareStore(client: SupabaseClient) {
  return {
    listClubRows: (clubIds: readonly string[]) =>
      Promise.resolve(client.from("clubs").select(CLUB_COLS).in("id", clubIds)),
    listClubMemberRows: (clubIds: readonly string[]) =>
      Promise.resolve(
        client.from("club_members").select("club_id, member_id, role").in("club_id", clubIds),
      ),
    callListChallengeCheckInsRpc: (challengeId: string) =>
      Promise.resolve(client.rpc("list_challenge_check_ins", { p_challenge_id: challengeId })),
  };
}

function createChallengeWriteStore(client: SupabaseClient) {
  return {
    callCreateChallengeRpc: (record: ChallengeRecord) =>
      Promise.resolve(
        client.rpc("create_challenge_with_creator", {
          p_id: record.id,
          p_name: record.name,
          p_scope: record.scope,
          p_club_id: record.clubId,
          p_brand_rule: record.brandRule,
          p_scoring: record.scoring,
          p_daily_point_cap: record.dailyPointCap,
          p_starts_at: record.startsAt,
          p_ends_at: record.endsAt,
        }),
      ),
    upsertParticipantRow: (challengeId: string, memberId: string) =>
      Promise.resolve(
        client
          .from("challenge_participants")
          .upsert(
            { challenge_id: challengeId, member_id: memberId },
            { onConflict: "challenge_id,member_id", ignoreDuplicates: true },
          ),
      ),
    deleteParticipantRow: (challengeId: string, memberId: string) =>
      Promise.resolve(
        client
          .from("challenge_participants")
          .delete()
          .eq("challenge_id", challengeId)
          .eq("member_id", memberId),
      ),
  };
}

function createClubEnrollmentWriteStore(client: SupabaseClient) {
  return {
    upsertClubEnrollmentRow: (input: {
      readonly challengeId: string;
      readonly clubId: string;
      readonly enrolledBy: string;
    }) =>
      Promise.resolve(
        client.from("challenge_clubs").upsert(
          {
            challenge_id: input.challengeId,
            club_id: input.clubId,
            enrolled_by: input.enrolledBy,
          },
          { onConflict: "challenge_id,club_id", ignoreDuplicates: true },
        ),
      ),
    deleteClubEnrollmentRow: (challengeId: string, clubId: string) =>
      Promise.resolve(
        client
          .from("challenge_clubs")
          .delete()
          .eq("challenge_id", challengeId)
          .eq("club_id", clubId),
      ),
  };
}

/** Wraps a SupabaseClient in a narrow ChallengeTableStore boundary. */
export function createSupabaseChallengeTableStore(client: SupabaseClient): ChallengeTableStore {
  return {
    ...createChallengeQueryStore(client),
    ...createChallengeShareStore(client),
    ...createChallengeWriteStore(client),
    ...createClubEnrollmentWriteStore(client),
  };
}

export function mapChallengeRow(raw: unknown): ChallengeRecord {
  const row = ChallengeRowSchema.parse(raw);
  return {
    id: row.id,
    name: row.name,
    scope: row.scope,
    clubId: row.club_id,
    brandRule: row.brand_rule,
    scoring: row.scoring,
    dailyPointCap: row.daily_point_cap,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    createdBy: row.created_by,
  };
}

export function mapChallengeClubs(clubRowsRaw: unknown, clubMembersRaw: unknown): readonly Club[] {
  const clubRows = z.array(ClubRowSchema).parse(clubRowsRaw);
  const memberRows = z.array(ClubMemberRowSchema).parse(clubMembersRaw);
  return mapClubMemberships(clubRows, memberRows);
}

export function mapChallengeCheckInSummaries(raw: unknown): readonly EligibilityCheckIn[] {
  return z
    .array(ChallengeCheckInSummaryRowSchema)
    .parse(raw)
    .map((row) => ({
      id: row.id,
      memberId: row.member_id,
      brand: row.brand_slug,
      flavorId: row.flavor_id,
      consumedAt: new Date(row.consumed_at).toISOString(),
      status: row.status,
    }));
}

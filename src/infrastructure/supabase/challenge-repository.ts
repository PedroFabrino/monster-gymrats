import { z } from "zod";
import type { ChallengeRepository } from "@/application/ports";
import { buildChallengeSummary, type ChallengeRecord } from "@/domain/challenge";
import type { EligibilityCheckIn } from "@/domain/eligibility";
import type { Challenge, Club } from "@/types/domain";
import {
  ChallengeClubRowSchema,
  ChallengeParticipantRowSchema,
  mapChallengeCheckInSummaries,
  mapChallengeClubs,
  mapChallengeRow,
  type ChallengeRowResult,
  type ChallengeTableStore,
} from "./challenge-store";

function unwrap(result: ChallengeRowResult, context: string): unknown {
  if (result.error !== null) throw new Error(`${context}: ${result.error.message}`);
  return result.data;
}

function buildClubMemberLookup(
  memberRows: readonly { readonly club_id: string; readonly member_id: string }[],
): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const row of memberRows) {
    const list = map.get(row.club_id) ?? [];
    list.push(row.member_id);
    map.set(row.club_id, list);
  }
  return map;
}

function summarizeChallengeRows(input: {
  readonly records: readonly ChallengeRecord[];
  readonly participants: readonly z.infer<typeof ChallengeParticipantRowSchema>[];
  readonly enrolledClubs: readonly z.infer<typeof ChallengeClubRowSchema>[];
  readonly clubMembers: ReadonlyMap<string, readonly string[]>;
  readonly viewerId: string;
}): readonly Challenge[] {
  return input.records.map((record) => {
    const players = new Set(
      input.participants.filter((p) => p.challenge_id === record.id).map((p) => p.member_id),
    );
    for (const row of input.enrolledClubs) {
      if (row.challenge_id !== record.id) continue;
      for (const id of input.clubMembers.get(row.club_id) ?? []) players.add(id);
    }
    return buildChallengeSummary({
      record,
      playerCount: players.size,
      joined: players.has(input.viewerId),
    });
  });
}

/** Supabase-backed repository for Challenges, individual participants, and Club vs. Club enrollments. */
export class SupabaseChallengeRepository implements ChallengeRepository {
  public constructor(private readonly store: ChallengeTableStore) {}

  public async isPlatformAdmin(memberId: string): Promise<boolean> {
    const data = unwrap(
      await this.store.findPlatformAdminRow(memberId),
      "Failed to check platform admin",
    );
    return data !== null;
  }

  public async listVisibleForMember(memberId: string): Promise<readonly Challenge[]> {
    const rowsRaw = unwrap(await this.store.listChallengeRows(), "Failed to list Challenges");
    const records = z.array(z.unknown()).parse(rowsRaw).map(mapChallengeRow);
    if (records.length === 0) return [];
    const challengeIds = records.map((r) => r.id);
    const [partRaw, clubRaw] = await Promise.all([
      this.store.listParticipantRows(challengeIds),
      this.store.listEnrolledClubRows(challengeIds),
    ]);
    const participants = z
      .array(ChallengeParticipantRowSchema)
      .parse(unwrap(partRaw, "Failed to load Challenge participants"));
    const enrolledClubs = z
      .array(ChallengeClubRowSchema)
      .parse(unwrap(clubRaw, "Failed to load enrolled Clubs"));
    const uniqueClubIds = [...new Set(enrolledClubs.map((c) => c.club_id))];
    const clubMembersRaw =
      uniqueClubIds.length === 0
        ? []
        : unwrap(await this.store.listClubMemberRows(uniqueClubIds), "Failed to load Club members");
    const clubMembers = buildClubMemberLookup(
      z.array(z.object({ club_id: z.string(), member_id: z.string() })).parse(clubMembersRaw),
    );
    return summarizeChallengeRows({
      records,
      participants,
      enrolledClubs,
      clubMembers,
      viewerId: memberId,
    });
  }

  public async findById(challengeId: string): Promise<ChallengeRecord | null> {
    const data = unwrap(
      await this.store.findChallengeRowById(challengeId),
      "Failed to load Challenge",
    );
    return data === null ? null : mapChallengeRow(data);
  }

  public async createChallenge(record: ChallengeRecord): Promise<Challenge> {
    const data = unwrap(
      await this.store.callCreateChallengeRpc(record),
      "Failed to create Challenge",
    );
    return buildChallengeSummary({
      record: mapChallengeRow(data),
      playerCount: 1,
      joined: true,
    });
  }

  public async listParticipantMemberIds(challengeId: string): Promise<readonly string[]> {
    const data = unwrap(
      await this.store.listParticipantRows([challengeId]),
      "Failed to load Challenge participants",
    );
    return z
      .array(ChallengeParticipantRowSchema)
      .parse(data)
      .map((r) => r.member_id);
  }

  public async listEnrolledClubIds(challengeId: string): Promise<readonly string[]> {
    const data = unwrap(
      await this.store.listEnrolledClubRows([challengeId]),
      "Failed to load enrolled Clubs",
    );
    return z
      .array(ChallengeClubRowSchema)
      .parse(data)
      .map((r) => r.club_id);
  }

  public async findClubsByIds(clubIds: readonly string[]): Promise<readonly Club[]> {
    if (clubIds.length === 0) return [];
    const [clubsRes, membersRes] = await Promise.all([
      this.store.listClubRows(clubIds),
      this.store.listClubMemberRows(clubIds),
    ]);
    return mapChallengeClubs(
      unwrap(clubsRes, "Failed to load enrolled Clubs"),
      unwrap(membersRes, "Failed to load enrolled Club members"),
    );
  }

  public async setMemberEnrollment(input: {
    readonly challengeId: string;
    readonly memberId: string;
    readonly enrolled: boolean;
  }): Promise<void> {
    const result = input.enrolled
      ? await this.store.upsertParticipantRow(input.challengeId, input.memberId)
      : await this.store.deleteParticipantRow(input.challengeId, input.memberId);
    unwrap(result, "Failed to update Challenge enrollment");
  }

  public async setClubEnrollment(input: {
    readonly challengeId: string;
    readonly clubId: string;
    readonly enrolledBy: string;
    readonly enrolled: boolean;
  }): Promise<void> {
    const result = input.enrolled
      ? await this.store.upsertClubEnrollmentRow({
          challengeId: input.challengeId,
          clubId: input.clubId,
          enrolledBy: input.enrolledBy,
        })
      : await this.store.deleteClubEnrollmentRow(input.challengeId, input.clubId);
    unwrap(result, "Failed to update Club Challenge enrollment");
  }

  public async listChallengeCheckIns(challengeId: string): Promise<readonly EligibilityCheckIn[]> {
    const data = unwrap(
      await this.store.callListChallengeCheckInsRpc(challengeId),
      "Failed to load Challenge Check-Ins",
    );
    return mapChallengeCheckInSummaries(data);
  }
}
